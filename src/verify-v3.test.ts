// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { LISTA, fuentesDe, noche, nocheAbierta, vistos } from "./comprobar-v3/ayuda-de-pruebas";
import type { Fuentes } from "./comprobar-v3/juntar";
import type { SalaBuscada } from "./comprobar-v3/fuentes";
import { T } from "./i18n";
import { decirEn } from "./i18n-v3/verificar";
import { todoQuieto } from "./prueba-todo-quieto";
import type { Noche } from "./recibo-v3/ayuda-de-pruebas";
import { escribirRecibo, type Recibo } from "./recibo-v3/recibo";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";
import type { AvisoV3 } from "./stellar/v3/avisos";

/**
 * Comprobar un evento de punta a punta (verificar.html y `verify.ts`), con la cara de siempre y con la nueva. De mentira es solo la red:
 * el enlace se lee, el evento se rehace y se pinta con el código de verdad.
 */

const h = vi.hoisted(() => {
  // El entorno de la página trae su propio Uint8Array, y la librería de Stellar no reconoce como suyos los bytes que arma Node.
  globalThis.Uint8Array = new TextEncoder().encode("").constructor as Uint8ArrayConstructor;
  return { fuentes: null as unknown, bajo: 0, sala: null as unknown, conSalas: true };
});
vi.mock("./comprobar-v3/fuentes", () => {
  h.bajo += 1;
  return { get FUENTES() { return h.fuentes; }, haySalas: () => h.conSalas, buscarSala: async () => h.sala };
});

const es = decirEn("es");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

async function textosDelArmado(): Promise<string> {
  const plugins = (config.plugins as unknown[]).flat() as { name: string; transformIndexHtml?: { handler: Function } }[];
  const plugin = plugins.find((p) => p.name === "tinkazo:textos-por-pagina");
  const archivo = join(process.cwd(), "verificar.html");
  const avisar = (s: string): never => {
    throw new Error(s);
  };
  const r = (await plugin?.transformIndexHtml?.handler.call({ warn: avisar }, readFileSync(archivo, "utf8"), { filename: archivo, path: "/verificar.html" })) as { children: string }[];
  return r[0]?.children ?? "";
}

type Cara = "siempre" | "nueva";
async function montar(cara: Cara, fragmento: string): Promise<void> {
  const original = readFileSync(resolve("verificar.html"), "utf8");
  const deLaNueva = { es: { ...T.es, ...TEXTOS_SITIO.es }, en: { ...T.en, ...TEXTOS_SITIO.en } };
  const html = cara === "nueva" ? (paginaNueva("verificar.html", original, {}, deLaNueva.es) ?? "") : original;
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const s of [...doc.getElementsByTagName("script")]) s.remove();
  const textos = document.createElement("script");
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = cara === "nueva" ? JSON.stringify(deLaNueva) : await textosDelArmado();
  document.body.className = doc.body.className;
  delete document.body.dataset.evento;
  document.body.replaceChildren(...doc.body.children, textos);
  history.replaceState(null, "", `/verificar.html${fragmento}`);
  await import("./verify");
  if (cara === "nueva") await import("./sitio/comprobar");
}

const fragmento = (x: unknown): string => `#r${Buffer.from(JSON.stringify(x), "utf8").toString("base64url")}`;
const enlaceDe = (r: Recibo): string => fragmento(escribirRecibo(r));
const clase = (): string => $("verdict").className;
const terminado = (): Promise<unknown> => vi.waitFor(() => expect(document.body.dataset.evento).toBe("listo"), { timeout: 20_000 });

async function abrir(cara: Cara, n: Noche, cambios: { recibo?: Partial<Recibo>; red?: Partial<Fuentes> } = {}): Promise<void> {
  h.fuentes = fuentesDe(n, cambios.red).fuentes;
  await montar(cara, enlaceDe(n.recibo(cambios.recibo)));
  await terminado();
}

