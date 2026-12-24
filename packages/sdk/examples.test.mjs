import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redDeMentira } from "../pruebas/red-de-mentira";
import { Tinkazo, TinkazoError, keySigner } from "./src/index";

/**
 * Los ejemplos, corriendo de verdad y sin tocarles una letra: son lo que copia quien integra. Se los deja en una carpeta aparte, con un
 * paquete que habla con la red de mentira en el lugar del que se instala.
 */

const EJEMPLOS = fileURLToPath(new URL("./examples/", import.meta.url));
const PAQUETE = `export const { Tinkazo, TinkazoError, keySigner } = globalThis.__paquete;\n`;
let red;
let carpeta;
beforeEach(() => {
  red = redDeMentira();
  carpeta = mkdtempSync(join(tmpdir(), "tinkazo-ejemplos-"));
  mkdirSync(join(carpeta, "examples"));
  globalThis.__paquete = { TinkazoError, keySigner, Tinkazo: { connect: (op) => Tinkazo.connect({ ...op, fetch: red.fetch }, { clock: red.clock }), verify: comprobar } };
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete globalThis.__paquete;
  rmSync(carpeta, { recursive: true, force: true });
});
const comprobar = (recibo) => Tinkazo.verify(recibo, { fetch: red.fetch }, { clock: red.clock });
/** Un ejemplo de Node, con el paquete instalado al lado. */
function instalar(ejemplo) {
  const paquete = join(carpeta, "node_modules", "tinkazo");
  mkdirSync(paquete, { recursive: true });
  writeFileSync(join(paquete, "package.json"), '{"name":"tinkazo","type":"module","main":"index.js"}');
  writeFileSync(join(paquete, "index.js"), PAQUETE);
  cpSync(join(EJEMPLOS, ejemplo), join(carpeta, "examples", ejemplo));
}
const traer = (archivo) => import(/* @vite-ignore */ pathToFileURL(join(carpeta, "examples", archivo)).href);

/** Falla leer el sorteo recién sellado: la transacción ya entró. */
const cortarLaLectura = () => (red.antes = (p) => (p.metodo === "getLedgerEntries" && red.sorteos.length ? 503 : undefined));
/** Falla todo lo que viene después del sello. */
const cortarElResultado = () => (red.antes = (p) => (red.sorteos.length && p.metodo === "simulateTransaction" ? 503 : undefined));
const arreglar = () => (red.antes = () => undefined);

it("el de Node sortea de punta a punta y se comprueba", async () => {
  const dicho = [];
  vi.spyOn(console, "log").mockImplementation((x) => dicho.push(x));
  instalar("node.mjs");
  await traer("node.mjs");
  vi.restoreAllMocks();
  expect(dicho.filter((x) => /^\d\. /.test(x))).toHaveLength(3);
  expect(dicho.join("\n")).toContain("The draw is genuine");
  expect(red.sorteos).toHaveLength(1);
});

