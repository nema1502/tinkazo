import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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