/** Dos sorteos con la misma lista: en el segundo no llegó nadie más. */
async function conLaMismaGente(): Promise<Noche> {
  const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
  return new Noche().empezar(LISTA, { etiquetas: ["1. Parlante"] }).seguir({ etiquetas: ["2. Bici"] }).terminar();
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  Object.assign(h, { bajo: 0, sala: null, conSalas: true });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  Element.prototype.scrollIntoView = () => undefined;
  Element.prototype.scrollTo = () => undefined;
});
afterEach(async () => {
  // Lo que la página todavía estaba bajando se quedaba con los módulos que preparaba la prueba siguiente.
  await todoQuieto();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe.each(["siempre", "nueva"] as const)("el evento con la cara %s", (cara) => {
  it.each(["DecompressionStream", "deflate-raw"])("sin %s explica cómo abrir el comprobante, sin dar un veredicto", async (falta) => {
    const datos = JSON.stringify({ v: 2, names: LISTA, round: 123 });
    const enlace = "#z" + deflateRawSync(datos).toString("base64url");
    vi.stubGlobal("CompressionStream", class {});
    vi.stubGlobal("DecompressionStream", falta === "DecompressionStream" ? undefined : class {
      constructor() { throw new TypeError("deflate-raw"); }
    });
    await montar(cara, enlace);
    await terminado();
    if (cara === "nueva") await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    expect([clase(), $("verdict-title").textContent, $("verdict-detail").textContent]).toEqual([
      "verdict partial", "Este navegador no lo puede abrir", es("viejoD"),
    ]);
    expect($("verdict-detail").textContent).toContain("abrí el enlace en otro aparato");
    // Queda el aviso y copiar el enlace: ni marcas, ni buscador, ni Ver el detalle, ni pegar el mismo enlace otra vez.
    if (cara === "nueva") {
      expect(document.body.classList.contains("s-sin-sorteo")).toBe(true);
      expect($("s-pegar-otro").hidden).toBe(true);
      expect($("s-tecnico").closest("[hidden]")).not.toBeNull();
    }
    for (const id of ["v-buscar", "sec-checks"]) expect($(id).closest("[hidden]"), id).not.toBeNull();
    expect($("btn-compartir").style.display).toBe("none");
    const copiar = (): HTMLButtonElement => document.querySelector("#ev3-otra-vez button") as HTMLButtonElement;
    expect([...document.querySelectorAll("#verdict #ev3-otra-vez button")].map((b) => b.textContent)).toEqual([es("copiar")]);
    const copiado = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copiado } });
    try {
      copiar().click();
      await vi.waitFor(() => expect(copiar().textContent).toBe(es("yaCopiado")));
      expect(copiado).toHaveBeenCalledWith(location.href);
      // Si el navegador no deja copiar, el enlace queda a la vista y elegido, una sola vez.
      copiado.mockRejectedValue(new Error("no"));
      copiar().click();
      copiar().click();
      await vi.waitFor(() => expect([...document.querySelectorAll<HTMLInputElement>("#ev3-otra-vez input")].map((x) => x.value)).toEqual([location.href]));
      expect(document.querySelector<HTMLInputElement>("#ev3-otra-vez input")?.selectionEnd).toBe(location.href.length);
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("en verde: cuántos sorteos hubo y quién se llevó cada premio, sin nada de un sorteo suelto", async () => {
    const n = noche();
    await abrir(cara, n);
    expect(clase()).toBe("verdict ok");
    expect($("verdict-title").textContent).toBe(es("okT"));
    expect($("verdict-detail").textContent).toContain("3 sorteos, 4 premios y 13 personas.");
    const quienes = [...document.querySelectorAll("#ev3 .ev3-quien")].map((x) => x.textContent);
    expect(quienes).toEqual(n.red.results().flatMap((r) => r.owners.map((l) => n.lista[l as number])));
    expect([...document.querySelectorAll("#ev3 .ev3-que")].map((x) => x.textContent)).toEqual(["Parlante", "Taza", "Polera", "Bici"]);
    expect([$("sec-result").hidden, $("sec-seals").hidden, $("v-steps").closest("section")?.hidden]).toEqual([true, true, true]);
    // Ningún desplegable queda a la vista sin nada adentro: Rehacerlo por tu cuenta es de un sorteo suelto.
    const vacios = [...document.querySelectorAll<HTMLElement>("details")].filter((d) => !d.closest("[hidden]") && [...d.children].slice(1).every((x) => (x as HTMLElement).hidden));
    expect(vacios.map((d) => d.id)).toEqual([]);
    expect([...document.querySelectorAll("#checks .check")].map((x) => x.className)).toEqual(Array.from({ length: 7 }, () => "check ok"));
    // Cómo salió cada una se oye una sola vez.
    if (cara === "nueva") await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("ok"));
    expect([...document.querySelectorAll("#checks .check")].map((x) => x.querySelectorAll(".sr-only").length)).toEqual(Array.from({ length: 7 }, () => 1));
    // Mandar es un botón que se ve, y está una sola vez.
    expect($("btn-compartir").style.display).toBe("");
    expect($("btn-compartir").closest("[hidden]")).toBeNull();
    // Todo lo que no se prueba va al lado.
    expect($("ev3-mas").textContent).toContain(es("l-personas-de-verdad"));
    expect($("ev3-mas").textContent).toContain(es("otrosNo"));
    // Lo que baja por primera vez se espera acá, con el tiempo de la prueba: el gancho del final tiene menos.
    await todoQuieto();
  });

  it("el veredicto tiene una sola región viva", async () => {
    await abrir(cara, noche());
    expect($("verdict").getAttribute("aria-live")).toBe(cara === "nueva" ? null : "polite");
    if (cara === "nueva") expect($("s-anuncio").textContent).toContain($("verdict-title").textContent);
  });

  it("la lista lleva la cara de cada persona: la del mundo con la cara nueva", async () => {
    const n = noche();
    await abrir(cara, n);
    const filas = [...document.querySelectorAll("#v-names > i")];
    expect(filas).toHaveLength(n.lista.length);
    const con = (que: string): number => filas.filter((f) => f.querySelector(que)).length;
    expect([con("img"), con(".s-carita")]).toEqual(cara === "nueva" ? [0, n.lista.length] : [n.lista.length, 0]);
    if (cara === "nueva") await vi.waitFor(() => expect(con(".s-carita svg")).toBe(n.lista.length));
  });

  it("en rojo no nombra a nadie, ni ofrece mandarlo", async () => {
    const n = noche();
    await abrir(cara, n, { recibo: { lista: ["Otra persona", ...n.lista.slice(1)] } });
    expect(clase()).toBe("verdict bad");
    expect($("verdict-title").textContent).toBe(es("listaT"));
    expect(document.querySelectorAll(".ev3-quien")).toHaveLength(0);
    expect($("btn-compartir").style.display).toBe("none");
    expect(document.querySelectorAll('.ev3-sorteo[data-estado="bad"]')).toHaveLength(3);
  });

  it("lo que no se pudo mirar está en el veredicto, en amarillo", async () => {
    await abrir(cara, noche(), { red: { codigo: async () => null } });
    expect(clase()).toBe("verdict partial");
    expect($("verdict").textContent).toContain(es("f-codigo-sin-mirar"));
  });

  it("imprime también los nombres que no se cargan en pantalla", async () => {
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    const lista = Array.from({ length: 501 }, (_, i) => "Persona" + (1000 + i));
    await abrir(cara, new Noche().empezar(lista, { etiquetas: ["Libro"] }).terminar());
    expect($("v-names").querySelectorAll("i")).toHaveLength(500);
    const visibles = $("v-names").textContent;
    expect(visibles).not.toContain("Persona1500");
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("beforeprint"));
    expect($("v-names").textContent?.match(/Persona1500/g)).toHaveLength(1);
    window.dispatchEvent(new Event("afterprint"));
    expect($("v-names").textContent).toBe(visibles);
  });

  it("al buscarse dice en qué sorteos entró, y repintar en inglés no lo pierde", async () => {
    const n = noche();
    await abrir(cara, n);
    const campo = $("v-buscar") as HTMLInputElement;
    campo.value = "sara";
    campo.dispatchEvent(new Event("input"));
    expect($("v-buscar-out").textContent).toMatch(/^Sara Villca entró en el sorteo 3\./);
    expect(document.querySelectorAll("#v-names i.match")).toHaveLength(1);
    const { setLang } = await import("./idioma");
    setLang("en");
    expect($("verdict-title").textContent).toBe(decirEn("en")("okT"));
    expect($("v-buscar-out").textContent).toMatch(/^Sara Villca was in draw 3\./);
    expect(document.querySelectorAll("#checks .check")).toHaveLength(7);
    expect($("ev3").textContent).not.toMatch(/Sorteo|Comprobado/);
  });

  it("sin enlace, buscar un evento por su número se ofrece solo con la bandera que prende esos eventos", async () => {
    await montar("siempre", "");
    await vi.dynamicImportSettled();
    expect(document.getElementById("ev3-mas")).toBeNull();
    vi.resetModules();
    vi.stubEnv("VITE_CONTRATO_V3", "1");
    await montar("siempre", "");
    await vi.waitFor(() => expect(document.getElementById("ev3-mas")).not.toBeNull(), { timeout: 20_000 });
    vi.unstubAllEnvs();
  });
});

