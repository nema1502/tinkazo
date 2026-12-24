// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El celular de quien mira con la espera animada (`espectador.ts`, #626). Sin pedir una versión, la frase y los tres
 * puntos de siempre. Con `?espera=` en su dirección, la misma frase con la animación debajo y, cuando llega el número,
 * en lugar de los puntos.
 */

const h = vi.hoisted(() => ({
  firma: "01".repeat(48),
  verificar: true,
  fetchRound: vi.fn((..._a: unknown[]): any => undefined),
  verifyRoundAsync: vi.fn((..._a: unknown[]): any => undefined),
  verDeNuevo: vi.fn((..._a: unknown[]): any => undefined),
  showDelEspectador: vi.fn((..._a: unknown[]): any => undefined),
  jugar: vi.fn((..._a: unknown[]): any => undefined),
  cancelar: vi.fn((..._a: unknown[]): any => undefined),
  desfaseDelReloj: vi.fn(async () => 0),
  // El panel del QR y la vista del participante (guido/final): QR y sala con falsos controlables.
  pintarQr: vi.fn((..._a: unknown[]): any => Promise.resolve(true)),
  acortar: vi.fn((..._a: unknown[]): any => Promise.resolve(null)),
  enlaceParaElQr: vi.fn((..._a: unknown[]): any => Promise.resolve({ ahora: "", despues: Promise.resolve(null) })),
  anotarseEnSala: vi.fn((..._a: unknown[]): any => Promise.resolve({ ok: true, n: 1 })),
  seguirVivo: vi.fn((..._a: unknown[]): any => ({ parar: () => undefined })),
}));

const aviso = vi.hoisted(() => ({ viene: vi.fn() }));
vi.mock("./show/enganche", async (de) => ({ ...(await de<object>()), vieneUnShow: aviso.viene }));
vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => "no", soltarPantallaCompleta: () => undefined }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: (...a: unknown[]) => h.verifyRoundAsync(...a) }));
vi.mock("./draw", () => ({
  verDeNuevo: (...a: unknown[]) => h.verDeNuevo(...a),
  showDelEspectador: (...a: unknown[]) => h.showDelEspectador(...a),
}));
// Nadie sale a la red a preguntar la hora en una prueba.
vi.mock("./espectador-reloj", () => ({ desfaseDelReloj: () => h.desfaseDelReloj() }));
// El QR y el enlace corto del panel del espectador; la sala, para la vista del participante.
vi.mock("./qr", () => ({ pintarQr: (...a: unknown[]) => h.pintarQr(...a) }));
vi.mock("../enlace-corto", () => ({
  acortar: (...a: unknown[]) => h.acortar(...a),
  enlaceParaElQr: (...a: unknown[]) => h.enlaceParaElQr(...a),
  // Lo que pide el diálogo de compartir al armar el enlace y el logo: en la prueba, sin red ni registro.
  ponerLogoDeRuta: () => undefined,
  rutaDe: (enlace: string) => enlace,
  releerCorto: (...a: unknown[]) => Promise.resolve(null),
}));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "http://sala.test" }));
// El diálogo de compartir (`compartir.ts`) pinta la foto: en la prueba, un PNG que no toca el canvas.
vi.mock("./foto", () => ({ fotoPng: async () => new Blob(["png"], { type: "image/png" }), fotoDelJuegoPng: async () => null }));
vi.mock("../sala/participante", async (orig) => ({
  ...(await orig<typeof import("../sala/participante")>()),
  anotarseEnSala: (...a: unknown[]) => h.anotarseEnSala(...a),
  seguirVivo: (...a: unknown[]) => h.seguirVivo(...a),
}));

import { roundTime } from "../protocol/quicknet";
import { app } from "../state";
import { setSoloMirar } from "../solo-mirar";
import { T } from "../i18n";
import { abrirEspectador, type DatosEspectador } from "./espectador";
import { ponerElCompas } from "./espera-viva/compas";
import { cargarEsperaViva } from "./espera-viva/index";
import { lugarDe, momentoDe, rutaDe } from "./espera-viva/micro/ruta";

const R = 1_000_000;
const LOS_TRES_PUNTOS = `<span class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></span>`;
const datos = (): DatosEspectador => ({
  r: R,
  g: "race",
  p: "normal",
  w: 1,
  z: "Una polera",
  n: ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"],
  net: "testnet",
  k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A",
  i: "42",
});

