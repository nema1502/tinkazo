// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import type { Game } from "../state";

/**
 * La tarjeta del show de un lugar por el camino de verdad (issue #630): Siguiente premio (`siguientePremio` en draw.ts) con
 * tres premios iguales que van de a uno, después de mostrar el primero. El show es el del lugar 2 de 3, y la tarjeta recibe
 * lo que le pasa `abrirTarjeta` desde `playGame`: su regla tiene que ser la de un ganador, la de ese show, y no la de todos
 * los premios del sorteo. Lo demás que importa draw.ts se reemplaza como en cortina-turnos.test.ts.
 */

const h = vi.hoisted(() => ({ pixi: true, juego: vi.fn((..._a: unknown[]) => undefined), mundo: vi.fn((..._a: unknown[]) => undefined) }));
// La tarjeta es la del aparato con placa: sin ella la ruleta juega en el mundo dibujado y dice otra regla (gamecard-varios.test.ts).
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

vi.mock("../protocol/quicknet", async (orig) => ({ ...(await orig<typeof import("../protocol/quicknet")>()), fetchRound: async () => null }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("./freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
// El motor nuevo o el de respaldo, según el caso. El juego nunca termina: la prueba solo lee la tarjeta.
vi.mock("../games/engine", () => ({ usePixi: () => h.pixi }));
vi.mock("../games/pixi", () => ({ playPixi: async (...a: unknown[]) => (h.juego(...a), true) }));
// El show sin WebGL (`games/mundo/`): acá se mira lo de antes, así que no monta nada.
vi.mock("../games/mundo", () => ({ mundoShow: async (...a: unknown[]) => h.mundo(...a) }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => 0, sonidoDelJuego: () => "" }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("../enlace-corto", () => ({
  acortar: async () => "",
  alAcortar: () => undefined,
  cortoGuardado: () => null,
  ponerLogoDeRuta: () => undefined,
  rutaDe: () => "",
}));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva"];
const PREMIOS = "1.er premio: Bici, 2.º premio: Gorra, 3.er premio: Taza, 4.º premio: Libro, 5.º premio: Lápiz";
const BEACON = { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) };

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  document.body.innerHTML =
    '<button id="btn-draw"></button><div id="draw-status"></div><div id="sec-draw"></div><input id="nw" type="number" value="3">';
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete document.body.dataset.mundo;
  document.body.style.overflow = "";
});

/**
 * El sorteo de tres premios iguales ya mostró el primero, que ganó Carla: Siguiente premio juega el lugar 2, que ganó Ana. Lee
 * la tarjeta que abre ese show.
 */
async function tarjetaDelLugar2(juego: Game, pixi: boolean): Promise<{ regla: string; premio: string; extras: string[]; ya: string }> {
  h.pixi = pixi;
  const { app } = await import("../state");
  app.game = juego;
  app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: "Parlante", round: 777, numWinners: 3 } as never;
  app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados: 1 } as never;
  const { siguientePremio } = await import("./draw");
  siguientePremio();
  const tarjeta = document.querySelector<HTMLElement>(".game-card");
  expect(tarjeta).not.toBeNull();
  const texto = (css: string): string => tarjeta?.querySelector(css)?.textContent ?? "";
  return {
    regla: texto(".gc-regla"),
    premio: texto(".gc-premio"),
    extras: [...(tarjeta?.querySelectorAll(".gc-extra") ?? [])].map((e) => e.textContent ?? ""),
    ya: texto(".gc-ya"),
  };
}

/** El celular de quien se sumó tarde, a la par de la sala: la tarjeta dice el número de ese premio, como la de ella. */
describe("la tarjeta del celular, con la pantalla del mundo", () => {
  it.each([[0, 5], [2, 3]] as const)("si la sala ya mostró %i, dice Premio %i de 5", async (antes, numero) => {
    h.pixi = true;
    const { app } = await import("../state");
    app.game = "race";
    app.frozen = { names: [...NOMBRES, "Fito", "Gaby"], listHash: "00".repeat(32), ts: 1, at: "", prize: PREMIOS, round: 777, numWinners: 5 } as never;
    app.drawn = { beacon: BEACON, winners: [2, 0, 4, 1, 3], revelados: antes || 1 } as never;
    document.body.dataset.mundo = "1";
    const { showALaPar } = await import("./draw");
    showALaPar({ personas: 7, premios: 5, orden: false, resultado: new Promise(() => undefined), deAUno: true, premio: PREMIOS, antes });
    // Salen del último al 1, que es el mayor.
    expect(document.querySelector(".game-card .gc-premio")?.textContent).toBe(`${T.es.premioDeTotal(numero, 5)} ${["Lápiz", "Libro", "Taza"][antes]}`);
  });
});

