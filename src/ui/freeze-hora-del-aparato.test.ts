// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sinIntervalosSueltos } from "./prueba-sin-intervalos";

/**
 * El sello y la cuenta regresiva con el reloj del aparato corrido (issue 529), con `freeze.ts`, `sello-seguro.ts` y la
 * hora de la red de verdad. La hora de verdad es una sola y el aparato dice otra. Se mira a cuántos segundos de la hora
 * de verdad nace la ronda que se manda a sellar, y qué dice la cuenta de la pantalla en ese mismo momento.
 */

const h = vi.hoisted(() => ({ sealOnChain: vi.fn(), chequeo: vi.fn(), medir: vi.fn(), conCuenta: true, stand: false }));

vi.mock("../reloj-de-la-ronda", async (orig) => ({ ...(await orig<typeof import("../reloj-de-la-ronda")>()), medirElReloj: async () => {
  await h.medir();
  return { comprobado: false };
} }));
vi.mock("./anchor", () => ({
  clienteListo: async () => undefined,
  cuentaPatrocinada: async () => true,
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  hideTxStatus: () => undefined,
  margenParaAprobar: async () => 0,
  pagaElPortero: async () => false,
  precargarParaElSorteo: () => undefined,
  resolverSelloEnLaRed: async () => ({ estado: "no-entro" }),
  sealOnChain: (...a: unknown[]) => h.sealOnChain(...a),
  selloSinGrabar: vi.fn(() => false),
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => undefined, errorContable: (c: string) => c, origenActual: () => "" }));
vi.mock("../ensayo-modo", () => ({ ENSAYO_ESPERA_S: 15, STAND_ESPERA_S: 3, enEnsayo: () => false, enStand: () => h.stand, sinGrabar: () => false }));
vi.mock("./wallet-ui", () => ({
  apruebaAMano: () => false,
  billeteraEnOtraRed: () => false,
  canAnchor: () => h.conCuenta,
  claveDeSellar: () => "freeze",
  currentSession: () => ({ address: "GAAA" }),
  frenarPorOtraRed: async () => false,
}));
vi.mock("./modo-ui", () => ({ confirmarPrimerSelloOficial: async () => true, marcarSellandoAhora: () => undefined }));
vi.mock("./participants", () => ({
  cerrarLista: () => undefined,
  olvidarBorrador: () => undefined,
  parseNames: () => ["Nora", "Beto"],
  setList: () => undefined,
}));
vi.mock("./red", () => ({
  // El chequeo de antes de sellar lee la hora del último ledger, que es lo que se guarda.
  chequearAntesDeSellar: async () => {
    await h.chequeo();
    return true;
  },
  hayAccionDeRed: () => false,
  limpiarRed: () => undefined,
  marcarSellado: () => undefined,
  mostrarCostoAlto: async () => undefined,
  mostrarSinPatrocinio: async () => undefined,
  mostrarSinSaldo: async () => undefined,
  patrocinioDelError: () => null,
  verLaRedTrasFallar: async () => false,
  verSinSello: () => undefined,
}));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, barraActiva: () => false, verError: () => undefined }));
vi.mock("./qr", () => ({ precargarQr: async () => undefined }));
vi.mock("./vista-grande", () => ({ entornoDeAhora: () => ({}), grandeAlSellar: () => false }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => "pedida", soltarPantallaCompleta: () => undefined }));
vi.mock("../games/engine", () => ({ preloadGame: () => undefined }));
vi.mock("../games/pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./premios", () => ({ ponerPremio: () => undefined, recordarPremio: () => undefined }));
vi.mock("./recomendar", () => ({ juegoPorDefecto: () => "race", juegoSiguiente: () => "race", rangoParaLeer: () => [0, 0], rangoVisible: () => [0, 0], recomendar: () => ({ games: [] }) }));
vi.mock("./gamecard", () => ({ claveNombre: () => "" }));
vi.mock("./sin-sello", () => ({ reintentarSello: () => undefined }));
vi.mock("../logo-guardado", () => ({ logoParaSellar: () => null }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./sin-sello-textos", () => ({ claveDelSello: () => "", ponerTextoDelSello: () => undefined, sinSelloAhora: () => false }));

const ids = ["freeze-hint", "free-rule", "sec-frozen", "k-n", "k-entries", "k-digest", "k-status", "frozen-ts", "wheel-cap", "wait-box", "wait-round", "wait-left", "wait-id", "entities", "gamepick", "rules-text", "rules-pre-text", "fund-box", "cuenta-aviso", "gate"];

function armarPagina(): void {
  document.body.innerHTML =
    `<div>${ids.map((id) => `<div id="${id}"></div>`).join("")}</div>` +
    '<button id="btn-freeze"></button><p id="sellar-modo" style="display:none"></p><input id="prize" value="Una pizza"><input id="nw" type="number" value="1"><div id="seal-status"></div>' +
    '<textarea id="ta"></textarea><button id="btn-draw"></button><button id="g-wheel"></button>';
  Element.prototype.scrollIntoView = () => undefined;
}

/** La hora de verdad, en segundos. */
const VERDAD = 1_797_000_000;
const HORA = 3600;
const ANIO = 365 * 24 * HORA;

sinIntervalosSueltos();

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.conCuenta = true;
  h.stand = false;
  h.chequeo.mockReset();
  h.medir.mockReset();
  h.sealOnChain.mockReset();
  h.sealOnChain.mockResolvedValue({ raffleId: 1n, txHash: "H" });
  armarPagina();
  vi.spyOn(performance, "now").mockReturnValue(10_000);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** El aparato va `corrido` segundos adelantado (negativo, atrasado), y el chequeo lee un ledger de hace tres segundos. */
async function conElReloj(corrido: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: (VERDAD + corrido) * 1000 });
  const [hora, { freeze, secondsToRound }, { app }, { roundTime }] = await Promise.all([import("../stellar/hora-de-la-red"), import("./freeze"), import("../state"), import("../protocol/quicknet")]);
  segundosDeLaPantalla = secondsToRound;
  const leer = (): Promise<void> => hora.anotarLaHora(VERDAD - 3, { numero: async () => (Math.abs(corrido) > 4.5 ? -corrido : 0) });
  h.chequeo.mockImplementation(leer);
  return { freeze, app, leer, falta: (ronda: number): number => roundTime(ronda) - VERDAD };
}

