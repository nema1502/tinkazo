import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { errorKey } from "../stellar/errores";
import { ErrorPortero, errorDeRespuesta } from "../stellar/patrocinador";

/**
 * La red de prueba llena (#716), al grabar el sorteo. El portero de Prueba paga hasta 1 XLM por transacción: con la red
 * llena, también dice que no a la grabación. El ganador ya salió y no cambia, pero el sorteo queda sin guardar. Lo que se
 * ofrece, en el resultado y nunca durante el show, es Sortear pagando con mi cuenta, y la frase dice qué pasa, no "probá de
 * nuevo en unos segundos", que con la red llena nunca anda. En Oficial todo sigue igual.
 */

const h = vi.hoisted(() => ({
  red: "testnet" as "mainnet" | "testnet",
  billetera: null as unknown,
  grifo: true,
  saldo: 0,
  /** Cuántas cosas tiene anotadas la cuenta: con ellas sube su reserva. */
  anotadas: 0,
  conPollarEnOficial: false,
}));

vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return {
    ...real,
    get network() {
      return { ...real.network, name: h.red };
    },
  };
});
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => h.billetera, xlmBalance: async (_g: string, alLeer?: (c: object) => void) => (alLeer?.({ subentry_count: h.anotadas, balances: [] }), h.saldo) }));
vi.mock("../stellar/grifo", async (orig) => ({ ...(await orig<typeof import("../stellar/grifo")>()), grifoDisponible: () => h.grifo }));
vi.mock("../stellar/cobro-oficial", async (orig) => ({ ...(await orig<typeof import("../stellar/cobro-oficial")>()), redPrincipalConPollar: () => h.conPollarEnOficial, cobroPorUso: () => false }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));

const pollar = () => ({ kind: "external", submitsItself: true, address: "GAAA" });
const freighter = () => ({ kind: "external", address: "GAAA" });
/** El no del portero porque su simulación de la grabación pasa su tope: el de un sello del sitio y el del sorteo del servicio. */
const caros = () => [errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" }), errorDeRespuesta(400, { motivo: "fee-alta", detalle: "simulacion" })];

const BUSY = "El registro estaba ocupado. Probá de nuevo en unos segundos.";
const CARO = "Hoy el registro cuesta más de lo que Tinkazo puede pagar.";
const FALTA = "El ganador ya salió y no cambia. Falta guardar el sorteo.";

beforeEach(() => {
  h.red = "testnet";
  h.billetera = pollar();
  h.grifo = true;
  h.saldo = 0;
  h.anotadas = 0;
  h.conPollarEnOficial = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Sortear pagando con mi cuenta, cuando el portero no cubre el costo", () => {
  it("en Prueba con el grifo se ofrece", async () => {
    const { sePuedeSortearPagando } = await import("./sortear-propio");
    for (const e of caros()) expect(await sePuedeSortearPagando(e)).toBe(true);
  });

  it("en Prueba sin el grifo, solo si la cuenta tiene con qué", async () => {
    h.grifo = false;
    const { sePuedeSortearPagando } = await import("./sortear-propio");
    const [e] = caros();
    expect(await sePuedeSortearPagando(e)).toBe(false);
    h.saldo = 50;
    expect(await sePuedeSortearPagando(e)).toBe(true);
  });

  it("la vara es la misma de la revisión: el costo con margen más la reserva de esa cuenta, que la red no deja gastar (#703)", async () => {
    h.grifo = false;
    const { sePuedeSortearPagando } = await import("./sortear-propio");
    const [e] = caros();
    // En Prueba se supone 1 por operación: dos más la reserva de una cuenta común.
    h.saldo = 2.9;
    expect(await sePuedeSortearPagando(e)).toBe(false);
    h.saldo = 3;
    expect(await sePuedeSortearPagando(e)).toBe(true);
    // Con cuatro cosas anotadas la reserva es 3, y ese mismo saldo ya no alcanza.
    h.anotadas = 4;
    expect(await sePuedeSortearPagando(e)).toBe(false);
    h.saldo = 5;
    expect(await sePuedeSortearPagando(e)).toBe(true);
  });

  it("lo que se arregla armando de nuevo no lo ofrece", async () => {
    const { sePuedeSortearPagando } = await import("./sortear-propio");
    expect(await sePuedeSortearPagando(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "inclusion" }))).toBe(false);
    expect(await sePuedeSortearPagando(errorDeRespuesta(400, { motivo: "fee-alta", detalle: "recursos" }))).toBe(false);
  });

  it("en Oficial no cambia: con Google nunca, y con Freighter tampoco por esto", async () => {
    h.red = "mainnet";
    h.grifo = false;
    h.saldo = 1_000;
    h.conPollarEnOficial = true;
    const { sePuedeSortearPagando } = await import("./sortear-propio");
    for (const e of caros()) expect(await sePuedeSortearPagando(e)).toBe(false);
    h.conPollarEnOficial = false;
    h.billetera = freighter();
    for (const e of caros()) expect(await sePuedeSortearPagando(e)).toBe(false);
  });
});

describe("lo que lee la persona cuando no se pudo guardar", () => {
  it("en Prueba dice que hoy cuesta más de lo que Tinkazo puede pagar, sin probá de nuevo", async () => {
    const { anchorErrorText } = await import("./anchor");
    for (const e of caros()) {
      expect(await anchorErrorText(e, "guardar")).toBe(`${FALTA} ${CARO}`);
      expect(await anchorErrorText(e, "sorteo")).toBe(CARO);
    }
  });

  it("el conteo sigue con su clave de siempre", () => {
    for (const e of caros()) expect(errorKey(e)).toBe("busy");
  });

  it("en Oficial, la frase de siempre", async () => {
    h.red = "mainnet";
    const { anchorErrorText } = await import("./anchor");
    for (const e of caros()) expect(await anchorErrorText(e, "guardar")).toBe(`${FALTA} ${BUSY}`);
  });

  it("los otros no del portero no cambian", async () => {
    const { anchorErrorText } = await import("./anchor");
    expect(await anchorErrorText(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "inclusion" }), "sorteo")).toBe(BUSY);
    expect(await anchorErrorText(new ErrorPortero("cupo-ip", 429), "sorteo")).not.toBe(CARO);
  });

  it("la frase nueva está en los dos idiomas y sigue las reglas de escritura", () => {
    const k = "errAnchor.porteroCaro";
    expect(T.es[k]).toBe(CARO);
    expect(T.en[k]).toBe("The record costs more today than Tinkazo can cover.");
    for (const l of ["es", "en"] as const) {
      const v = String(T[l][k]);
      expect(v).not.toMatch(/[;«»·—→]/);
      expect(v).not.toMatch(/XLM|saldo|balance|patrocin|sponsor|rifa|raffle|ticket/i);
    }
    expect(String(T.en[k])).toMatch(/^[\x20-\x7e]+$/);
  });
});