describe("quien no vio ganar a los de antes (#955)", () => {
  const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fito", "Gabi"], PREMIOS = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
  const alTercero = async (juego: Game, sinNombrar: boolean): Promise<typeof import("../state")> => {
    const state = await import("../state"), { showALaPar } = await import("./draw");
    h.pixi = true;
    h.juego.mockClear();
    h.mundo.mockClear();
    document.querySelector(".game-card")?.remove();
    state.app.game = juego;
    state.app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: PREMIOS, round: 777, numWinners: 3 } as never;
    state.app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados: 3 } as never;
    showALaPar({ personas: 7, premios: 3, orden: false, resultado: Promise.resolve({ terminaEn: 0 }), deAUno: true, premio: PREMIOS, antes: 2, ...(sinNombrar ? { sinNombrar } : {}) })
      .jugar({ horario: { inicio: 0 }, avisos: {} }, () => undefined);
    await vi.waitFor(() => expect(h.juego.mock.calls.length + h.mundo.mock.calls.length).toBe(1));
    return state;
  };

  it("la tarjeta no los nombra, y la ruleta juega sin ellos en vez de mostrarlos apagados con su medalla", async () => {
    let { lugarDelShow } = await alTercero("wheel", false);
    // Quien los vio ganar ve la rueda de la sala: todos, con esos dos marcados.
    expect(document.querySelector(".game-card .gc-ya")?.textContent).toBe(T.es.yaGanaron(["Eva", "Ana"], 0));
    expect([h.juego.mock.calls[0]?.[1], lugarDelShow()?.anteriores]).toEqual([NOMBRES, [4, 0]]);
    ({ lugarDelShow } = await alTercero("wheel", true));
    expect(document.querySelector(".game-card .gc-ya")).toBeNull();
    expect(document.querySelector(".game-card")?.textContent).not.toMatch(/Eva|Ana/);
    expect(h.juego.mock.calls[0]?.[1]).toEqual(["Beto", "Carla", "Dani", "Fito", "Gabi"]);
    // El mismo ganador, por su puesto entre quienes quedan, y nada que diga quiénes faltan.
    expect([h.juego.mock.calls[0]?.[2], lugarDelShow()]).toEqual([[1], expect.objectContaining({ lugar: 1, anteriores: [], total: 3 })]);
  });

  it("con menos movimiento va el mundo quieto, y no el juego con sus cámaras", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      await alTercero("race", true);
      expect([h.juego.mock.calls.length, h.mundo.mock.calls[0]?.[0]]).toEqual([0, "race"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("la tarjeta del show de un lugar, por Siguiente premio", () => {
  it.each([
    ["la carrera con el motor nuevo", "race", true, "gcRace"],
    ["el sapo, que tiene regla de varios premios", "sapo", true, "gcSapo"],
    ["la ruleta con el motor nuevo, que con varios premios gira por cada uno", "wheel", true, "gcWheel"],
    ["la carrera con el motor de respaldo", "race", false, "gcRace"],
  ] as const)("%s: la regla de un ganador, Premio 2 de 3 con el premio y quién ya ganó", async (_caso, juego, pixi, clave) => {
    const v = await tarjetaDelLugar2(juego, pixi);
    expect(v.regla).toBe(T.es[clave]);
    expect(v.premio).toBe(`${T.es.premioDeTotal(2, 3)} Parlante`);
    // Sin la nota de que el cartel del final muestra a todos: este show tiene un solo ganador.
    expect(v.extras).toEqual([]);
    expect(v.ya).toBe(T.es.yaGanaron(["Carla"], 0));
  });

  it("con más premios de los que entran en el sapo, el show de cada lugar es la ruleta que anunciaron la espera y la tarjeta", async () => {
    h.pixi = true;
    const { app } = await import("../state");
    const nombres = Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`);
    app.game = "sapo";
    app.frozen = { names: nombres, listHash: "00".repeat(32), ts: 1, at: "", prize: "Parlante", round: 777, numWinners: 13 } as never;
    app.drawn = { beacon: BEACON, winners: Array.from({ length: 13 }, (_, i) => i), revelados: 1 } as never;
    const { siguientePremio } = await import("./draw");
    siguientePremio();
    expect(document.querySelector(".game-card .gc-regla")?.textContent).toBe(T.es.gcWheel);
    expect((app as { drawn: { juego?: string } | null }).drawn?.juego).toBe("wheel");
  });
});