/** Lo que dice la cuenta de la pantalla, en segundos. */
/**
 * Lo que la pantalla cuenta hasta el número, en segundos: la misma cuenta que decide la línea de la espera, que desde el 16 de
 * diciembre de 2026 no muestra un reloj (dice Falta un momento). Ya nacido, no hay cuenta.
 */
let segundosDeLaPantalla: () => number = () => 0;
function cuenta(): number {
  const s = segundosDeLaPantalla();
  return s > 0 ? s : Number.NaN;
}

const CORRIDOS: [string, number][] = [
  ["bien", 0],
  ["5 segundos adelantado", 5],
  ["5 segundos atrasado", -5],
  ["20 segundos adelantado", 20],
  ["20 segundos atrasado", -20],
  ["5 minutos adelantado", 300],
  ["5 minutos atrasado", -300],
  ["3 horas adelantado", 3 * HORA],
  ["3 horas atrasado", -3 * HORA],
  ["2 años adelantado", 2 * ANIO],
  ["2 años atrasado", -2 * ANIO],
];

describe.each(CORRIDOS)("con el reloj %s", (_, corrido) => {
  it("la ronda del sello nace a tiempo para la red, y la cuenta dice menos de un minuto", async () => {
    const { freeze, app, falta } = await conElReloj(corrido);
    await freeze();
    expect(h.sealOnChain).toHaveBeenCalledTimes(1);
    const { round } = h.sealOnChain.mock.calls[0]?.[0] as { round: number };
    // El margen es de 45. El contrato pide 30 entre el ledger y la ronda.
    expect(falta(round)).toBeGreaterThanOrEqual(40);
    expect(falta(round)).toBeLessThanOrEqual(53);
    expect(app.frozen?.round).toBe(round);
    expect(Math.abs((app.frozen?.ts ?? 0) - VERDAD)).toBeLessThanOrEqual(5);
    expect(cuenta()).toBeGreaterThan(30);
    expect(cuenta()).toBeLessThan(60);
  });

  it("si el primer intento no entra, el segundo suma veinte segundos desde la hora de la red", async () => {
    const { freeze, falta } = await conElReloj(corrido);
    const { selloSinGrabar } = await import("./anchor");
    vi.mocked(selloSinGrabar).mockReturnValue(true);
    h.sealOnChain.mockRejectedValueOnce(new Error("HostError: Error(Contract, #5)"));
    await freeze();
    const { round } = h.sealOnChain.mock.calls[1]?.[0] as { round: number };
    // Antes del segundo intento se espera un segundo y medio para que se lea el aviso.
    expect(falta(round)).toBeGreaterThanOrEqual(60);
    expect(falta(round)).toBeLessThanOrEqual(75);
  });

  it("sin cuenta y con la hora ya sabida, la cuenta tampoco se dispara", async () => {
    h.conCuenta = false;
    const { freeze, leer, app, falta } = await conElReloj(corrido);
    await leer();
    await freeze();
    expect(h.sealOnChain).not.toHaveBeenCalled();
    expect(falta(app.frozen?.round ?? 0)).toBeGreaterThanOrEqual(5);
    expect(falta(app.frozen?.round ?? 0)).toBeLessThanOrEqual(19);
  });

  it("el stand sigue con su cuenta de tres segundos", async () => {
    h.conCuenta = false;
    h.stand = true;
    const { freeze, leer } = await conElReloj(corrido);
    await leer();
    await freeze();
    expect(document.getElementById("btn-draw")?.textContent).toMatch(/3/);
  });
});

describe("un sello retomado después de recargar, con el reloj adelantado", () => {
  it("se da por nacido hasta que llega la medida, y ahí la cuenta vuelve a correr", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: (VERDAD + 300) * 1000 });
    // Primero el reemplazado, solo: pedido a la vez que `freeze.ts`, este se quedaba con el original.
    const { partirDelDesfase } = await import("../reloj-de-la-ronda");
    const [{ resumeFrozen, secondsToRound }, { listHash }, { bytesToHex, targetRound }] = await Promise.all([import("./freeze"), import("../protocol/canonical"), import("../protocol/quicknet")]);
    h.medir.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      partirDelDesfase(-300);
    });
    segundosDeLaPantalla = secondsToRound;
    const names = ["Nora", "Beto"];
    resumeFrozen({ names, listHash: bytesToHex(listHash(names)), sealedAt: VERDAD - 10, prize: "Una pizza", round: targetRound(VERDAD, 30), numWinners: 1, id: "7" });
    expect(cuenta()).toBeNaN();
    await vi.waitFor(() => expect(cuenta()).toBeGreaterThan(25));
    expect(cuenta()).toBeLessThan(40);
    expect((document.getElementById("btn-draw") as HTMLButtonElement).disabled).toBe(true);
  });
});