describe("la página de un evento", () => {
  it("con la cara nueva, las tres marcas dicen lo mismo que las comprobaciones", async () => {
    await abrir("nueva", noche());
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("ok"));
    expect(["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado)).toEqual(["ok", "ok", "ok"]);
  });

  it("un evento abierto no dice que nadie atestigua la lista: dice que la noche sigue", async () => {
    await abrir("nueva", nocheAbierta());
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    expect($("verdict-title").textContent).toBe(es("sigueT"));
    expect($("s-p1").dataset.estado).toBe("ok");
    expect($("s-p1").textContent).not.toContain(TEXTOS_SITIO.es.sP1Nadie);
  });

  it("con la cara nueva, un final que no cuadra no deja las tres marcas en verde", async () => {
    const n = noche();
    const marcas = (): (string | undefined)[] => ["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado);
    const casos: [Partial<Recibo>, Partial<Fuentes>, string][] = [
      [{ tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12), cierre: null }, {}, "siguioT"],
      [{ cierre: null }, { avisos: async () => null }, "finalT"],
    ];
    for (const [recibo, red, titulo] of casos) {
      vi.resetModules();
      await abrir("nueva", n, { recibo, red });
      await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("bad"));
      expect([$("verdict-title").textContent, marcas()]).toEqual([es(titulo as "siguioT"), ["ok", "ok", "bad"]]);
      expect($("s-p3").textContent).toContain(TEXTOS_SITIO.es.sP3Mal);
    }
  });

  it("con la cara nueva, si la lista se usó en otro evento lo dice la marca de la lista", async () => {
    const n = noche();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    const otro = { ...sello, id: "77".repeat(32), opened_at: n.inicio + 900n, hora: n.inicio + 900n, bloque: 7_000_000 } as AvisoV3;
    const { fuentes } = fuentesDe(n);
    await abrir("nueva", n, { red: { avisos: async (red, que, tramo) => vistos([...((await fuentes.avisos(red, que, tramo))?.avisos ?? []), ...(tramo.hasta === undefined ? [otro] : [])]) } });
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    expect($("verdict-title").textContent).toBe(es("otraT"));
    expect(["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado)).toEqual(["pending", "ok", "ok"]);
    expect($("s-p1").textContent).toContain(TEXTOS_SITIO.es.sP1Otra);
  });

  it("una noche que sigue no dice que algo no se pudo comprobar", async () => {
    await abrir("siempre", nocheAbierta());
    expect($("verdict-title").textContent).toBe(es("sigueT"));
    expect(document.getElementById("ev3-falta")).toBeNull();
  });

  it("cada comprobación dice también en palabras si pasó, para quien no ve el color", async () => {
    const n = noche();
    const dicen = (): string[] => [...document.querySelectorAll("#checks .check")].map((x) => `${x.className.replace("check ", "")} ${x.querySelector(".sr-only")?.textContent}`);
    await abrir("siempre", n);
    expect(new Set(dicen())).toEqual(new Set([`ok , ${es("chOk")}`]));
    vi.resetModules();
    await abrir("siempre", n, { recibo: { lista: ["Otra persona", ...n.lista.slice(1)] } });
    expect(new Set(dicen())).toEqual(new Set([`bad , ${es("chMal")}`, `ok , ${es("chOk")}`, `pending , ${es("chFalta")}`]));
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(dicen()).toContain(`bad , ${decirEn("en")("chMal")}`);
  });

  it("los sorteos se titulan Quién ganó cuando se ve quién ganó, y solo entonces se manda el mensaje que lo promete", async () => {
    const mandado = async (): Promise<string | null> => {
      const abiertas: string[] = [];
      vi.stubGlobal("open", (donde: string) => (abiertas.push(donde), {}));
      $("btn-compartir").click();
      await vi.waitFor(() => expect(abiertas).toHaveLength(1), { timeout: 5_000 });
      return new URL(abiertas[0] ?? "").searchParams.get("text");
    };
    await abrir("siempre", noche());
    expect(document.querySelector("#ev3 h2")?.textContent).toBe(es("tGano"));
    expect(await mandado()).toBe(es("mensaje", { enlace: location.href }));
    // El número todavía no salió: no hay a quién nombrar.
    vi.resetModules();
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    const n = new Noche().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: ["Ana Quispe", "Beto Salas"] }, { sinNumero: true });
    await abrir("siempre", n, { red: { ahora: () => (n.tandas[0]?.sello?.hora ?? 0n) + 5n } });
    expect([$("verdict-title").textContent, document.querySelector("#ev3 h2")?.textContent]).toEqual([es("esperandoT"), es("tTitulo")]);
    expect(await mandado()).toBe(es("mensajeSinNadie", { enlace: location.href }));
    // Como en la primera de este archivo: lo que quedó bajando se espera con el tiempo de la prueba.
    await todoQuieto();
  });

  it("lo que se avisa entra en una región que ya estaba: el lector de pantalla no anuncia una que nace escrita", async () => {
    await abrir("siempre", noche());
    // Escondida mientras está vacía no existe para el lector, y aparece ya con el texto.
    const reglas = readFileSync(resolve("src/comprobar-v3/estilos.css"), "utf8").split("}").filter((r) => r.includes(".ev3-hallada"));
    expect(reglas.length).toBeGreaterThan(0);
    expect(reglas.filter((r) => /display:\s*none/.test(r))).toEqual([]);
    vi.stubGlobal("open", () => null);
    const nacio: (string | null)[] = [];
    const mira = new MutationObserver((cambios) => cambios.forEach((c) => c.addedNodes.forEach((x) => (x as Element).id === "ev3-aviso" && nacio.push(x.textContent))));
    mira.observe($("btn-compartir").parentElement as HTMLElement, { childList: true });
    $("btn-compartir").click();
    await vi.waitFor(() => expect(document.getElementById("ev3-aviso")?.textContent).toBe(es("noSeMando")), { timeout: 5_000 });
    mira.disconnect();
    expect(nacio).toEqual([""]);
  });

  it("si su código no baja, la página termina y lo dice, sin nada latiendo", async () => {
    vi.doMock("./verify-v3", () => {
      throw new Error("no bajó");
    });
    try {
      await montar("nueva", enlaceDe(noche().recibo()));
      await vi.waitFor(() => expect($("verdict-title").textContent).toBe(T.es.vCannotFinish), { timeout: 20_000 });
    } finally {
      vi.doUnmock("./verify-v3");
    }
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    expect([clase(), $("verdict-kicker").textContent, $("verdict-detail").textContent]).toEqual(["verdict partial", T.es.vEventoRotulo, T.es.vEventoSinBajar]);
    expect(["s-p1", "s-p2", "s-p3"].map((id) => $(id).dataset.estado)).toEqual(["pending", "pending", "pending"]);
    expect($("s-p1").textContent).not.toContain(TEXTOS_SITIO.es.sP1Nadie);
  });

  it("no se adelanta al verde mientras mira si la lista se usó en otro evento", async () => {
    const n = noche();
    const { fuentes } = fuentesDe(n);
    let soltar = (_: null): void => undefined;
    h.fuentes = { ...fuentes, avisos: (red: string, que: never, tramo: { hasta?: number }) => (tramo.hasta === undefined ? fuentes.avisos(red, que, tramo) : new Promise((r) => (soltar = r))) };
    await montar("siempre", enlaceDe(n.recibo()));
    await vi.waitFor(() => expect($("verdict-title").textContent).toBe(es("mirandoT")), { timeout: 20_000 });
    expect([clase(), document.body.dataset.evento, document.querySelectorAll(".ev3-quien").length]).toEqual(["verdict working", "mirando", 4]);
    // No se pudo mirar: amarillo, con el motivo.
    soltar(null);
    await terminado();
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinBuscarT")]);
    expect($("ev3-mas").textContent).toContain(es("otrosMal"));
  });

  it.each(["siempre", "nueva"] as const)("con la lista de ejemplo no hace esperar por una búsqueda que no hace, con la cara %s", async (cara) => {
    const n = await conLaMismaGente();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    const { fuentes } = fuentesDe(n, { deEjemplo: () => new Set(sello?.name === "sealed" ? [sello.commitment ?? ""] : []) });
    let soltar = (_: null): void => undefined;
    h.fuentes = { ...fuentes, avisos: (red: string, que: never, tramo: { hasta?: number }) => (tramo.hasta === undefined ? fuentes.avisos(red, que, tramo) : new Promise((r) => (soltar = r))) };
    await montar(cara, enlaceDe(n.recibo()));
    await vi.waitFor(() => expect(document.querySelectorAll(".ev3-quien")).toHaveLength(2), { timeout: 20_000 });
    expect([clase(), $("verdict-title").textContent, document.body.dataset.evento]).toEqual(["verdict ok", es("okT"), "listo"]);
    // La escena festeja con el veredicto, y no recién cuando termina esa búsqueda.
    if (cara === "nueva") await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("ok"));
    // Que falte mirar si el número ya se había abierto no cambia el veredicto.
    soltar(null);
    await new Promise((listo) => setTimeout(listo, 0));
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict ok", es("okT")]);
  });

  it("si la lista se usó en demasiados eventos no hay verde, y no dice que probar de nuevo lo arregla", async () => {
    const n = noche();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    const deUnAparato = { ...sello, id: "77".repeat(32), by: "C".padEnd(56, "A"), opened_at: n.inicio - 900n, hora: n.inicio + 900n, bloque: 7_000_000 } as AvisoV3;
    const { fuentes } = fuentesDe(n);
    await abrir("siempre", n, { red: { avisos: async (red, que, tramo) => ({ ...vistos([...((await fuentes.avisos(red, que, tramo))?.avisos ?? []), ...(tramo.hasta === undefined ? [deUnAparato] : [])]), demasiados: true }) } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinBuscarT")]);
    for (const donde of ["verdict-detail", "ev3-otros"]) expect($(donde).textContent).toContain(es("otrosMuchos"));
    expect(document.body.textContent).not.toContain(es("sinBuscarD"));
    expect($("ev3-otros").textContent).not.toContain(es("otrosMal"));
  });

  it("cuando termina de mirar los otros eventos no cierra lo que se abrió ni saca de donde se escribe", async () => {
    const n = noche();
    const { fuentes } = fuentesDe(n);
    const vieja = { ...n.avisos.find((a) => a.name === "opened"), opened_at: n.inicio - 900_000n, bloque: 4_000_000 } as AvisoV3;
    let soltar = (_: { avisos: AvisoV3[]; recortado: boolean }): void => undefined;
    h.fuentes = { ...fuentes, avisos: (red: string, que: never, tramo: { hasta?: number }) => (tramo.hasta === undefined ? fuentes.avisos(red, que, tramo) : new Promise((r) => (soltar = r))) };
    await montar("siempre", enlaceDe(n.recibo()));
    await vi.waitFor(() => expect($("verdict-title").textContent).toBe(es("mirandoT")), { timeout: 20_000 });
    const pasos = document.querySelector("#ev3 details") as HTMLDetailsElement;
    const limites = document.querySelector("#ev3-mas details") as HTMLDetailsElement;
    const campo = $("ev3-sala") as HTMLInputElement;
    const nombre = document.querySelector("#v-names i");
    pasos.open = limites.open = true;
    campo.focus();
    soltar({ avisos: [vieja], recortado: false });
    await terminado();
    expect([$("verdict-title").textContent, $("ev3-dice").textContent]).toEqual([es("okT"), es("otraApertura")]);
    expect($("ev3-otros").textContent).toContain(es("otrosNo"));
    expect([document.querySelector("#ev3 details"), document.querySelector("#ev3-mas details"), document.activeElement, document.querySelector("#v-names i")]).toEqual([pasos, limites, campo, nombre]);
    // En otro idioma se escribe todo de nuevo, y lo abierto sigue abierto.
    const { setLang } = await import("./idioma");
    setLang("en");
    expect([...document.querySelectorAll<HTMLDetailsElement>(".ev3 details")].map((d) => d.open)).toEqual([true, false, false, true, false]);
  });

  it("no da por comprobado cómo terminó la noche si nadie confirma el final, ni lo que quedó sin rehacer", async () => {
    const n = noche();
    const marcas = (): string[] => [...document.querySelectorAll("#checks .check")].map((x) => x.className.replace("check ", ""));
    const sin = (hash: string | undefined): Partial<Fuentes> => ({
      avisos: async () => vistos([]),
      estado: async () => null,
      transacciones: async (_red, hashes) => new Map([...n.historial].filter(([x]) => hashes.includes(x) && x !== hash)),
    });
    // El cierre está escrito y nadie lo confirma.
    await abrir("siempre", n, { red: sin(n.cierre?.hash) });
    expect([clase(), marcas()[6]]).toEqual(["verdict partial", "pending"]);
    // El cierre no existe: la lista de cada sorteo se confirmó. Quién se quedó con el último premio no, y su tarjeta tampoco lo muestra.
    vi.resetModules();
    await abrir("siempre", n, { recibo: { cierre: { hash: "ab".repeat(32) } }, red: sin(undefined) });
    expect([clase(), marcas()[0], marcas()[5], marcas()[6]]).toEqual(["verdict partial", "ok", "pending", "pending"]);
    expect([...document.querySelectorAll("#ev3 .ev3-sorteo")].map((x) => x.querySelectorAll(".ev3-quien").length)).toEqual([1, 2, 0]);
    // Un sello que no existe: de ahí en adelante no se miró nada.
    vi.resetModules();
    await abrir("siempre", n, { recibo: { tandas: n.tandas.map((t, i) => (i === 2 ? { ...t, sello: { hash: "ab".repeat(32) } } : t)) }, red: sin(undefined) });
    expect([clase(), ...marcas()]).toEqual(["verdict partial", "pending", "ok", "pending", "pending", "pending", "pending", "pending"]);
    expect($("v-list-h").textContent).toBe(es("listaDelEnlace"));
  });

  it("un evento inventado que nunca llegó a la red no lleva el visto bueno en la lista ni en quién ganó", async () => {
    const n = noche();
    const nadie: Partial<Fuentes> = { transacciones: async () => new Map(), avisos: async () => vistos([]), estado: async () => null };
    await abrir("nueva", n, { red: nadie });
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    const deLosDos = [...document.querySelectorAll("#checks .check")].filter((x) => [T.es.vCheckList, T.es.vCheckWinner].includes(x.querySelector("b")?.textContent ?? ""));
    expect(deLosDos.map((x) => x.className)).toEqual(["check pending", "check pending"]);
    expect([$("s-p1").dataset.estado, $("s-p3").dataset.estado]).toEqual(["pending", "pending"]);
    expect($("s-p3").textContent).toContain(TEXTOS_SITIO.es.sP3Mal);
    expect($("s-p3").textContent).not.toContain(TEXTOS_SITIO.es.sP3);
    expect($("verdict-detail").textContent).not.toMatch(/\d (sorteos|premios|personas)/);
    expect(document.querySelector(".ev3-dia")).toBeNull();
  });

  it("con la cara nueva, si falta el número de un sorteo y los otros ya salieron, no dice que no se sorteó nada", async () => {
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    const espera = (n: Noche) => ({ red: { ahora: () => (n.tandas.at(-1)?.sello?.hora ?? 0n) + 5n } });
    const dicen = (): (string | null | undefined)[] => ["s-p2", "s-p3"].map((id) => $(id).querySelector("b")?.textContent);
    const n = new Noche().empezar(["Ana Quispe", "Beto Salas", "Nora Rojas"], { etiquetas: ["1. Parlante"] }).seguir({ etiquetas: ["2. Taza"] }, { sinNumero: true });
    await abrir("nueva", n, espera(n));
    await vi.waitFor(() => expect($("s-escena").dataset.estado).toBe("partial"));
    expect(document.querySelectorAll("#ev3 .ev3-quien")).toHaveLength(1);
    expect(dicen()).toEqual([TEXTOS_SITIO.es.sP2FaltaUno, TEXTOS_SITIO.es.sP3EsperaUno]);
    // Con ninguno sorteado, lo de siempre.
    vi.resetModules();
    const { Noche: Otra } = await import("./recibo-v3/ayuda-de-pruebas");
    const m = new Otra().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: ["Ana Quispe", "Beto Salas"] }, { sinNumero: true });
    await abrir("nueva", m, espera(m));
    await vi.waitFor(() => expect(dicen()).toEqual([TEXTOS_SITIO.es.sP2Falta, TEXTOS_SITIO.es.sP3Espera]));
  });

  it("dice una vez en qué día se jugó: un enlace reenviado puede ser de hace semanas", async () => {
    const n = noche();
    await abrir("siempre", n);
    const { fechaLarga } = await import("./ui/agrupar");
    expect([...document.querySelectorAll(".ev3-dia")].map((x) => x.textContent)).toEqual([fechaLarga(Number(n.inicio), "es")]);
  });

  it("no dice que la lista no aparece en otro evento si no la buscó", async () => {
    const n = await conLaMismaGente();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    await abrir("siempre", n, { red: { deEjemplo: () => new Set(sello?.name === "sealed" ? [sello.commitment ?? ""] : []) } });
    expect(clase()).toBe("verdict ok");
    expect($("ev3-otros").textContent).toContain(es("otrosEjemplo"));
    expect($("ev3-otros").textContent).not.toContain(es("otrosNo"));
    // Sin ningún sorteo no hay lista: la pregunta ni aparece.
    vi.resetModules();
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    await abrir("siempre", new Noche().empezar([], null).terminar());
    expect([clase(), document.getElementById("ev3-otros")]).toEqual(["verdict ok", null]);
    // El primer sorteo no se pudo leer: no se sabe qué lista buscar.
    vi.resetModules();
    const { Noche: Otra } = await import("./recibo-v3/ayuda-de-pruebas");
    const m = new Otra().empezar([], null).seguir({ etiquetas: ["1. Taza"], llegan: ["Ana Quispe", "Beto Salas"] }).terminar();
    const hash = m.tandas[0]?.sello?.hash ?? "";
    await abrir("siempre", m, { recibo: { tandas: m.tandas.map((t) => ({ ...t, sello: { hash } })) }, red: { transacciones: async (_red, hs) => new Map([...m.historial].filter(([x]) => hs.includes(x) && x !== hash)) } });
    expect(clase()).toBe("verdict partial");
    expect($("ev3-otros").textContent).toContain(es("otrosMal"));
    expect($("ev3-otros").textContent).not.toContain(es("otrosNo"));
  });

  it("si de otro evento con la misma lista no se supo de quién es, no hay verde", async () => {
    const n = noche();
    const sello = n.avisos.find((a) => a.name === "sealed" && a.batch === 1);
    const deUnAparato = { ...sello, id: "77".repeat(32), by: "C".padEnd(56, "A"), opened_at: n.inicio - 900n, hora: n.inicio + 900n, bloque: 7_000_000 } as AvisoV3;
    const { fuentes } = fuentesDe(n);
    await abrir("siempre", n, { red: { avisos: async (red, que, tramo) => vistos([...((await fuentes.avisos(red, que, tramo))?.avisos ?? []), ...(tramo.hasta === undefined ? [deUnAparato] : [])]) } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinBuscarT")]);
    expect($("ev3-otros").textContent).toContain(es("otrosMal"));
    // Lo mismo si aparece recién al mirar lo de antes: se selló en el mismo bloque en que se abrió este.
    vi.resetModules();
    const aLaVez = { ...deUnAparato, hora: n.inicio, bloque: n.apertura?.bloque } as AvisoV3;
    await abrir("siempre", n, { red: { avisos: async (red, que, tramo) => vistos([...((await fuentes.avisos(red, que, tramo))?.avisos ?? []), ...(tramo.hasta === undefined ? [] : [aLaVez])]) } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinBuscarT")]);
    expect($("ev3-otros").textContent).not.toContain(es("otrosNo"));
  });

  it("un enlace que quedó viejo se llama así, y no que algo no cuadra", async () => {
    const n = noche();
    await abrir("siempre", n, { recibo: { tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12), cierre: null } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict bad", es("siguioT")]);
    expect($("verdict-kicker").textContent).toContain(es("cViejo"));
    expect($("verdict-kicker").textContent).not.toContain(T.es.vVerdictBadKicker);
  });

  it("de un evento viejo dice que ya no se puede buscar otro con la misma lista, y no que no lo hay", async () => {
    const n = noche();
    await abrir("siempre", n, { red: { avisos: async () => vistos([], true) } });
    expect(clase()).toBe("verdict ok");
    expect($("verdict-detail").textContent).toContain(es("okTardeComun"));
    expect($("ev3-mas").textContent).toContain(es("otrosTarde"));
    expect($("ev3-mas").textContent).not.toContain(es("otrosNo"));
  });

  it("si el nodo que contestó guarda menos de lo que debería, no hay verde ni se afirma que no hay otro", async () => {
    const n = noche();
    const { fuentes } = fuentesDe(n);
    await abrir("siempre", n, { red: { ahora: () => n.inicio + 86_400n, avisos: async (red, que, tramo) => ({ avisos: (await fuentes.avisos(red, que, tramo))?.avisos ?? [], recortado: true }) } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinBuscarT")]);
    expect($("ev3-mas").textContent).toContain(es("otrosMal"));
    expect($("ev3-mas").textContent).not.toContain(es("otrosNo"));
  });

  it("el orden de todos lleva su título, cada puesto con su nombre, y dice cuántos no entran", async () => {
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    const orden = (cuantos: number): Noche => new Noche().empezar(Array.from({ length: cuantos }, (_, i) => `Persona ${i + 1}`), { etiquetas: ["Orden completo"] }).terminar();
    await abrir("siempre", orden(5));
    const lista = document.querySelector("#ev3 .ev3-orden");
    expect(document.querySelector("#ev3 .ev3-orden-t")?.textContent).toBe(es("orden"));
    expect([lista?.tagName, lista?.children.length, document.querySelectorAll("#ev3 .ev3-dibujo").length]).toEqual(["OL", 5, 0]);
    expect(lista?.children[1]?.textContent).toMatch(/^2 Persona \d$/);
    expect($("ev3").textContent).not.toContain("más en el orden");
    vi.resetModules();
    await abrir("siempre", orden(303));
    expect(document.querySelectorAll("#ev3 .ev3-orden > li")).toHaveLength(300);
    expect($("ev3").textContent).toContain(es("ordenMas", { n: 3 }));
  });

  it("cada enlace que se abre aparte dice de qué sorteo es, y que se abre aparte", async () => {
    await abrir("siempre", noche());
    const dicen = [...document.querySelectorAll('#ev3 a[target="_blank"]')].map((a) => a.textContent);
    expect(dicen).toHaveLength(6);
    expect(new Set(dicen).size).toBe(6);
    expect(dicen[0]).toBe(`${es("verNumero")}, ${es("sorteo", { n: 1 })}, ${es("aparte")}`);
    for (const a of document.querySelectorAll('.ev3 a[target="_blank"]')) expect(a.querySelector(".sr-only")?.textContent).toContain(es("aparte"));
  });

  it("lo que escribió quien armó el enlace entra como texto", async () => {
    const malo = '<img src=x onerror="window.__malo=1">';
    const { Noche } = await import("./recibo-v3/ayuda-de-pruebas");
    await abrir("siempre", new Noche().empezar([malo, `${malo}2`], { etiquetas: [`1. ${malo}`] }).terminar());
    expect(document.querySelector(".ev3-quien")?.textContent).toContain(malo);
    expect(document.querySelector(".ev3-que")?.textContent).toBe(malo);
    expect(document.querySelectorAll('img[src="x"]')).toHaveLength(0);
  });

  it("un enlace que no se puede leer dice por qué, sin preguntarle nada a la red", async () => {
    for (const [trae, dice] of [[{ v: 3, net: "testnet" }, "cortadoT"], [{ v: 4 }, "nuevoT"]] as const) {
      vi.resetModules();
      const { fuentes, pedidos } = fuentesDe(noche());
      h.fuentes = fuentes;
      await montar("siempre", fragmento(trae));
      await terminado();
      expect([clase(), $("verdict-title").textContent]).toEqual(["verdict bad", es(dice)]);
      expect(Object.values(pedidos).every((x) => x === 0)).toBe(true);
    }
  });

  it("si algo falla adentro lo dice, y no queda mirando para siempre", async () => {
    await abrir("siempre", noche(), { red: { oficial: () => { throw new Error("no debería"); } } });
    expect([clase(), $("verdict-title").textContent]).toEqual(["verdict partial", es("sinMirarT")]);
  });

  it.each(["siempre", "nueva"] as const)("lo que se arregla volviendo a abrir lleva un solo botón para eso, a la vista, con la cara %s", async (cara) => {
    const escondeLaNueva = readFileSync(resolve("src/sitio/comprobar.css"), "utf8").includes(".s-sin-sorteo .s-acciones");
    const aLaVista = (): (string | null)[] =>
      [...document.querySelectorAll<HTMLElement>("#ev3-otra-vez button, #s-rehacer")].filter((b) => !(escondeLaNueva && document.body.classList.contains("s-sin-sorteo") && b.closest(".s-acciones"))).map((b) => b.id === "s-rehacer" ? "el de la cara nueva" : b.textContent);
    await montar(cara, fragmento({ v: 4 }));
    await terminado();
    if (cara === "nueva") await vi.waitFor(() => expect(document.body.classList.contains("s-sin-sorteo")).toBe(true));
    expect([$("verdict-title").textContent, aLaVista()]).toEqual([es("nuevoT"), [es("volver")]]);
    const { setLang } = await import("./idioma");
    setLang("en");
    expect(aLaVista()).toEqual([decirEn("en")("volver")]);
    setLang("es");
    // Un enlace cortado no se arregla volviendo a abrir: hay que pedirlo entero.
    vi.resetModules();
    await montar(cara, fragmento({ v: 3, net: "testnet" }));
    await terminado();
    if (cara === "nueva") await vi.waitFor(() => expect(document.body.classList.contains("s-sin-sorteo")).toBe(true));
    expect(aLaVista()).toEqual([]);
    vi.resetModules();
    await abrir(cara, noche(), { red: { oficial: () => { throw new Error("no debería"); } } });
    if (cara === "nueva") await vi.waitFor(() => expect(document.body.classList.contains("s-sin-sorteo")).toBe(false));
    expect(aLaVista()).toEqual([cara === "nueva" ? "el de la cara nueva" : es("volver")]);
  });

  it("Mandar abre WhatsApp con el mensaje escrito y el enlace del evento", async () => {
    await abrir("siempre", noche());
    const abiertas: string[] = [];
    vi.stubGlobal("open", (donde: string) => (abiertas.push(donde), {}));
    $("btn-compartir").click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(new URL(abiertas[0] ?? "").searchParams.get("text")).toBe(es("mensaje", { enlace: location.href }));
  });

  it("Mandar usa el enlace corto. Se pide cuando alguien va a mandarlo, y no por abrir la página", async () => {
    const pedidos: string[] = [];
    let contesta = true;
    vi.stubGlobal("fetch", async (donde: string) => {
      if (new URL(donde, location.href).host !== "c.tinkazo.app") return new Response("{}", { status: 404 });
      pedidos.push(donde);
      return contesta ? new Response(JSON.stringify({ id: "abcd1234", borrar: "permiso" }), { status: 201 }) : new Promise(() => undefined);
    });
    const mandado = async (): Promise<string | null> => {
      const abiertas: string[] = [];
      vi.stubGlobal("open", (donde: string) => (abiertas.push(donde), {}));
      $("btn-compartir").click();
      await vi.waitFor(() => expect(abiertas).toHaveLength(1), { timeout: 5_000 });
      return new URL(abiertas[0] ?? "").searchParams.get("text");
    };
    const n = noche();
    await abrir("siempre", n);
    expect(pedidos).toHaveLength(0);
    // Al acercarse al botón ya se pide, y al tocarlo no se pide otro.
    $("btn-compartir").dispatchEvent(new Event("pointerenter"));
    const texto = await mandado();
    const { cortoGuardado } = await import("./enlace-corto");
    expect(cortoGuardado(location.href)?.corto).toMatch(/\/c\/abcd1234#/);
    expect([texto, pedidos.length]).toEqual([es("mensaje", { enlace: cortoGuardado(location.href)?.corto ?? "" }), 1]);
    // Si el servicio no contesta, se manda el largo.
    vi.resetModules();
    localStorage.removeItem("tinkazo.cortos");
    contesta = false;
    await abrir("siempre", n);
    expect(await mandado()).toBe(es("mensaje", { enlace: location.href }));
  });

  it("busca un evento por el número de la foto, escrito como se lee", async () => {
    await abrir("siempre", noche());
    const campo = $("ev3-sala") as HTMLInputElement;
    const forma = campo.closest("form") as HTMLFormElement;
    const buscar = async (escrito: string, sala: SalaBuscada | null, dice: string): Promise<void> => {
      h.sala = sala;
      campo.value = escrito;
      forma.dispatchEvent(new Event("submit", { cancelable: true }));
      await vi.waitFor(() => expect(document.querySelector(".ev3-hallada")?.textContent).toContain(dice));
    };
    await buscar("hola", null, es("salaFalta"));
    await buscar("#100.044", { que: "no-esta" }, es("salaNoEsta"));
    await buscar("171", { que: "de-antes" }, es("salaDeAntes"));
    await buscar("100044", { que: "sin-mirar" }, es("salaMal"));
    await buscar("100045", { que: "esta", evento: { numero: "77".repeat(32), sala: 100045n, abierto: 1_789_568_265n, sorteos: 2, premios: 3, lineas: 40, cerrado: false } }, "2 sorteos, 3 premios y 40 nombres en la lista.");
    expect(document.querySelector(".ev3-hallada")?.textContent).toContain(es("salaNombres"));
  });
});

describe("lo que no es un evento", () => {
  const SUELTO = { v: 2, names: ["Ana Quispe", "Beto Salas"], round: 32254977, signature: "ab".repeat(48) };

  it("el comprobante de un sorteo no baja nada de esto", async () => {
    await montar("siempre", fragmento(SUELTO));
    await vi.waitFor(() => expect(document.querySelectorAll("#v-names i")).toHaveLength(2), { timeout: 20_000 });
    await vi.waitFor(() => expect(clase()).not.toMatch(/working/), { timeout: 20_000 });
    expect([h.bajo, document.getElementById("ev3"), document.body.classList.contains("es-evento")]).toEqual([0, null, false]);
  });

  it("un enlace roto dice lo de siempre, y tampoco lo baja", async () => {
    await montar("siempre", "#zzzz");
    // En amarillo: le falta una parte, y eso no es una trampa.
    await vi.waitFor(() => expect(clase()).toMatch(/partial/), { timeout: 20_000 });
    expect([$("verdict-title").textContent, h.bajo]).toEqual([T.es.vNoProof, 0]);
  });
});
