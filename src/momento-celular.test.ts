// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { T } from "./i18n";
import { type Guardia, abrirGuardia, comprobarElMomento } from "./ui/ayuda-de-pruebas-momento";

/**
 * El momento del sorteo tampoco se interrumpe en el celular de quien se anota en un evento (`docs/ux.md`, El momento del
 * sorteo): con la fila esperando, abrir el enlace de la lista para buscarse (`lista.html`) o el del evento para ver quién ganó
 * (`evento.html`) no pide cuenta, permisos, Google ni nada que solo hace falta después. Corren las páginas de verdad (su HTML con
 * el bloque de textos que le pone el armado, su cabecera `pagina.ts` y su aviso de versión nueva); de mentira, solo la red. Con
 * los textos de verdad, lo que la página escribe desde el código se lee como lo lee la persona, y la guardia reconoce una oferta
 * o una pregunta por lo que dice.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  quicknet: { round: number; signature: string };
  cases: { k: number; winners: number[] }[];
};

const h = vi.hoisted(() => ({ nombres: ["Ana Quispe", "Beto Mamani", "Nora Choque"] }));

vi.mock("./protocol/proof", async (orig) => ({ ...(await orig<typeof import("./protocol/proof")>()), decodePreview: async () => ({ names: h.nombres, prize: "Una mochila" }) }));
vi.mock("./protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("./protocol/quicknet", async (orig) => ({ ...(await orig<typeof import("./protocol/quicknet")>()), fetchRound: async () => ({ round: V.quicknet.round, signature: V.quicknet.signature }) }));

// El show de cada sorteo arranca solo y dibuja con la placa: acá pasa de una, y la página dice quién ganó.
const show = vi.hoisted(() => ({ reproducir: vi.fn(async () => true) }));
vi.mock("./ui/reproducir-show", () => ({ adelantar: () => undefined, reproducir: show.reproducir }));

/** Los textos que el armado mete en la página (`<script id="textos">`), con el mismo plugin de Vite que usan dev y build. */
async function textosDelArmado(f: string): Promise<string> {
  const plugins = config.plugins as Array<{ name: string; transformIndexHtml?: { handler: Function } }>;
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const html = readFileSync(join(process.cwd(), f), "utf8");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const r = (await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, html, { filename: join(process.cwd(), f), path: `/${f}` })) as Array<{ children: string }> | undefined;
  const json = r?.[0]?.children;
  if (!json) throw new Error(`${f}: el armado no le puso el bloque de textos`);
  return json;
}

/**
 * Pone en la prueba el cuerpo de una página como sale del armado: sin sus scripts de código y con su bloque de textos. La
 * página la lee el navegador (`DOMParser`), que reconoce todo `script` como lo escriba la página, y sus nodos pasan al
 * documento de la prueba tal cual. El bloque de textos se arma como elemento, sin escribir HTML.
 */
async function montarPagina(f: string): Promise<void> {
  const leida = new DOMParser().parseFromString(readFileSync(join(process.cwd(), f), "utf8"), "text/html");
  for (const s of Array.from(leida.getElementsByTagName("script"))) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = await textosDelArmado(f);
  document.body.replaceChildren(...Array.from(leida.body.childNodes, (n) => document.importNode(n, true)), textos);
}

/** La página pinta con los textos del armado, no con las claves sueltas. */
async function conSusTextos(): Promise<void> {
  const { textos } = await import("./idioma");
  expect(textos("es").navSortear).toBe(T.es.navSortear);
  expect(Object.keys(textos("es")).length).toBeGreaterThan(20);
}

let guardia: Guardia | null = null;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  // El enlace sin comprimir: jsdom no sabe leer un archivo como flujo.
  vi.stubGlobal("CompressionStream", undefined);
  // jsdom no trae `matchMedia`: el celular, sin pedir menos movimiento y con el tema claro.
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
  guardia?.soltar();
  guardia = null;
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe("el celular de quien se anota en un evento", () => {
  it("abrir la lista y buscarse no pide nada", async () => {
    history.replaceState(null, "", "/lista.html#p=lista");
    await montarPagina("lista.html");
    guardia = abrirGuardia({ teclas: true });
    await import("./lista");
    await conSusTextos();
    await vi.waitFor(() => expect(document.querySelectorAll("#l-lista li")).toHaveLength(h.nombres.length));
    const buscar = document.getElementById("l-buscar") as HTMLInputElement;
    buscar.value = "Nora";
    buscar.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(document.getElementById("l-buscar-out")?.textContent ?? "").not.toBe(""));
    comprobarElMomento("buscarse en la lista desde el celular", guardia.soltar());
  });

  it("abrir el enlace del evento para ver quién ganó no pide nada", async () => {
    const { encodeEvento } = await import("./protocol/evento");
    const ganadores = (V.cases.find((c) => c.k === 1)?.winners ?? []).map((i) => V.list[i] as string);
    const hash = await encodeEvento("Meetup de diciembre", [{ v: 1, names: [...V.list], round: V.quicknet.round, signature: V.quicknet.signature, prize: "Una mochila", ganadores }]);
    history.replaceState(null, "", `/evento.html${hash.startsWith("#") ? hash : `#${hash}`}`);
    await montarPagina("evento.html");
    guardia = abrirGuardia({ teclas: true });
    await import("./evento");
    await conSusTextos();
    await vi.waitFor(() => expect(document.getElementById("ev-veredicto")?.className ?? "").toMatch(/verdict (ok|partial|bad)/), { timeout: 20_000 });
    // El show arrancó sin un toque y terminó. Lo último que hace la página es ir a quien ganó: antes de eso todavía está trabajando.
    await vi.waitFor(() => expect(document.activeElement?.matches(".ev-gana")).toBe(true), { timeout: 20_000 });
    expect(show.reproducir).toHaveBeenCalledOnce();
    expect(document.querySelector(".ev-gana b")?.textContent).toBe(ganadores[0]);
    comprobarElMomento("ver el evento desde el celular", guardia.soltar());
  });
});
