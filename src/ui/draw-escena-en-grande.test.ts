// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../state";

/**
 * Quien ganó se queda en su escena hasta que alguien la cierra. El juego pide la pantalla completa con el toque en la tecla de la
 * mesa (después de recargar, o de cerrar la escena, el premio que sigue sale de ahí). Si la soltaba al terminar, la escena lo leía como
 * un Escape: la sala veía el nombre dos segundos y volvía de golpe a la mesa (revisión del 23 de diciembre de 2026).
 */
const h = vi.hoisted(() => ({ poner: (_: Game): void => undefined, juegos: 0, sigue: false, solto: null as boolean | null, soltadas: 0, queda: true, terminar: (): void => undefined }));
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
  juegoParaVerDeNuevo: (g: Game) => h.poner(g),
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => void (h.soltadas += 1) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
// El juego termina cuando la prueba lo dice.
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({ playPixi: async (_j: Game, _n: string[], _g: number[], _b: unknown, fin: () => void) => {
    h.juegos += 1;
    // Lo mismo que hace el estadio al cerrarse (`releaseScreen`): suelta la pantalla completa, salvo que el show siga en grande, y avisa.
    h.terminar = () => {
      h.solto = !h.sigue;
      fin();
    };
    return true;
  } }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: (si: boolean) => void (h.sigue = si) }));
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

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fito", "Gabi", "Hugo"];
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const BEACON = { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) };
const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");
Element.prototype.scrollIntoView = () => undefined;
HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** La mesa con un premio ya visto y dos por salir. `escena`: la pantalla nueva del show ya bajó. */
async function mesa(escena: boolean): Promise<{ state: typeof import("../state"); draw: typeof import("./draw"); resultado: ReturnType<typeof vi.fn> }> {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  const state = await import("../state"), { app } = state;
  app.game = "race";
  h.poner = (g) => void (app.game = g);
  app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: TRES, round: 777, numWinners: 3 } as never;
  app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados: 1 } as never;
  const resultado = vi.fn(() => h.queda);
  const nada = (): void => undefined;
  if (escena) (await import("./show/enganche")).ponerPantallaDelShow({ gente: () => () => true, tarjeta: nada, empieza: nada, termina: nada, resultado, noEstaba: nada, amigo: () => true });
  return { state, draw: await import("./draw"), resultado };
}
const juega = (n: number): Promise<void> => vi.waitFor(() => expect(h.juegos).toBe(n));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  Object.assign(h, { juegos: 0, sigue: false, solto: null, soltadas: 0, queda: true });
  history.replaceState(null, "", "/?lang=es");
  document.body.dataset.mundo = "1";
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete document.body.dataset.mundo;
  document.body.style.overflow = "";
});

describe("con la escena nueva, la pantalla completa la suelta quien la cierra", () => {
  it("El que sigue tocado desde la mesa: el juego no la suelta, quien ganó queda en su escena, y la marca no se queda pegada", async () => {
    const { draw, resultado } = await mesa(true);
    draw.siguientePremio();
    await juega(1);
    h.terminar();
    expect(h.solto).toBe(false);
    expect(resultado).toHaveBeenCalledTimes(1);
    expect(h.sigue).toBe(false);
    expect(h.soltadas).toBe(0);
    // Y el otro, igual.
    draw.siguientePremio();
    await juega(2);
    h.terminar();
    expect(h.solto).toBe(false);
    expect(resultado).toHaveBeenCalledTimes(2);
  });

  it("Verlo de nuevo también termina en su escena, y si la escena no lo puede mostrar no deja la página en grande", async () => {
    const { draw, resultado } = await mesa(true), { avisarMomento, ultimoAvisoDelShow } = await import("./show/momentos");
    resultado.mockImplementationOnce(() => (avisarMomento("gano", { nombres: ["Eva"] }), true));
    draw.verDeNuevoElLugar(2);
    await juega(1);
    h.terminar();
    expect([h.solto, h.sigue, h.soltadas]).toEqual([false, false, 0]);
    expect(resultado).toHaveBeenCalledTimes(1);
    // Es uno que ya se había visto: no se festeja como si acabara de salir.
    expect(ultimoAvisoDelShow()).toEqual({ momento: "gano", nombres: ["Eva"], deNuevo: true });
    h.queda = false;
    draw.verDeNuevoElLugar(2);
    await juega(2);
    h.terminar();
    expect([h.solto, h.sigue, h.soltadas]).toEqual([false, false, 1]);
  });

  it("si en el medio se pasó a otro sorteo, se suelta", async () => {
    const { state, draw, resultado } = await mesa(true);
    draw.siguientePremio();
    await juega(1);
    state.app.drawn = null;
    h.terminar();
    expect(resultado).not.toHaveBeenCalled();
    expect([h.sigue, h.soltadas]).toEqual([false, 1]);
  });

  it("el primer sorteo la pide con el mismo camino: también si se tocó Sortear ahora sin estar en grande", () => {
    const fuente = readFileSync("src/ui/draw.ts", "utf8");
    expect(fuente).toContain("terminarEnGrande(!amigo && (enGrande() || pantallaDelShow() !== null));");
    expect(fuente).toContain("seguirEnPantallaCompleta(granFinal !== null && (granFinal.pantalla || pantallaDelShow() !== null));");
  });
});

it("con la pantalla de siempre no cambia nada: tocado desde la página, el juego la suelta al terminar", async () => {
  const { draw } = await mesa(false);
  draw.siguientePremio();
  await juega(1);
  h.terminar();
  expect(h.solto).toBe(true);
});
