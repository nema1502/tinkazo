// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../../vite.config";
import { T } from "../../i18n";
import { todoQuieto } from "../../prueba-todo-quieto";
import type { Logo } from "../../logo";
import { LOGO_DE_PRUEBA } from "../../logo-guardado";
import type { Proof } from "../../protocol/proof";
import type { Revision } from "../../protocol/verificacion";
import { contratosOficiales } from "../../stellar/oficiales";
import type { Paquete } from "../pantalla-compartir";
import type { VideoPosible } from "./datos";

/**
 * Ver el video en las dos páginas que abre cualquiera, con su HTML, sus textos del armado y su código de verdad. De mentira es solo la
 * red: la cadena atestigua un sello con su premio. El premio del enlace se puede cambiar a mano, y el video, la foto y el mensaje dicen
 * siempre el del sello.
 */

const h = vi.hoisted(() => {
  // El entorno de la página trae su propio Uint8Array, y la librería de Stellar no reconoce como suyos los bytes que arma Node.
  globalThis.Uint8Array = new TextEncoder().encode("").constructor as Uint8ArrayConstructor;
  return { paquetes: [] as unknown[], videos: [] as unknown[], conShow: false, shows: [] as { logo?: unknown }[] };
});

const GENTE = ["Ana Paz", "Beto Ríos", "Nora Choque"], SELLADO = "Una mochila", DEL_ENLACE = "Un auto 0 km";
const SELLADO_EN = Math.floor(Date.now() / 1000) - 3600, HUELLA = "5".padStart(64, "0"), CUENTA = "GDHRH6TSWXSO7BJNOSOZPODFNJVCAE3QB7EKCFEAZ5AFZBNE6V27W6VU";

vi.mock("../../video-camino", async (de) => ({ ...(await de<object>()), caminoDelVideo: async () => "codificador" }));
// El show se da por visto: acá se mira lo que la página ofrece después.
vi.mock("../reproducir-show", () => ({ reproducir: async () => true, adelantar: () => undefined }));
vi.mock("./panel", () => ({ montarElVideo: (_p: unknown, posibles: unknown[]) => void (h.videos = posibles) }));
vi.mock("../pantalla-compartir", async (de) => {
  const real = await de<typeof import("../pantalla-compartir")>();
  return { ...real, abrirPantallaDeCompartir: (...x: Parameters<typeof real.abrirPantallaDeCompartir>) => (h.paquetes.push(x[0]), real.abrirPantallaDeCompartir(...x)) };
});
// Ver el show, con lo que recibe para mostrarlo.
vi.mock("../ofrecer-repeticion", async (de) => {
  const real = await de<typeof import("../ofrecer-repeticion")>();
  return { ...real, elShowDe: (...x: Parameters<typeof real.elShowDe>) => (h.conShow ? { r: x[0], plan: [{ juego: "race", puestos: [0] }], premio: x[2] } : real.elShowDe(...x)), ponerVerElShow: (...x: Parameters<typeof real.ponerVerElShow>) => (h.shows.push(...x[1]), real.ponerVerElShow(...x)) };
});
vi.mock("../../protocol/firma", () => ({ prepararFirma: () => undefined, verifyRoundAsync: async () => true }));
vi.mock("../../stellar/registro", () => ({ leerRegistros: async () => new Map() }));
vi.mock("../../stellar/seals", async (de) => ({ ...(await de<object>()), escanearContrato: async () => ({ todos: [], truncated: false }) }));
vi.mock("../../protocol/verificacion", async (de) => {
  const real = await de<typeof import("../../protocol/verificacion")>();
  const revisarComprobante = async (p: Proof): Promise<Revision> => ({
    veredicto: "verde", motivos: [], falta: null, ancla: real.anclaDe(p), nombres: [...p.names], huella: HUELLA, ronda: p.round, firma: "ab".repeat(48), firmaOk: true, semilla: "cd".repeat(32), k: 1, ganadores: [0],
    registro: { wasm: null, siguiente: null, resultado: null, sello: { id: String(p.id), count: GENTE.length, numWinners: 1, meta: SELLADO, drawn: true, organizer: CUENTA, listHash: HUELLA, round: p.round, sealedAt: SELLADO_EN } } as unknown as Revision["registro"],
    fuente: "estado", historial: null,
  });
  return { ...real, revisarComprobante };
});

const comprobante = (): Proof & { ganadores: string[] } => ({
  v: 1, names: GENTE, round: 30_000_005, signature: "ab".repeat(48), prize: DEL_ENLACE, sealedAt: 1_000_000_000, net: "testnet",
  contract: contratosOficiales("testnet").find((c) => c.vigente)?.contractId as string, id: "5", ganadores: ["Ana Paz"],
}) as Proof & { ganadores: string[] };

/** Los textos que el armado mete en la página, con el mismo complemento de Vite. */
async function textosDelArmado(pagina: string): Promise<string> {
  const plugin = (config.plugins as unknown[]).flat().find((p) => (p as { name: string }).name === "tinkazo:textos-por-pagina") as { transformIndexHtml: { handler: (...x: unknown[]) => Promise<{ children: string }[]> } };
  const archivo = join(process.cwd(), pagina), avisar = (s: string): never => { throw new Error(s); };
  return (await plugin.transformIndexHtml.handler.call({ warn: avisar }, readFileSync(archivo, "utf8"), { filename: archivo, path: `/${pagina}` }))[0]?.children ?? "";
}

