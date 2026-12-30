import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redDeMentira } from "../../../pruebas/red-de-mentira";
import { Tinkazo } from "../../src/index";
import * as offline from "../../src/offline";
import { campaign, play } from "./campaign.js";

it.each([true, false])("Carrera con veinte papeles, dos puestos y suplente, con recibo guardado: %s", async withReceipt => {
  const red = redDeMentira();
  const connect = () => Tinkazo.connect({ fetch: red.fetch }, { clock: red.clock });
  const verify = receipt => Tinkazo.verify(receipt, { fetch: red.fetch }, { clock: red.clock });
  const game = campaign(offline);
  expect(game.id).toBe("race");
  expect(red.sorteos).toHaveLength(0);
  let saved;
  let closed = false;
  const save = state => {
    saved = JSON.parse(JSON.stringify(state));
    if (!saved.receipt) {
      expect(red.sorteos).toHaveLength(0);
      expect(new Set(saved.tickets.map(t => t.code)).size).toBe(20);
    } else if (!closed) {
      closed = true;
      throw new Error("se cerró la página");
    }
  };
  await expect(play(connect, verify, saved, save)).rejects.toThrow("se cerró la página");
  expect(saved.receipt).toContain("#");
  if (!withReceipt) saved = { tickets: saved.tickets, at: red.clock.now() };
  const result = await play(connect, verify, saved, save);
  expect(result.winners).toHaveLength(2);
  expect(result.alternates).toHaveLength(1);
  const codes = [...result.winners, ...result.alternates].map(w => w.code);
  expect(new Set(codes).size).toBe(3);
  for (const code of codes) expect(saved.tickets.some(t => t.code === code)).toBe(true);
  const again = () => { throw new Error("no hay que conectar de nuevo"); };
  expect(await play(again, verify, saved, save)).toEqual(result);
  await expect(play(again, verify, { ...saved, tickets: [] }, save)).rejects.toThrow("Check the saved tickets");
  expect(red.sorteos).toHaveLength(1);
});

