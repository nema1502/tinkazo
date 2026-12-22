// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../vite.config";
import { fuentesDe, noche, nocheAbierta } from "./comprobar-v3/ayuda-de-pruebas";
import type { Fuentes } from "./comprobar-v3/juntar";
import type { SalaBuscada } from "./comprobar-v3/fuentes";
import { T } from "./i18n";
import { decirEn } from "./i18n-v3/verificar";
import type { Noche } from "./recibo-v3/ayuda-de-pruebas";
import { escribirRecibo, type Recibo } from "./recibo-v3/recibo";
import { paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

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
afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe.each(["siempre", "nueva"] as const)("el evento con la cara %s", (cara) => {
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
    expect([...document.querySelectorAll("#checks .check")].map((x) => x.className)).toEqual(Array.from({ length: 7 }, () => "check ok"));
    // Mandar es un botón que se ve, y está una sola vez.
    expect($("btn-compartir").style.display).toBe("");
    expect($("btn-compartir").closest("[hidden]")).toBeNull();
    // Todo lo que no se prueba va al lado.
    expect($("ev3-mas").textContent).toContain(es("l-personas-de-verdad"));
    expect($("ev3-mas").textContent).toContain(es("otrosNo"));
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

  it("Mandar abre WhatsApp con el mensaje escrito y el enlace del evento", async () => {
    await abrir("siempre", noche());
    const abiertas: string[] = [];
    vi.stubGlobal("open", (donde: string) => (abiertas.push(donde), {}));
    $("btn-compartir").click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(new URL(abiertas[0] ?? "").searchParams.get("text")).toBe(es("mensaje", { enlace: location.href }));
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
    await vi.waitFor(() => expect(clase()).toMatch(/bad/), { timeout: 20_000 });
    expect([$("verdict-title").textContent, h.bajo]).toEqual([T.es.vNoProof, 0]);
  });
});
