import { execFile } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeProof } from "../../src/protocol/proof";
import { look, tell } from "../check/src/more";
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

/**
 * El ejemplo del servidor con una base puesta donde su encabezado dice que va la de quien integra. Es lo único que se le cambia. En Windows,
 * Git puede dejar el archivo con otros finales de renglón: se lo busca igual, y si el ejemplo deja de tener esos dos lugares, falla.
 */
function conUnaBase(escrito) {
  let codigo = escrito.replaceAll("\r\n", "\n");
  for (const [de, a] of [
    ["async function load() {\n  return [];\n}", "async function load() {\n  return [...globalThis.__base].map(([campaign, draw]) => [campaign, JSON.parse(draw)]);\n}"],
    ["async function save(campaign, draw) {}", "async function save(campaign, draw) { globalThis.__base.set(campaign, JSON.stringify(draw)); }"],
  ]) {
    expect(codigo).toContain(de);
    codigo = codigo.replace(de, () => a);
  }
  return codigo;
}

it("el ejemplo del servidor se lee igual con los finales de renglón de Windows, y sin dónde guardar se dice", () => {
  const lf = readFileSync(join(EJEMPLOS, "server.mjs"), "utf8").replaceAll("\r\n", "\n");
  expect(conUnaBase(lf.replaceAll("\n", "\r\n"))).toBe(conUnaBase(lf));
  expect(conUnaBase(lf)).toContain("globalThis.__base.set(campaign");
  for (const sin of ["async function load()", "async function save(campaign, draw)"]) expect(() => conUnaBase(lf.replace(sin, "async function otra()"))).toThrow();
});

it("retoma veinte códigos sin volver a sellar y Comprobalo lee el mismo recibo", async () => {
  instalar("resume.ts");
  const { start, finish } = await traer("resume.ts");
  const saved = JSON.parse(JSON.stringify(await start()));
  const transaccionDe = async (recibo) => (await decodeProof(new URL(recibo).hash.slice(1))).stx;
  expect(await transaccionDe(saved.receipt)).toMatch(/^[0-9a-f]{64}$/);
  expect(saved.people).toEqual(Array.from({ length: 20 }, (_, i) => "C" + String(i + 1).padStart(2, "0")));
  cortarLaLectura();
  await expect(finish(saved)).rejects.toThrow();
  arreglar();
  const { result, verification } = await finish(saved);
  expect(red.sorteos).toHaveLength(1);
  expect(result).toMatchObject({ id: "1", recorded: true });
  // Con el número solo se perdía la transacción del sello, y sin ella el comprobante deja de poder comprobarse cuando el contrato ya no lo guarda.
  expect(await transaccionDe(result.receipt)).toBe(await transaccionDe(saved.receipt));
  expect(result.winners).toHaveLength(2);
  expect(result.alternates).toHaveLength(1);
  expect(new Set([...result.winners, ...result.alternates].map(w => w.name)).size).toBe(3);
  expect(verification).toMatchObject({ status: "valid", id: "1", winners: result.winners, alternates: result.alternates });

  vi.stubGlobal("fetch", red.fetch);
  const now = vi.spyOn(Date, "now").mockImplementation(red.clock.now);
  try {
    const found = tell(await look(result.receipt), "es");
    expect(found.open.href).toBe(result.receipt);
    expect(found.rows[2].names).toEqual(result.winners.map(w => w.name));
    expect(found.rows[2].alternates).toEqual(result.alternates.map(w => w.name));
  } finally {
    now.mockRestore();
  }
});