describe("la página, como se copia", () => {
  const aca = (archivo) => fileURLToPath(new URL(archivo, import.meta.url));
  let red, carpeta, guardado, vuelta, preparadas;
  beforeEach(() => {
    red = redDeMentira();
    guardado = new Map();
    vuelta = preparadas = 0;
    carpeta = mkdtempSync(join(tmpdir(), "tinkazo-veinte-"));
    writeFileSync(join(carpeta, "package.json"), '{"type":"module"}');
    cpSync(aca("campaign.js"), join(carpeta, "campaign.js"));
    // En el lugar de lo armado, el mismo código con la red de mentira.
    writeFileSync(join(carpeta, "offline.js"), "export const { reviewDraw, recommendGames } = globalThis.__veinte.offline;\n");
    writeFileSync(join(carpeta, "tinkazo.browser.js"), "export const { Tinkazo } = globalThis.__veinte;\n");
    globalThis.__veinte = {
      offline,
      Tinkazo: { connect: (op) => Tinkazo.connect({ ...op, fetch: red.fetch }, { clock: red.clock }).finally(() => preparadas++), verify: (recibo) => Tinkazo.verify(recibo, { fetch: red.fetch }, { clock: red.clock }) },
    };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    vi.stubGlobal("localStorage", { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete globalThis.__veinte;
    rmSync(carpeta, { recursive: true, force: true });
  });

  const grifo = () => red.pedidos.filter((x) => new URL(x.url).host === "friendbot.example.org").length;
  /** Abre la página, o la recarga: lo guardado en el navegador sigue. */
  async function abrir(language = "en-US") {
    vi.stubGlobal("navigator", { language });
    const { document } = new JSDOM(readFileSync(aca("index.html"), "utf8")).window;
    vi.stubGlobal("document", document);
    const archivo = join(carpeta, `pagina-${++vuelta}.js`);
    writeFileSync(archivo, document.querySelector('script[type="module"]:not([src])').textContent);
    await import(/* @vite-ignore */ pathToFileURL(archivo).href);
    const boton = document.querySelector("button");
    return {
      document,
      boton,
      estado: () => document.querySelector("#status").textContent,
      salen: () => [...document.querySelectorAll("ol li")].map((x) => x.textContent),
      recibo: () => document.querySelector("tinkazo-check").getAttribute("receipt"),
      async tocar() {
        boton.click();
        await vi.waitUntil(() => !boton.disabled, { timeout: 20_000, interval: 10 });
      },
    };
  }

  it("sortea, muestra dos puestos y una suplencia, y al recargar abre el mismo comprobante", async () => {
    const p = await abrir();
    expect(p.document.querySelector("#game").textContent).toMatch(/^Llama race: /);
    // La cuenta se prepara al abrir: al tocar para sortear no queda nada que preparar.
    await vi.waitUntil(() => preparadas === 1, { timeout: 5_000, interval: 5 });
    expect([grifo(), red.sorteos.length, p.estado()]).toEqual([1, 0, ""]);
    await p.tocar();
    expect(p.estado()).toBe("Verified on Testnet.");
    expect(p.salen().map((x) => x.split(":")[0])).toEqual(["Winner", "Winner", "Alternate"]);
    const enlace = new URL(p.document.querySelector("a").href);
    expect([enlace.origin, enlace.hash.length > 100]).toEqual(["https://tinkazo.app", true]);
    // Ni el enlace ni el botón llevan los papeles: la sal de quien no salió no está en ningún lado.
    const { tickets } = JSON.parse([...guardado.values()][0]);
    const salieron = p.salen().map((x) => x.split(": ")[1]);
    for (const t of tickets.filter((x) => !salieron.includes(x.code))) expect(p.document.documentElement.outerHTML).not.toContain(t.salt);

    const antes = red.pedidos.length;
    const q = await abrir("es-BO");
    expect(q.document.documentElement.lang).toBe("es");
    await new Promise((r) => setTimeout(r, 50));
    expect(red.pedidos).toHaveLength(antes);
    await q.tocar();
    expect(q.estado()).toBe("Comprobado en Testnet.");
    expect(q.recibo()).toBe(p.recibo());
    expect(red.sorteos).toHaveLength(1);
    expect(grifo()).toBe(1);
  }, 30_000);

  it.each([
    ["en-US", "It could not get ready yet. Tap Try again.", "Try again", "Start or resume"],
    ["es-BO", "Todavía no se pudo preparar. Tocá Probar de nuevo.", "Probar de nuevo", "Empezar o retomar"],
  ])("si no se pudo preparar lo dice al abrir, y el botón prepara de nuevo sin sortear (%s)", async (idioma, dice, otraVez, empezar) => {
    red.antes = () => 503;
    const p = await abrir(idioma);
    await vi.waitUntil(() => p.estado(), { timeout: 5_000, interval: 5 });
    expect([p.estado(), p.boton.textContent, p.boton.disabled]).toEqual([dice, otraVez, false]);
    red.antes = () => undefined;
    p.boton.click();
    await vi.waitUntil(() => preparadas === 2, { timeout: 5_000, interval: 5 });
    expect([p.estado(), p.boton.textContent, guardado.size, red.sorteos.length]).toEqual(["", empezar, 0, 0]);
    await p.tocar();
    expect(p.salen(), p.estado()).toHaveLength(3);
    expect(grifo()).toBe(1);
  }, 30_000);

  it("si la red no toma el sello, lo dice y la próxima vez se empieza de nuevo", async () => {
    red.antes = (x) => (x.metodo === "simulateTransaction" ? 503 : undefined);
    const p = await abrir();
    await p.tocar();
    expect(p.estado()).toBe("It did not work and nothing was sealed. Try again.");
    expect([red.sorteos.length, guardado.size]).toEqual([0, 0]);
    red.antes = () => undefined;
    await p.tocar();
    expect(p.salen()).toHaveLength(3);
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it("si no se sabe si el sello entró, guarda los papeles y retoma ese sorteo", async () => {
    red.antes = (x) => (x.metodo === "getLedgerEntries" && red.sorteos.length ? 503 : undefined);
    const p = await abrir();
    await p.tocar();
    expect(p.estado()).toContain("The tickets are saved");
    expect([red.sorteos.length, guardado.size]).toEqual([1, 1]);
    red.antes = () => undefined;
    const q = await abrir();
    await q.tocar();
    expect(q.salen(), q.estado()).toHaveLength(3);
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  const minutos = (n) => red.clock.sleep(n * 60_000);
  const guardada = () => JSON.parse([...guardado.values()][0]);
  /** Toca y, justo cuando sale ese pedido, se cierra la página: queda lo que había guardado en ese momento. Con `llega`, el pedido entró. */
  async function cerrarAl(metodo, llega = false) {
    const p = await abrir();
    let foto;
    const sacar = (x) => (x.metodo === metodo ? ((foto ??= new Map(guardado)), true) : false);
    if (llega) red.despues = (x) => void sacar(x);
    else red.antes = (x) => (sacar(x) ? 503 : undefined);
    await p.tocar();
    red.antes = red.despues = () => undefined;
    guardado.clear();
    for (const [k, v] of foto) guardado.set(k, v);
    expect(Object.keys(guardada()).sort()).toEqual(["at", "tickets"]);
  }

  it("si se cierra con los papeles guardados y sin mandar el sello, a los minutos lo dice y deja empezar de nuevo", async () => {
    await cerrarAl("simulateTransaction");
    const q = await abrir();
    await q.tocar();
    // Recién cerrada, el sello podría estar en camino: no se olvida ni se sella otro.
    expect(q.estado()).toBe("Could not finish. The tickets are saved. Try again in three minutes.");
    expect([red.sorteos.length, guardado.size]).toEqual([0, 1]);
    await minutos(3);
    await q.tocar();
    expect(q.estado()).toBe("It did not work and nothing was sealed. Try again.");
    expect([red.sorteos.length, guardado.size]).toEqual([0, 0]);
    await q.tocar();
    expect(q.salen(), q.estado()).toHaveLength(3);
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it("si la red se corta al mandar el sello, guarda cuál era y con eso sabe que no entró", async () => {
    let sinRed = false;
    red.antes = (x) => ((sinRed ||= x.metodo === "sendTransaction") ? 503 : undefined);
    const p = await abrir();
    await p.tocar();
    expect(p.estado()).toContain("The tickets are saved");
    expect(guardada().transaction).toMatch(/^[0-9a-f]{64}$/);
    red.antes = () => undefined;
    // También horas después: la red se acuerda de lo que entró durante una semana.
    await minutos(120);
    const q = await abrir();
    await q.tocar();
    expect(q.estado()).toBe("It did not work and nothing was sealed. Try again.");
    expect([red.sorteos.length, guardado.size]).toEqual([0, 0]);
  }, 30_000);

  /** Otros cien sorteos: el de esta página ya no está entre los últimos que se miran. */
  const cienMas = () => {
    for (let i = 0; i < 100; i++) red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
  };

  it("si el sello entró sin que se supiera, lo retoma aunque después haya habido cien sorteos más", async () => {
    red.antes = (x) => (x.metodo === "getLedgerEntries" && red.sorteos.length ? 503 : undefined);
    const p = await abrir();
    await p.tocar();
    expect(guardada().transaction).toMatch(/^[0-9a-f]{64}$/);
    red.antes = () => undefined;
    cienMas();
    await minutos(120);
    const q = await abrir();
    await q.tocar();
    expect(q.salen(), q.estado()).toHaveLength(3);
    expect(red.sorteos).toHaveLength(101);
  }, 30_000);

  it("si pasó tanto que no se puede saber, no dice que no se selló", async () => {
    await cerrarAl("sendTransaction", true);
    cienMas();
    await minutos(120);
    const q = await abrir();
    await q.tocar();
    expect(q.estado()).toBe("That draw is from a while ago, and it is not known any more if it was sealed. You can start a new one.");
    // Los papeles quedan apartados: son lo único con lo que se puede buscar ese sorteo. Y el toque que sigue empieza otro.
    expect([red.sorteos.length, [...guardado.keys()].map((k) => k.replace(/\d+$/, "N"))]).toEqual([101, ["community-day-testnet-lost-N"]]);
    expect(guardada()).toMatchObject({ lost: true, tickets: expect.any(Array) });
    // La red de mentira no tiene el número de dos horas después: alcanza con ver que selló uno nuevo.
    await q.tocar();
    expect([red.sorteos.length, guardado.size]).toEqual([102, 2]);
    expect(JSON.parse(guardado.get("community-day-testnet")).lost).toBeUndefined();
  }, 30_000);

  it("en un servicio, lo que no se pudo saber no se borra ni empieza otro sorteo solo", async () => {
    await cerrarAl("sendTransaction", true);
    cienMas();
    await minutos(120);
    let registro = guardada();
    const correr = () => play(() => globalThis.__veinte.Tinkazo.connect({}), globalThis.__veinte.Tinkazo.verify, registro, (s) => void (registro = s));
    for (let i = 0; i < 2; i++) await expect(correr()).rejects.toMatchObject({ lost: true });
    expect([registro.lost, registro.tickets.length, red.sorteos.length]).toEqual([true, 20, 101]);
  }, 30_000);

  it("lo que encuentra al retomar queda guardado con su comprobante, y un segundo corte largo no lo pierde", async () => {
    await cerrarAl("sendTransaction", true);
    await minutos(4);
    const q = await abrir();
    red.antes = (x) => (new URL(x.url).pathname.includes("/public/") ? 503 : undefined);
    await q.tocar();
    expect(guardada().receipt, q.estado()).toContain("#");
    red.antes = () => undefined;
    cienMas();
    await minutos(120);
    const r = await abrir();
    await r.tocar();
    expect(r.salen(), r.estado()).toHaveLength(3);
    expect(red.sorteos).toHaveLength(101);
  }, 30_000);

  it("si la red de prueba se borró, lo dice y deja empezar otro, y antes de un día no lo da por borrado", async () => {
    const p = await abrir();
    await p.tocar();
    const [k, v] = [...guardado][0], { result: _, ...sinResultado } = JSON.parse(v);
    guardado.set(k, JSON.stringify(sinResultado));
    red.sorteos.length = 0;
    const q = await abrir();
    await q.tocar();
    expect([q.estado(), guardado.size]).toEqual(["Could not finish. The tickets are saved. Try again in three minutes.", 1]);
    await minutos(25 * 60);
    await q.tocar();
    expect([q.estado(), guardado.size]).toEqual(["The test network was erased, and that draw with it. You can start a new one.", 0]);
  }, 30_000);
});
