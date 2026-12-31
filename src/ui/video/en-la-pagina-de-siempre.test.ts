// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SorteoDelVideo } from "../../video/tipos";
import type { Pedido } from "./fabrica";

/**
 * Sin la escena nueva, Siguiente premio y Ver de nuevo arrancan un juego sin pasar por Sortear: el video que se estaba armando se deja
 * igual y la burbuja se va, porque en el momento del sorteo no queda nada encima.
 */

vi.mock("../../protocol/quicknet", async (de) => ({ ...(await de<object>()), fetchRound: async () => null }));
vi.mock("../../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("../anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("../proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("../pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("../wallet-ui", () => ({ currentSession: () => null }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("../leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("../participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("../premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("../logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
// El juego nunca termina: acá importa solo que arrancó.
vi.mock("../../games/engine", () => ({ usePixi: () => true }));
vi.mock("../../games/pixi", () => ({ playPixi: async () => true }));
vi.mock("../../games/lore", () => ({ loreFor: () => null }));
vi.mock("../../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../../sound", () => ({ beep: () => undefined, note: () => 0, sonidoDelJuego: () => "" }));
vi.mock("../siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("../../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));
// Un motor que no termina nunca, salvo que lo dejen.
vi.mock("../../video", () => ({ armarVideo: (_s: unknown, o: { senal: AbortSignal }) => new Promise((_ok, mal) => o.senal.addEventListener("abort", () => mal(o.senal.reason))) }));

const PEDIDO: Pedido = { clave: "a", forma: "vertical", conJuego: true, sorteo: {} as SorteoDelVideo };

/** El show que no llega cuenta 3, 2, 1 antes de decir quién ganó (#955). Acá no se mira esa espera: se la da por hecha. */
document.addEventListener("tinkazo:contar", (e) => {
  e.preventDefault();
  (e as CustomEvent<() => void>).detail();
});

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  history.replaceState(null, "", "/");
  document.body.innerHTML = '<button id="btn-draw"></button><div id="draw-status"></div><div id="sec-draw"></div><button id="btn-replay"></button><input id="nw" type="number" value="3">';
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("el momento del sorteo, en la página de siempre", () => {
  it.each(["siguientePremio", "verDeNuevo"] as const)("%s deja el video que se armaba y saca la burbuja antes de que arranque el juego", async (cual) => {
    const { app } = await import("../../state");
    app.game = "race";
    app.frozen = { names: ["Ana", "Beto", "Carla", "Dani", "Eva"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Parlante", round: 777, numWinners: 3 } as never;
    app.drawn = { beacon: { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) }, winners: [2, 0, 4], revelados: 1 } as never;
    const [draw, { fabrica }, { ponerBurbuja }] = await Promise.all([import("../draw"), import("./fabrica"), import("./burbuja")]), f = fabrica();
    f.pedir(PEDIDO);
    ponerBurbuja(f, null, () => undefined);
    expect([f.estado().como, document.querySelectorAll(".vd-burbuja").length]).toEqual(["armando", 1]);
    draw[cual]();
    expect(document.querySelector(".game-card")).not.toBeNull();
    expect(f.estado().como).toBe("nada");
    expect(document.querySelector(".vd-burbuja, .vd-aviso")).toBeNull();
  });

  it.each([["siguientePremio", []], ["verDeNuevo", ["race"]]] as const)("con el movimiento reducido, %s anota para el video solo el juego que se ve", async (cual, anota) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const { app } = await import("../../state");
    app.game = "race";
    app.frozen = { names: ["Ana", "Beto", "Carla", "Dani", "Eva"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Parlante", round: 777, numWinners: 3 } as never;
    app.drawn = { beacon: { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) }, winners: [2, 0, 4], revelados: 1 } as never;
    const [draw, { loJugado }] = await Promise.all([import("../draw"), import("./lo-jugado")]);
    draw[cual]();
    expect(Object.values(loJugado(777, 5))).toEqual(anota);
    vi.unstubAllGlobals();
  });

  it("si al último premio llega una sola persona, que gana sin juego, también: quien ganó sale sin nada encima", async () => {
    // El resultado sale en el acto: hace falta la página de verdad, sin sus guiones.
    const pagina = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
    for (const s of pagina.querySelectorAll("script")) s.remove();
    document.body.replaceChildren(...pagina.body.children);
    const { app } = await import("../../state");
    app.game = "race";
    app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Parlante", round: 777, numWinners: 3 } as never;
    app.drawn = { beacon: { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) }, winners: [2, 0, 1], revelados: 2 } as never;
    const [draw, { fabrica }, { ponerBurbuja }] = await Promise.all([import("../draw"), import("./fabrica"), import("./burbuja")]), f = fabrica();
    f.pedir(PEDIDO);
    ponerBurbuja(f, null, () => undefined);
    draw.siguientePremio();
    expect(app.drawn).toMatchObject({ revelados: 3 });
    expect(document.querySelector(".game-card")).toBeNull();
    expect(f.estado().como).toBe("nada");
    expect(document.querySelector(".vd-burbuja, .vd-aviso")).toBeNull();
  });
});