async function abrir(pagina: "verificar.html" | "evento.html", logo?: Logo): Promise<HTMLButtonElement> {
  const doc = new DOMParser().parseFromString(readFileSync(pagina, "utf8"), "text/html"), textos = document.createElement("script");
  for (const s of [...doc.getElementsByTagName("script")]) s.remove();
  textos.type = "application/json";
  textos.id = "textos";
  textos.textContent = await textosDelArmado(pagina);
  document.body.replaceChildren(...doc.body.children, textos);
  const { ganadores: _g, ...suelto } = comprobante();
  const hash = pagina === "evento.html" ? await (await import("../../protocol/evento")).encodeEvento("Fiesta", [{ ...comprobante(), ...(h.conShow ? { show: "1:race.0" } : {}) }] as never, []) : `#r${Buffer.from(JSON.stringify(suelto), "utf8").toString("base64url")}`;
  if (logo) (await import("../../enlace-corto")).dejarLogoEntrante(`/${pagina}${hash.startsWith("#") ? hash : `#${hash}`}`, logo);
  history.replaceState(null, "", `/${pagina}${hash.startsWith("#") ? hash : `#${hash}`}`);
  // El video dice quién ganó: en un evento sale cuando ya se vieron todos los shows.
  localStorage.setItem("tinkazo.shows-vistos", JSON.stringify([`30000005:${HUELLA}:1`]));
  await (pagina === "evento.html" ? import("../../evento") : import("../../verify"));
  return vi.waitFor(() => {
    const b = document.querySelector<HTMLButtonElement>("[data-ver-video]");
    if (!b) throw new Error("todavía no está Ver el video");
    return b;
  }, { timeout: 20_000 });
}

beforeEach(() => {
  vi.resetModules();
  Object.assign(h, { paquetes: [], videos: [], conShow: false, shows: [] });
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); };
});
afterEach(async () => {
  // La página que se deja termina de decir lo suyo antes de que la otra ocupe su lugar.
  await todoQuieto();
  document.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

it("con todos los sorteos del evento ya vistos, el veredicto vuelve a tener Ver el show, que los pasa seguidos, y el video va después de la lista", async () => {
  const video = await abrir("evento.html");
  const arriba = document.querySelectorAll("#ev-veredicto [data-repeticion]");
  expect([...arriba].map((b) => b.textContent)).toEqual(["Ver el show"]);
  expect(document.querySelectorAll("[data-repeticion]")).toHaveLength(1);
  expect(video.closest("#v-demas")).not.toBeNull();
});

describe.each(["verificar.html", "evento.html"] as const)("Ver el video en %s", (pagina) => {
  it("con el premio del enlace cambiado a mano, el video y lo que se manda dicen el del sello, y la pantalla sale con sus textos", async () => {
    (await abrir(pagina)).click();
    const [paquete] = await vi.waitFor(() => (expect(h.videos).not.toEqual([]), h.paquetes as Paquete[]), { timeout: 20_000 });
    const videos = h.videos as VideoPosible[];
    expect(videos.flatMap((v) => v.quienes.map((q) => `${q.nombre}: ${q.premio}`))).toEqual([`Ana Paz: ${SELLADO}`]);
    const listo = await paquete?.preparar();
    expect(`${listo?.mensaje} ${listo?.alt}`.toLowerCase()).not.toContain(DEL_ENLACE.toLowerCase());
    // La foto cuenta lo mismo: su descripción lo dice.
    if (pagina === "verificar.html") expect(listo?.alt?.toLowerCase()).toContain(SELLADO.toLowerCase());
    else expect((await (await import("../../protocol/evento")).decodeEvento(new URL(listo?.enlace ?? "").hash)).sorteos[0]).toMatchObject({ prize: SELLADO, sealedAt: SELLADO_EN });
    // Ningún texto de la pantalla es el nombre de su clave.
    const dlg = document.querySelector("dialog.cmp-dlg") as HTMLElement, dichos: string[] = [];
    for (const e of [dlg, ...dlg.querySelectorAll("*")]) dichos.push(e.getAttribute("aria-label") ?? "", e.children.length ? "" : (e.textContent ?? "").trim());
    expect(dichos).toContain(T.es["cmpMandarEnlace"]);
    expect(dichos.filter((x) => /^[a-z]+[A-Z]\w*$/.test(x))).toEqual([]);
  });

  it.each([LOGO_DE_PRUEBA, undefined])("la marca que trae el enlace va en el show que se repite y en el video, y sin ella no se agrega nada", async (logo) => {
    h.conShow = true;
    (await abrir(pagina, logo)).click();
    await vi.waitFor(() => expect(h.videos).not.toEqual([]), { timeout: 20_000 });
    await vi.waitFor(() => expect(h.shows.length).toBeGreaterThan(0), { timeout: 20_000 });
    for (const s of h.shows) expect(s.logo).toEqual(logo);
    for (const v of h.videos as VideoPosible[]) expect(v.sorteo.logo).toEqual(logo);
  });
});
