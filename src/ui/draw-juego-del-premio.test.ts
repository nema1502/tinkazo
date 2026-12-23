// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Game } from "../state";

/**
 * Siguiente premio con otro juego (#773), por el camino de verdad (`siguientePremio` en draw.ts): el show sale con el juego de ese
 * premio, y a los celulares que miran les llega en el mismo aviso que la hora. Lo sellado y quien gana no se tocan. Lo demás que
 * importa draw.ts se reemplaza como en draw-tarjeta-de-un-lugar.test.ts.
 */
const h = vi.hoisted(() => ({ poner: (_: Game): void => undefined, jugados: [] as string[], preparan: [] as unknown[][] }));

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
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
// El motor nuevo o el de respaldo, según el caso. El juego nunca termina: la prueba solo lee la tarjeta.
vi.mock("../games/engine", () => ({ usePixi: () => true, precargarConLista: (...que: unknown[]) => void h.preparan.push(que) }));
vi.mock("../games/pixi", () => ({ playPixi: async (g: Game) => (h.jugados.push(g), true) }));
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
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const BEACON = { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) };

/** Tres premios distintos: la sala ya vio la Taza, que salió con la carrera. Devuelve lo que se les avisa a los celulares. */
async function alMedioDeLaNoche(): Promise<{ avisos: { show: number; juego: string }[]; state: typeof import("../state"); juegos: typeof import("./juego-por-premio"); draw: typeof import("./draw") }> {
  const state = await import("../state"), { app } = state;
  app.game = "race";
  h.poner = (g) => void (app.game = g);
  app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: TRES, round: 777, numWinners: 3 } as never;
  const juegos = await import("./juego-por-premio");
  juegos.empezarLosPremios(TRES, 3, NOMBRES.length);
  app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados: 1 } as never;
  const avisos: { show: number; juego: string }[] = [];
  (await import("../juntos/puente")).escucharAlSorteo({ empieza: (_sello, show) => void avisos.push({ show, juego: app.game }), mostro: () => undefined });
  return { avisos, state, juegos, draw: await import("./draw") };
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  sessionStorage.clear();
  h.jugados.length = 0;
  h.preparan.length = 0;
  history.replaceState(null, "", "/");
  document.body.innerHTML = '<button id="btn-draw"></button><div id="draw-status"></div><div id="sec-draw"></div><input id="nw" type="number" value="3">';
  document.body.dataset.mundo = "1";
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete document.body.dataset.mundo;
  document.body.style.overflow = "";
});

it("el juego elegido sale en el show que sigue, y a los celulares les llega en el mismo aviso que la hora", async () => {
  const { avisos, state, juegos, draw } = await alMedioDeLaNoche();
  juegos.elegirDesdeEste("Termo", "sapo");
  // Elegir no cambia nada hasta el toque: lo que se ve sigue siendo de quien ganó.
  expect(state.app.game).toBe("race");
  const sellado = JSON.stringify([state.app.frozen, state.app.drawn?.winners]);
  draw.siguientePremio();
  expect(avisos).toEqual([{ show: 2, juego: "sapo" }]);
  expect(document.querySelector<HTMLElement>(".game-card")?.dataset.juego).toBe("sapo");
  expect(JSON.stringify([state.app.frozen, state.app.drawn?.winners])).toBe(sellado);
  await vi.waitFor(() => expect(h.jugados).toEqual(["sapo"]));
});

it("con un premio a la vista, la gente del que sigue se va preparando: con su juego y sin quien ya ganó", async () => {
  const { state, juegos, draw } = await alMedioDeLaNoche(), { app } = state;
  juegos.elegirDesdeEste("Termo", "toborochi");
  draw.prepararElPremioQueSigue();
  await vi.waitFor(() => expect(h.preparan).toHaveLength(1));
  // La Taza, el lugar 3, ya la ganó Eva. Los celulares y el comprobante no se enteran de nada de esto.
  expect(h.preparan[0]).toEqual(["toborochi", 5, 3, ["Ana", "Beto", "Carla", "Dani"]]);
  // Con todos los premios a la vista no queda nada que preparar.
  (app.drawn as { revelados: number }).revelados = 3;
  draw.prepararElPremioQueSigue();
  await vi.advanceTimersByTimeAsync(50);
  expect(h.preparan).toHaveLength(1);
  // Lo llama el resultado de cada premio, menos en un Amigo secreto.
  expect(readFileSync("src/ui/draw.ts", "utf8")).toContain("if (!amigo) prepararElPremioQueSigue();");
});

it("sin elegir nada, el que sigue sale con el mismo de siempre aunque se haya vuelto a ver con otro", async () => {
  const { avisos, state, draw } = await alMedioDeLaNoche();
  state.app.game = "wheel";
  draw.siguientePremio();
  expect(avisos).toEqual([{ show: 2, juego: "race" }]);
});

it("el premio que ya tenía su juego lo usa", async () => {
  const { avisos, state, juegos, draw } = await alMedioDeLaNoche();
  juegos.ponerJuegoDelPremio("Bici", "toborochi");
  juegos.elegirDesdeEste("Termo", "sapo");
  (state.app.drawn as { revelados: number }).revelados = 2;
  draw.siguientePremio();
  expect(avisos).toEqual([{ show: 3, juego: "toborochi" }]);
});

it("sin la pantalla del mundo queda como siempre: el último juego que se vio", async () => {
  delete document.body.dataset.mundo;
  const state = await import("../state"), { app } = state;
  app.game = "wheel";
  app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: TRES, round: 777, numWinners: 3 } as never;
  app.drawn = { beacon: BEACON, winners: [2, 0, 4], revelados: 1 } as never;
  h.poner = () => { throw new Error("no se cambia"); };
  (await import("./draw")).siguientePremio();
  expect(document.querySelector<HTMLElement>(".game-card")?.dataset.juego).toBe("wheel");
});