/** Abre la vista 30 s antes de la ronda, con el número que no llega nunca: se queda en Ya casi. */
async function abrir(search: string): Promise<void> {
  history.replaceState(null, "", `/${search}`);
  h.fetchRound.mockReturnValue(new Promise(() => undefined));
  abrirEspectador(datos(), "es", { desfase: async () => 0, irA: vi.fn(), azar: () => 0, leer: (() => new Promise(() => undefined)) as never });
  await cargarEsperaViva();
}

const capa = (): HTMLElement => document.querySelector(".espectador") as HTMLElement;
const reloj = (): HTMLElement => capa().querySelector(".espera-reloj") as HTMLElement;
const sigue = (): HTMLElement => capa().querySelector(".espera-sigue") as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(roundTime(R) * 1000 - 30_000);
  h.fetchRound.mockReset();
  h.verifyRoundAsync.mockResolvedValue(true);
  sessionStorage.clear();
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  setSoloMirar(false);
  app.frozen = null;
  app.drawn = null;
  app.game = "race";
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  sessionStorage.clear();
  history.replaceState(null, "", "/");
});

describe("la espera del celular de quien mira", () => {
  it("sin pedir una versión, la frase sola y después Ya casi con los tres puntos de siempre", async () => {
    await abrir("?lang=es");
    expect(reloj().innerHTML).toBe(T.es.espMomento);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(sigue().innerHTML).toBe(`<p class="cortina-t" role="status">${T.es.cortinaNumero}</p>${LOS_TRES_PUNTOS}`);
    expect(document.querySelector(".espera-viva")).toBeNull();
  });

  it("con ?espera=llama, la llama debajo de la frase y en lugar de los puntos", async () => {
    await abrir("?lang=es&espera=llama");
    expect(reloj().textContent).toBe(T.es.espMomento);
    const enElReloj = reloj().querySelector<HTMLElement>(".espera-viva");
    expect(enElReloj?.dataset.version).toBe("llama");
    expect(enElReloj?.getAttribute("aria-hidden")).toBe("true");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(sigue().querySelector(".cortina-t")?.textContent).toBe(T.es.cortinaNumero);
    const enLaLinea = sigue().querySelector<HTMLElement>(".espera-viva");
    expect(enLaLinea?.dataset.fase).toBe("casi");
    expect(enLaLinea?.querySelector(".ea-llama")).not.toBeNull();
    expect(sigue().querySelector(".cortina-puntos")).toBeNull();
  });

  it("avisa entre quiénes es apenas se abre, para que la espera y el juego salgan con sus muñecos", async () => {
    aviso.viene.mockClear();
    await abrir("?lang=es");
    expect(aviso.viene.mock.calls).toEqual([[datos().n]]);
  });

  it("con el micro en el enlace hace el mismo viaje que la sala, con la lista que ya trae", async () => {
    history.replaceState(null, "", "/?lang=es");
    h.fetchRound.mockReturnValue(new Promise(() => undefined));
    ponerElCompas(() => ({ desde: 0, pulsoMs: 545, pulsosPorFrase: 8 }));
    abrirEspectador({ ...datos(), a: "micro" }, "es", { desfase: async () => 0, irA: vi.fn(), azar: () => 0, leer: (() => new Promise(() => undefined)) as never });
    await cargarEsperaViva();
    await vi.advanceTimersByTimeAsync(500);
    expect(reloj().innerHTML).toBe(T.es.espMomento);
    expect(document.querySelector(".mi")?.nextElementSibling).toBe(capa());
    // Y con la música que suena en este celular.
    expect(document.querySelector<HTMLElement>(".mi")?.style.getPropertyValue("--pulso")).toBe("545ms");
    ponerElCompas(null);
    // La misma ronda y los mismos segundos, el mismo lugar.
    const lugar = [...document.querySelectorAll<HTMLElement>(".mi-lugar")].at(-1)?.dataset.lugar;
    const faltan = Number(reloj().dataset.faltan);
    expect([faltan - 1, faltan].map((s) => lugarDe(rutaDe(R), momentoDe(s).tramo))).toContain(lugar);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(sigue().querySelector(".cortina-t")?.textContent).toBe(T.es.cortinaNumero);
    expect(document.querySelector(".mi")).not.toBeNull();
  });
});