describe("el servidor", () => {
  let cerrar;
  afterEach(() => cerrar?.());

  /** La base de quien integra: guarda texto, así que lo que no entra en JSON se pierde, como en una de verdad. */
  let base;
  beforeEach(() => (globalThis.__base = base = new Map()));
  afterEach(() => delete globalThis.__base);
  let arranques = 0;
  /** Un arranque del servidor. Lo único que se le cambia es lo que el encabezado dice que es de quien integra: dónde guarda. */
  async function levantar() {
    const libre = await new Promise((r) => {
      const s = createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => r(port));
      });
    });
    instalar("server.mjs");
    const archivo = `server-${++arranques}.mjs`;
    writeFileSync(join(carpeta, "examples", archivo), conUnaBase(readFileSync(join(EJEMPLOS, "server.mjs"), "utf8")));
    const http = await import("node:http");
    const escucha = vi.spyOn(http.Server.prototype, "listen");
    vi.stubEnv("PORT", String(libre));
    vi.stubEnv("STELLAR_SECRET", "");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await traer(archivo);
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

  it("si la cuenta se quedó sin saldo para grabar el resultado, dice quiénes ganaron y que falta, y al pedirlo de nuevo o al reiniciar lo graba", async () => {
    const s = await levantar();
    const sinSaldo = () => {
      red.antes = (p) => {
        if (red.sorteos.length && p.metodo === "simulateTransaction") red.cuentaSinSaldo(red.sorteos[0].organizer);
      };
    };
    const conSaldo = async () => {
      arreglar();
      await red.fetch(`https://friendbot.example.org/?addr=${red.sorteos[0].organizer}`);
    };
    sinSaldo();
    await s.pedir();
    const falta = await s.hasta("unrecorded", "done", "failed");
    expect(falta).toMatchObject({ status: "unrecorded", id: "1", notRecorded: { code: "draw-rejected" } });
    expect(falta.winners).toHaveLength(2);
    expect(red.sorteos[0].draw).toBeUndefined();
    const guardado = base.get("diciembre");
    // Mientras se vuelve a intentar, quienes ganaron siguen a la vista.
    await conSaldo();
    expect((await s.pedir()).winners).toEqual(falta.winners);
    const listo = await s.hasta("done", "failed");
    expect(listo).toMatchObject({ status: "done", winners: falta.winners });
    expect(listo).not.toHaveProperty("notRecorded");
    expect(red.sorteos[0].draw).toBeTruthy();
    // Y si el servidor arranca con uno sin grabar, lo graba solo.
    await cerrar();
    delete red.sorteos[0].draw;
    base.set("diciembre", guardado);
    expect(await (await levantar()).hasta("done", "failed")).toMatchObject({ status: "done", winners: falta.winners });
    expect(red.sorteos).toHaveLength(1);
  }, 45_000);

  it("con ids, quienes ganaron vuelven con su id y su nombre también si se lo pide de nuevo después de una falla o si se reinicia", async () => {
    const s = await levantar();
    const people = ["u1", "u2", "u3", "u4"].map((id) => ({ id, name: `Persona ${id}` }));
    // El id repetido hace falta retomarlo con la misma regla.
    const pedido = { people: [...people, people[0]], repeated: "once" };
    cortarElResultado();
    await s.pedir(pedido);
    expect(await s.hasta("done", "failed")).toMatchObject({ status: "failed", receipt: expect.any(String) });
    const guardado = base.get("diciembre");
    arreglar();
    await s.pedir(pedido);
    const listo = await s.hasta("done", "failed");
    expect(listo.winners).toHaveLength(2);
    for (const { id, name } of listo.winners) expect([people.some((p) => p.id === id), name]).toEqual([true, `Persona ${id}`]);
    await cerrar();
    delete red.sorteos[0].draw;
    base.set("diciembre", JSON.stringify({ ...JSON.parse(guardado), shown: { ...JSON.parse(guardado).shown, status: "sealed" } }));
    expect((await (await levantar()).hasta("done", "failed")).winners).toEqual(listo.winners);
    expect(red.sorteos).toHaveLength(1);
  }, 45_000);

  it("con códigos dice que no antes de sellar nada: no guarda los papeles, y quienes ganan quedarían como códigos que nadie abre", async () => {
    const s = await levantar();
    expect(await s.pedir({ codes: true })).toEqual({ error: expect.stringContaining("cannot seal with codes") });
    expect((await fetch(`${s.url}/diciembre`)).status).toBe(404);
    expect([base.size, red.sorteos.length]).toEqual([0, 0]);
    await s.pedir({ codes: false });
    expect(await s.hasta("done", "failed")).toMatchObject({ status: "done" });
  }, 30_000);

  it("lo que se pide para el sorteo se sella tal cual, y lo que no existe se dice en vez de sellar con otra regla", async () => {
    const s = await levantar();
    await s.pedir({ winners: 1, alternates: 2 });
    const listo = await s.hasta("done");
    expect(listo.winners).toHaveLength(1);
    expect(listo.alternates).toHaveLength(2);
    await s.pedir({ campaign: "otra", winer: 1 });
    const mal = await vi.waitUntil(async () => {
      const d = await (await fetch(`${s.url}/otra`)).json();
      return d.status === "failed" && d;
    }, { timeout: 20_000, interval: 20 });
    expect(mal.error).toMatchObject({ code: "option-unknown", message: expect.stringContaining("winer") });
    expect(red.sorteos).toHaveLength(1);
  }, 30_000);

  it.each([
    ["enseguida", false],
    ["una semana después", true],
  ])("con nombres repetidos, un sello sin confirmar se retoma %s con la misma regla", async (_, tarde) => {
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    const s = await levantar();
    vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
    const pedido = { people: ["Ana", "Beto", "Nora", "ana"], repeated: "once" };
    cortarLaLectura();
    await s.pedir(pedido);
    await s.hasta("failed");
    arreglar();
    if (tarde) await red.clock.sleep(8 * 24 * 3_600_000);
    await s.pedir(pedido);
    expect(await s.hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
    expect(red.sorteos).toHaveLength(1);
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

  describe("si se reinicia", () => {
    beforeEach(() => vi.spyOn(Date, "now").mockImplementation(() => red.clock.now()));
    /** Pide un sorteo y devuelve lo que había en la base cuando se cortó: el servidor que sigue arranca con eso. */
    async function cortadoEn(momento) {
      const s = await levantar();
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      let foto;
      red.despues = (p) => {
        if (!foto && momento(p)) foto = new Map(base);
      };
      await s.pedir();
      await s.hasta("done");
      red.despues = () => undefined;
      await cerrar();
      expect(foto).toBeTruthy();
      base.clear();
      for (const [k, v] of foto) base.set(k, v);
      return JSON.parse(foto.get("diciembre"));
    }
    const arrancar = async () => {
      const s = await levantar();
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      return s;
    };

    it("esperando el número, al arrancar termina ese sorteo sin que nadie lo pida", async () => {
      const guardado = await cortadoEn((p) => new URL(p.url).host.includes("drand"));
      expect(guardado.shown.status).toBe("sealed");
      delete red.sorteos[0].draw;
      const listo = await (await arrancar()).hasta("done");
      expect(listo).toMatchObject({ id: "1" });
      expect((await comprobar(listo.receipt)).valid).toBe(true);
      expect(red.sorteos).toHaveLength(1);
    }, 45_000);

    it("con el sello en camino, si entró lo encuentra y no sella otro", async () => {
      const guardado = await cortadoEn((p) => p.metodo === "sendTransaction");
      expect(guardado.shown).toEqual({ status: "sealing" });
      delete red.sorteos[0].draw;
      expect(await (await arrancar()).hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
      expect(red.sorteos).toHaveLength(1);
    }, 45_000);

    /** El estado de una campaña cualquiera, cuando ya terminó. */
    const fin = (s, campana) =>
      vi.waitUntil(
        async () => {
          const d = await (await fetch(`${s.url}/${campana}`)).json();
          return ["done", "failed"].includes(d.status) && d;
        },
        { timeout: 20_000, interval: 20 },
      );
    /** Lo que había en la base justo antes de mandar un sello, que entonces no sale. */
    const fotoAntesDe = (sellados) => {
      const foto = new Map();
      red.antes = (p) => {
        if (p.metodo !== "sendTransaction" || red.sorteos.length !== sellados) return undefined;
        if (!foto.size) for (const [k, v] of base) foto.set(k, v);
        return 503;
      };
      return foto;
    };
    const volverA = (foto) => {
      expect(foto.size).toBeGreaterThan(0);
      base.clear();
      for (const [k, v] of foto) base.set(k, v);
    };

    it("con dos campañas de la misma lista a medias, cada una termina con su sorteo y con lo que pidió", async () => {
      const s = await levantar();
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      // Se corta con el primer sello recién mandado y la segunda campaña recién pedida.
      const foto = new Map();
      red.despues = (p) => {
        if (p.metodo === "sendTransaction" && !foto.has("diciembre")) foto.set("diciembre", base.get("diciembre"));
      };
      base.set = (campana, draw) => {
        if (campana === "enero" && !foto.has("enero")) foto.set("enero", draw);
        return Map.prototype.set.call(base, campana, draw);
      };
      await s.pedir({ winners: 2 });
      await s.pedir({ campaign: "enero", winners: 1 });
      expect([(await fin(s, "diciembre")).status, (await fin(s, "enero")).status]).toEqual(["done", "done"]);
      red.despues = () => undefined;
      await cerrar();
      volverA(foto);
      // Entró solo el primero.
      red.sorteos.length = 1;
      delete red.sorteos[0].draw;
      await red.clock.sleep(300_000);
      const otro = await arrancar();
      const [diciembre, enero] = [await fin(otro, "diciembre"), await fin(otro, "enero")];
      expect(diciembre).toMatchObject({ status: "done", id: "1" });
      expect(diciembre.winners).toHaveLength(2);
      expect(enero).toMatchObject({ status: "done", id: "2" });
      expect(enero.winners).toHaveLength(1);
      expect(red.sorteos).toHaveLength(2);
    }, 45_000);

    it("si el sello no salió, no toma por suyo uno de antes con la misma lista, aunque esa campaña ya no esté guardada", async () => {
      const s = await levantar();
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      await s.pedir();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
      const foto = fotoAntesDe(1);
      await s.pedir({ campaign: "enero" });
      await fin(s, "enero");
      await cerrar();
      arreglar();
      foto.delete("diciembre");
      volverA(foto);
      // Y otra persona selló la misma lista después.
      const { listHash, count, numWinners, meta } = red.sorteos[0];
      red.sellarAfuera({ listHash, count, numWinners, meta });
      const { at } = JSON.parse(base.get("enero")).sealing;
      vi.spyOn(Date, "now").mockImplementation(() => at + 200_000);
      const otro = await levantar();
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      expect(await fin(otro, "enero")).toMatchObject({ status: "done", id: "3" });
    }, 45_000);

    it("si el sello puede ser de otra campaña que también quedó sin saberse, no adivina", async () => {
      const guardado = await cortadoEn((p) => p.metodo === "sendTransaction");
      const { sealing, ask } = guardado;
      base.set("enero", JSON.stringify({ ask, sent: { ...sealing, transaction: "ab".repeat(32) }, shown: { status: "failed" } }));
      await red.clock.sleep(300_000);
      const s = await arrancar();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "failed", error: { code: "seal-unconfirmed" } });
      // Se sale pidiendo la otra, que se resuelve por su transacción, y después esta.
      await s.pedir({ campaign: "enero" });
      expect(await fin(s, "enero")).toMatchObject({ status: "done", id: "2" });
      await s.pedir();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
      expect(red.sorteos).toHaveLength(2);
    }, 45_000);

    it("con otra campaña de la misma lista en otro orden tampoco adivina, y con una de otra cosa sigue", async () => {
      const guardado = await cortadoEn((p) => p.metodo === "sendTransaction");
      const { sealing, ask } = guardado;
      const otra = (mas) => JSON.stringify({ ask: { ...ask, people: [...ask.people].reverse(), ...mas }, sent: { ...sealing, transaction: "ab".repeat(32) }, shown: { status: "failed" } });
      base.set("enero", otra({}));
      await red.clock.sleep(300_000);
      let s = await arrancar();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "failed", error: { code: "seal-unconfirmed" } });
      await cerrar();
      base.set("enero", otra({ what: "Another prize" }));
      s = await arrancar();
      await s.pedir();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
      expect(red.sorteos).toHaveLength(1);
    }, 45_000);

    it("no toma por suyo un sorteo de la misma lista y de otra cosa", async () => {
      await cortadoEn((p) => p.metodo === "sendTransaction");
      // El suyo no entró, y desde la misma cuenta se selló otro premio con la misma gente.
      Object.assign(red.sorteos[0], { meta: "Another prize", draw: undefined });
      await red.clock.sleep(300_000);
      expect(await (await arrancar()).hasta("done", "failed")).toMatchObject({ status: "done", id: "2" });
      expect(red.sorteos).toHaveLength(2);
    }, 45_000);

    it("con el sello en camino, si no entró sella recién cuando ya no puede entrar", async () => {
      await cortadoEn((p) => p.metodo === "sendTransaction");
      red.sorteos.length = 0;
      await red.clock.sleep(300_000);
      const guardados = [];
      base.set = (campana, draw) => (guardados.push(JSON.parse(draw)), Map.prototype.set.call(base, campana, draw));
      expect(await (await arrancar()).hasta("done", "failed")).toMatchObject({ status: "done", id: "1" });
      expect(red.sorteos).toHaveLength(1);
      // Mientras espera su turno ya no figura con un sello en camino.
      expect(guardados[0].sealing).toBeUndefined();
    }, 45_000);

    it("con el sello en camino y mucho después, si no lo encuentra no sella a ciegas: lo dice", async () => {
      await cortadoEn((p) => p.metodo === "sendTransaction");
      red.sorteos.length = 0;
      await red.clock.sleep(3 * 3_600_000);
      const s = await arrancar();
      expect(await s.hasta("done", "failed")).toMatchObject({ status: "failed", error: { code: "seal-unconfirmed" } });
      await s.pedir();
      expect((await s.hasta("done", "failed")).status).toBe("failed");
      expect(red.sorteos).toHaveLength(0);
    }, 45_000);
  });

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
      otraVez: document.querySelector("#again"),
      estado: () => document.querySelector("#status").textContent,
      ganan: () => [...document.querySelectorAll("#result li")].map((x) => x.textContent),
      escribir: (gente, ganan = 1) => {
        document.querySelector("#people").value = gente;
        document.querySelector("#winners").value = String(ganan);
      },
      /** Termina de escribir: el navegador avisa cuando se sale del cuadro. */
      salir: () => document.querySelector("#people").dispatchEvent(new Event("change", { bubbles: true })),
      tocar: () => document.querySelector("form").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })),
      espera: () => vi.waitUntil(() => !boton.disabled, { timeout: 20_000, interval: 10 }),
      campos: () => [...document.querySelectorAll("textarea, input")].map((x) => x.disabled),
      escrito: () => [...document.querySelectorAll("textarea, input")].map((x) => x.value),
    };
  }

  it("sortea, y al terminar deja todo listo para otro", async () => {
    const p = await abrir();
    expect(p.enlace.hidden).toBe(true);
    // Ni con la lista ya cerrada, mientras se espera: el enlace saca de la página, y falta saber quién ganó.
    const conLaListaCerrada = [];
    red.antes = () => void (red.sorteos.length && conLaListaCerrada.push(p.enlace.hidden));
    p.tocar();
    await p.espera();
    arreglar();
    expect([conLaListaCerrada.length > 2, new Set(conLaListaCerrada)]).toEqual([true, new Set([true])]);
    expect(p.enlace.hidden).toBe(false);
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
    expect(q.otraVez.hidden).toBe(true);
  }, 30_000);

  it("si no se pudo preparar al abrir, lo dice ahí y se prueba de nuevo ahí, sin esperar al toque de Sortear", async () => {
    red.antes = () => 503;
    const p = await abrir();
    await vi.waitUntil(() => !p.otraVez.hidden, { timeout: 5_000, interval: 5 });
    expect(p.estado()).toContain("could not get ready yet");
    expect(p.otraVez.textContent).toBe("Try again");
    // Se puede seguir con la lista, y todavía no hay ningún sorteo a medias.
    expect(p.campos()).toEqual([false, false]);
    p.otraVez.click();
    await vi.waitUntil(() => !p.otraVez.hidden, { timeout: 5_000, interval: 5 });
    arreglar();
    p.otraVez.click();
    const listos = () => red.pedidos.filter((x) => new URL(x.url).host === "friendbot.example.org").length;
    await vi.waitUntil(() => listos() === 1, { timeout: 5_000, interval: 5 });
    expect([p.otraVez.hidden, p.estado()]).toEqual([true, ""]);
    p.tocar();
    await p.espera();
    expect(p.ganan(), p.estado()).toHaveLength(1);
    expect(listos()).toBe(1);
  }, 30_000);

  it.each([
    ["la lectura del sello", cortarLaLectura, "We do not know yet"],
    ["el resultado", cortarElResultado, "The list is already closed"],
  ])("si falla %s, el botón termina el mismo sorteo, también después de recargar", async (_, cortar, dice) => {
    cortar();
    const p = await abrir();
    p.escribir("Hugo\nZoe\nRita", 2);
    p.tocar();
    await p.espera();
    expect(p.estado()).toContain(dice);
    expect(p.boton.textContent).toBe("Finish the draw");
    // La lista ya no se puede cambiar, y lo único para tocar es terminar el sorteo.
    expect(p.campos()).toEqual([true, true]);
    expect(p.enlace.hidden).toBe(true);

    // Otra vez, con la red todavía caída: sigue siendo el mismo.
    p.tocar();
    await p.espera();
    arreglar();
    const q = await abrir();
    // Mientras termina, muestra la lista que se cerró y no la de muestra.
    expect(q.escrito()).toEqual(["Hugo\nZoe\nRita", "2"]);
    await q.espera();
    expect(q.ganan(), q.estado()).toHaveLength(2);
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

  it("lo que está mal en la lista lo dice al escribirla, antes de tocar Sortear", async () => {
    const p = await abrir();
    p.escribir("Ana\nBeto\nana\n");
    p.salir();
    await vi.waitUntil(() => p.estado(), { timeout: 5_000, interval: 5 });
    expect(p.estado()).toContain("A name is there twice");
    p.escribir("Ana\nBeto\n", 40);
    p.salir();
    await vi.waitUntil(() => !p.estado().includes("twice"), { timeout: 5_000, interval: 5 });
    expect(p.estado()).toContain("There are not enough people");
    p.escribir("Ana\nBeto\n");
    p.salir();
    await vi.waitUntil(() => !p.estado(), { timeout: 5_000, interval: 5 });
    expect(red.sorteos).toHaveLength(0);
    // Ya sorteando no dice nada más que cómo va.
    const mudo = [];
    red.antes = () => void mudo.push(!p.estado());
    p.tocar();
    p.salir();
    await p.espera();
    expect([mudo.length > 5, mudo.includes(true), p.estado()]).toEqual([true, false, "Here they are"]);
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

  describe("si se recarga mientras cierra la lista", () => {
    beforeEach(() => vi.spyOn(Date, "now").mockImplementation(() => red.clock.now()));
    /** Lo que había guardado en el navegador justo cuando el sello salía. */
    async function recargadaAlSellar() {
      const p = await abrir();
      p.escribir("Ana\nBeto\nNora\n", 2);
      let foto;
      red.despues = (x) => {
        if (x.metodo === "sendTransaction") foto ??= new Map(guardado);
      };
      p.tocar();
      await p.espera();
      expect(p.ganan(), p.estado()).toHaveLength(2);
      red.despues = () => undefined;
      expect(foto.size).toBe(1);
      for (const [k, v] of foto) guardado.set(k, v);
    }

    it("y el sello entró, termina ese sorteo y no cierra otra vez la lista", async () => {
      await recargadaAlSellar();
      delete red.sorteos[0].draw;
      const q = await abrir();
      await q.espera();
      expect(q.ganan(), q.estado()).toHaveLength(2);
      expect(red.sorteos).toHaveLength(1);
      expect([...guardado.keys()]).toEqual([]);
    }, 30_000);

    it("y el sello entró, lo encuentra aunque el reloj del aparato ande corrido una hora", async () => {
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now() + 3_600_000);
      await recargadaAlSellar();
      delete red.sorteos[0].draw;
      const q = await abrir();
      await q.espera();
      expect(q.ganan(), q.estado()).toHaveLength(2);
      expect(red.sorteos).toHaveLength(1);
    }, 30_000);

    it("y era el segundo sorteo de la misma gente y no salió, no anuncia a quienes ganaron el primero", async () => {
      const p = await abrir();
      p.tocar();
      await p.espera();
      expect(p.ganan(), p.estado()).toHaveLength(1);
      let foto;
      red.antes = (x) => {
        if (x.metodo !== "sendTransaction") return undefined;
        foto ??= new Map(guardado);
        return 503;
      };
      p.tocar();
      await p.espera();
      arreglar();
      expect(foto.size).toBe(1);
      for (const [k, v] of foto) guardado.set(k, v);
      // Otra persona con la misma lista tampoco es este sorteo.
      const { listHash, count, numWinners, meta } = red.sorteos[0];
      red.sellarAfuera({ listHash, count, numWinners, meta });
      const { at } = JSON.parse([...foto.values()][0]);
      vi.spyOn(Date, "now").mockImplementation(() => at + 30_000);
      const q = await abrir();
      await q.espera();
      expect([q.ganan(), q.enlace.hidden]).toEqual([[], true]);
      expect(q.estado()).toContain("We do not know yet");
      vi.spyOn(Date, "now").mockImplementation(() => at + 300_000);
      q.tocar();
      await q.espera();
      expect(q.ganan()).toEqual([]);
      expect(q.estado()).toContain("nothing was closed");
      expect(red.sorteos).toHaveLength(2);
    }, 30_000);

    it("y no entró, dice que no se sabe, y deja empezar otro recién cuando ya no puede entrar, con la misma lista escrita", async () => {
      await recargadaAlSellar();
      red.sorteos.length = 0;
      vi.spyOn(Date, "now").mockImplementation(() => JSON.parse([...guardado.values()][0] ?? "{}").at + 30_000);
      const q = await abrir();
      await q.espera();
      expect(q.estado()).toContain("We do not know yet");
      expect(q.campos()).toEqual([true, true]);
      vi.spyOn(Date, "now").mockImplementation(() => red.clock.now());
      await red.clock.sleep(300_000);
      q.tocar();
      await q.espera();
      expect(q.estado()).toContain("nothing was closed");
      expect(q.campos()).toEqual([false, false]);
      expect(q.escrito()).toEqual(["Ana\nBeto\nNora", "2"]);
      expect(red.sorteos).toHaveLength(0);
      q.tocar();
      await q.espera();
      expect(q.ganan(), q.estado()).toHaveLength(2);
    }, 30_000);
  });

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