describe("el servidor", () => {
  let cerrar;
  afterEach(() => cerrar?.());

  async function levantar() {
    const libre = await new Promise((r) => {
      const s = createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => r(port));
      });
    });
    instalar("server.mjs");
    const http = await import("node:http");
    const escucha = vi.spyOn(http.Server.prototype, "listen");
    vi.stubEnv("PORT", String(libre));
    vi.stubEnv("STELLAR_SECRET", "");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await traer("server.mjs");
    const servidor = escucha.mock.contexts.at(-1);
    await vi.waitUntil(() => servidor.listening);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    cerrar = () => new Promise((r) => (servidor.closeAllConnections(), servidor.close(r)));
    const url = `http://127.0.0.1:${libre}/draws`;
    const people = ["Ana", "Beto", "Nora", "Hugo", "Elsa"];
    return {
      libre,
      url,
      pedir: async (demas = {}) => (await fetch(url, { method: "POST", body: JSON.stringify({ campaign: "diciembre", what: "Vales", people, winners: 2, ...demas }) })).json(),
      hasta: (...estados) =>
        vi.waitUntil(
          async () => {
            const d = await (await fetch(`${url}/diciembre`)).json();
            return estados.includes(d.status) && d;
          },
          { timeout: 20_000, interval: 20 },
        ),
    };
  }

  it("una campaña, un sorteo, aunque se pida mil veces", async () => {
    const s = await levantar();
    await Promise.all([s.pedir(), s.pedir(), s.pedir()]);
    const listo = await s.hasta("done");
    expect(listo.winners).toHaveLength(2);
    expect(await s.pedir()).toEqual(listo);
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it.each([
    ["la lectura del sello", cortarLaLectura],
    ["el resultado", cortarElResultado],
  ])("si falla %s, pedirlo de nuevo termina el mismo sorteo y no sella otro, tampoco con otra lista", async (_, cortar) => {
    const s = await levantar();
    cortar();
    await s.pedir();
    const mal = await s.hasta("failed");
    expect(mal.error.code).toBeTruthy();
    // Lo que se muestra no lleva la lista.
    expect(Object.keys(mal)).not.toContain("people");
    arreglar();
    await s.pedir({ people: ["Otra", "Gente", "Distinta"] });
    const listo = await s.hasta("done");
    expect(listo).toMatchObject({ id: "1" });
    expect(listo.error).toBeUndefined();
    expect(red.sorteos).toHaveLength(1);
  }, 45_000);

  it.each([
    ["entró: lo encuentra entre los últimos y termina ese", true],
    ["no se puede saber: no sella otro", false],
  ])("una semana después de un sello sin confirmar, la red ya olvidó la transacción. Si %s", async (_, esta) => {
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    const s = await levantar();
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    cortarLaLectura();
    await s.pedir();
    await s.hasta("failed");
    arreglar();
    await red.clock.sleep(8 * 24 * 3_600_000);
    // Cien sorteos de otra gente lo dejan afuera de los últimos.
    if (!esta) for (let i = 0; i < 100; i++) red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
    const antes = red.sorteos.length;
    await s.pedir();
    const fin = await s.hasta("done", "failed");
    expect(fin).toMatchObject(esta ? { status: "done", id: "1" } : { status: "failed", error: { code: "draw-not-found" } });
    expect(red.sorteos).toHaveLength(antes);
  }, 45_000);

  it("varias campañas a la vez terminan todas", async () => {
    const s = await levantar();
    const campanas = ["uno", "dos", "tres", "cuatro", "cinco"];
    await Promise.all(campanas.map((campaign, i) => s.pedir({ campaign, people: ["Ana", "Beto", "Nora"].map((n) => `${n} ${i}`) })));
    for (const c of campanas) {
      const listo = await vi.waitUntil(
        async () => {
          const d = await (await fetch(`${s.url}/${c}`)).json();
          return ["done", "failed"].includes(d.status) && d;
        },
        { timeout: 20_000, interval: 20 },
      );
      expect(listo, c).toMatchObject({ status: "done" });
    }
    expect(red.sorteos).toHaveLength(5);
  }, 45_000);

  it("el pedido de prueba que trae escrito anda tal cual, también en Windows", async () => {
    const s = await levantar();
    const [, programa] = /^ \*   node -e "([^"]+)"$/m.exec(readFileSync(join(EJEMPLOS, "server.mjs"), "utf8"));
    // Ni cmd ni PowerShell ni sh tocan nada de lo que va entre esas comillas.
    expect(programa).not.toMatch(/[$`%!\\]/);
    const { stdout } = await promisify(execFile)(process.execPath, ["-e", programa.replace("8787", String(s.libre))]);
    expect(JSON.parse(stdout)).toEqual({ status: "sealing" });
    await vi.waitUntil(async () => (await (await fetch(`${s.url}/december`)).json()).status === "done", { timeout: 20_000, interval: 20 });
  }, 45_000);

  it("si el pedido estaba mal no se selló nada, y se puede corregir", async () => {
    const s = await levantar();
    await s.pedir({ winners: 9 });
    expect((await s.hasta("failed")).error.code).toBe("winners-invalid");
    await s.pedir();
    expect((await s.hasta("done")).winners).toHaveLength(2);
  }, 30_000);
});

describe("la página", () => {
  let guardado;
  let vuelta;
  beforeEach(() => {
    guardado = new Map();
    vuelta = 0;
    mkdirSync(join(carpeta, "dist"));
    writeFileSync(join(carpeta, "dist", "tinkazo.browser.js"), PAQUETE);
    writeFileSync(join(carpeta, "package.json"), '{"type":"module"}');
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // El idioma es el de la prueba y no el de la computadora donde corre.
    vi.stubGlobal("navigator", { language: "en-US" });
  });
  afterEach(() => vi.restoreAllMocks());

  /** Abre la página, o la recarga: lo que quedó guardado en el navegador sigue. */
  async function abrir() {
    const { document, Event } = new JSDOM(readFileSync(join(EJEMPLOS, "web.html"), "utf8")).window;
    vi.stubGlobal("document", document);
    vi.stubGlobal("localStorage", { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) });
    const archivo = `pagina-${++vuelta}.js`;
    writeFileSync(join(carpeta, "examples", archivo), document.querySelector('script[type="module"]').textContent);
    await traer(archivo);
    const boton = document.querySelector("button");
    const enlace = document.querySelector("#receipt");
    return {
      boton,
      enlace,
      estado: () => document.querySelector("#status").textContent,
      ganan: () => [...document.querySelectorAll("#result li")].map((x) => x.textContent),
      escribir: (gente, ganan = 1) => {
        document.querySelector("#people").value = gente;
        document.querySelector("#winners").value = String(ganan);
      },
      tocar: () => document.querySelector("form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })),
      espera: () => vi.waitUntil(() => !boton.disabled, { timeout: 20_000, interval: 10 }),
      campos: () => [...document.querySelectorAll("textarea, input")].map((x) => x.disabled),
    };
  }

  it("sortea, y al terminar deja todo listo para otro", async () => {
    const p = await abrir();
    expect(p.enlace.hidden).toBe(true);
    p.tocar();
    await p.espera();
    expect(p.ganan(), p.estado()).toHaveLength(1);
    expect(new URL(p.enlace.href).origin).toBe("https://tinkazo.app");
    expect((await comprobar(p.enlace.href)).valid).toBe(true);
    expect([...guardado.keys()]).toEqual([]);
    expect(p.campos()).toEqual([false, false]);
  }, 30_000);

  it("la cuenta de prueba se prepara una sola vez, al abrir: al tocar Sortear no queda nada que preparar", async () => {
    const grifo = () => red.pedidos.filter((p) => new URL(p.url).host === "friendbot.example.org").length;
    const p = await abrir();
    await vi.waitUntil(() => grifo() === 1, { timeout: 5_000, interval: 5 });
    for (const ana of ["Ana", "Zoe"]) {
      p.escribir(`${ana}\nBeto\n`);
      p.tocar();
      await p.espera();
      expect(p.ganan(), p.estado()).toHaveLength(1);
    }
    expect(grifo()).toBe(1);

    // Si al abrir no había red, el toque prueba de nuevo.
    red.antes = () => 503;
    const antes = red.pedidos.length;
    const q = await abrir();
    await vi.waitUntil(() => red.pedidos.length >= antes + 3, { timeout: 5_000, interval: 5 });
    arreglar();
    q.tocar();
    await q.espera();
    expect(q.ganan(), q.estado()).toHaveLength(1);
  }, 30_000);

  it.each([
    ["la lectura del sello", cortarLaLectura, "We do not know yet"],
    ["el resultado", cortarElResultado, "The list is already closed"],
  ])("si falla %s, el botón termina el mismo sorteo, también después de recargar", async (_, cortar, dice) => {
    cortar();
    const p = await abrir();
    p.tocar();
    await p.espera();
    expect(p.estado()).toContain(dice);
    expect(p.boton.textContent).toBe("Finish the draw");
    // La lista ya no se puede cambiar, y si se cerró el comprobante queda a la vista.
    expect(p.campos()).toEqual([true, true]);
    expect(p.enlace.hidden).toBe(cortar === cortarLaLectura);

    // Otra vez, con la red todavía caída: sigue siendo el mismo.
    p.tocar();
    await p.espera();
    arreglar();
    const q = await abrir();
    await q.espera();
    expect(q.ganan(), q.estado()).toHaveLength(1);
    expect(red.sorteos).toHaveLength(1);
    expect([...guardado.keys()]).toEqual([]);
  }, 45_000);

  it.each([
    ["en-US", "A name is there twice. Leave it once, or write them so they differ. Check person 3 on the list.", "There are not enough people"],
    ["es-BO", "Hay un nombre repetido. Dejalo una sola vez, o escribilos distinto. Fijate en la persona 3 de la lista.", "No alcanzan las personas"],
  ])("si la lista está mal dice qué le pasa y no que pruebe de nuevo (%s)", async (idioma, repetido, pocas) => {
    vi.stubGlobal("navigator", { language: idioma });
    const p = await abrir();
    p.escribir("Ana\nBeto\nana\n");
    p.tocar();
    await p.espera();
    expect(p.estado()).toBe(repetido);
    p.escribir("Ana\nBeto\n", 5);
    p.tocar();
    await p.espera();
    expect(p.estado()).toContain(pocas);
    expect(red.sorteos).toHaveLength(0);
  }, 30_000);

  it.each([
    ["entró: la página termina ese", true],
    ["no se puede saber: lo dice y deja empezar otro", false],
  ])("una semana después de un sello sin confirmar, si %s", async (_, esta) => {
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    cortarLaLectura();
    const p = await abrir();
    p.tocar();
    await p.espera();
    expect(p.estado()).toContain("We do not know yet");
    arreglar();
    await red.clock.sleep(8 * 24 * 3_600_000);
    if (!esta) for (let i = 0; i < 100; i++) red.sellarAfuera({ listHash: "ab".repeat(32), count: 3, numWinners: 1, meta: "x" });
    const antes = red.sorteos.length;
    const q = await abrir();
    await q.espera();
    if (esta) expect(q.ganan(), q.estado()).toHaveLength(1);
    else expect(q.estado()).toContain("You can start a new one");
    expect(q.campos()).toEqual([false, false]);
    expect([...guardado.keys()]).toEqual([]);
    expect(red.sorteos).toHaveLength(antes);
  }, 45_000);

  it("si no se selló nada, lo dice y se puede corregir", async () => {
    red.antes = () => 503;
    const p = await abrir();
    p.tocar();
    await p.espera();
    expect(p.estado()).toContain("nothing was closed");
    expect(p.campos()).toEqual([false, false]);
    expect(p.enlace.hidden).toBe(true);
    expect(red.sorteos).toHaveLength(0);
  }, 30_000);
});
