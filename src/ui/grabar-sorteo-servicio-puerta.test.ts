import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet";
import { leerRespuestaDelSorteo } from "../stellar/sorteo-servidor-api";

/**
 * El servicio ocupado, la puerta del premio y la marca, con la máquina del servicio de verdad (`sorteo-del-servicio.ts`):
 * de mentira solo el pedido al servicio, la cadena y la cuenta, y un reloj que corre con lo que se duerme y con lo que
 * tarda el camino de siempre. Que el segundo pedido salga solo si cabe en el minuto de la sala, sin espera de más, sin dejar
 * de lado al servicio y sin cambiar el error, y que el sorteo quede marcado solo si el camino de siempre llegó a mandar.
 */

const h = vi.hoisted(() => ({ drawOnChain: vi.fn(), readDraw: vi.fn(), pedir: vi.fn() }));
vi.mock("./anchor", () => ({
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  readDraw: (...a: unknown[]) => h.readDraw(...a),
  SIN_GRABAR: "ensayo-sin-grabar",
}));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-config")>()), sorteoPorServidor: () => true }));
vi.mock("../stellar/config", async (orig) => {
  const real = await orig<typeof import("../stellar/config")>();
  return { ...real, network: new Proxy(real.network, { get: (t, k) => (k === "name" ? "mainnet" : Reflect.get(t, k)) }) };
});
vi.mock("../ensayo-modo", async (orig) => ({ ...(await orig<typeof import("../ensayo-modo")>()), sinGrabar: () => false }));
vi.mock("../stellar/wallet-lite", async (orig) => ({ ...(await orig<typeof import("../stellar/wallet-lite")>()), activeWallet: () => ({ submitsItself: true }) }));
vi.mock("../stellar/patrocinio-config", async (orig) => ({ ...(await orig<typeof import("../stellar/patrocinio-config")>()), configDelPortero: () => ({ url: "https://pm.example", porDefecto: false }) }));
vi.mock("../stellar/sorteo-servidor-api", async (orig) => ({ ...(await orig<typeof import("../stellar/sorteo-servidor-api")>()), pedirElSorteo: (...a: unknown[]) => h.pedir(...a) }));

const R = 32254977;
const GANADORES = { winners: [4, 11, 3], randomness: "00ff" };
const HASH = "cd".repeat(32);
const OCUPADO = leerRespuestaDelSorteo(503, { motivo: "ocupado" });
const YA = leerRespuestaDelSorteo(200, { ya: true });

/** La puerta del premio de `usdc-cuenta.ts`, por su forma: corta justo antes de firmar. */
const puerta = (): Error => Object.assign(new Error("premio-guardado"), { name: "PremioGuardado", que: "puede-guardar" });

/** El reloj de la prueba: corre con lo que se duerme y con lo que tarda cada intento del camino de siempre. */
function reloj(): { ahora: () => number; dormir: (ms: number) => Promise<void>; pasar: (ms: number) => void } {
  let t = (roundTime(R) + 60) * 1000;
  return { ahora: () => t, dormir: async (ms) => void (t += ms), pasar: (ms) => void (t += ms) };
}

type Pasos = (s: string, d?: string) => void;
/** Un intento del camino de siempre que tarda `ms`, llega a pedir la firma y la puerta lo frena. */
const frenaEnLaPuerta = (r: ReturnType<typeof reloj>, ms: number, e: Error) => async (_id: bigint, _f: unknown, alPaso: Pasos): Promise<never> => {
  r.pasar(ms);
  alPaso("simulating");
  alPaso("signing");
  throw e;
};

beforeEach(() => {
  vi.resetModules();
  h.drawOnChain.mockReset();
  h.readDraw.mockReset().mockResolvedValue(null);
  h.pedir.mockReset();
  vi.stubEnv("VITE_SORTEO_SERVIDOR", "1");
});
afterEach(() => vi.unstubAllEnvs());

/** La grabación y el módulo del servicio de la misma carga, para mirar después qué recuerda la pestaña. */
async function cargar(): Promise<{ grabarElSorteo: typeof import("./grabar-sorteo").grabarElSorteo; loTomaElServicio: typeof import("./sorteo-del-servicio").loTomaElServicio }> {
  const [{ grabarElSorteo }, { loTomaElServicio }] = await Promise.all([import("./grabar-sorteo"), import("./sorteo-del-servicio")]);
  return { grabarElSorteo, loTomaElServicio };
}

const pedido = (r: ReturnType<typeof reloj>) => ({ raffleId: 7n, round: R, signature: "ab".repeat(48), esperados: [4, 11, 3], ahora: r.ahora, dormir: r.dormir });

describe("el servicio ocupado y la puerta del premio, con la máquina de verdad", () => {
  it("sin tiempo útil en el minuto de la sala: no se pide de nuevo, no se espera nada más, el servicio no queda de lado y el error es el de la puerta", async () => {
    const r = reloj();
    const inicio = r.ahora();
    const e = puerta();
    h.pedir.mockResolvedValue(OCUPADO);
    // El camino de siempre tardó 55 segundos hasta la puerta: del minuto de la sala quedan 5, menos que un pedido entero.
    h.drawOnChain.mockImplementation(frenaEnLaPuerta(r, 55_000, e));
    const { grabarElSorteo, loTomaElServicio } = await cargar();
    expect(await grabarElSorteo(pedido(r))).toEqual({ estado: "fallo", error: e });
    expect(h.pedir).toHaveBeenCalledTimes(1);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    // Solo la lectura del camino de siempre después de su intento: ni la duda ni su respiro de 8 segundos.
    expect(h.readDraw).toHaveBeenCalledTimes(1);
    expect(r.ahora() - inicio).toBe(55_000);
    // Ni marca ni disyuntor: el servicio sigue para este sorteo y para los demás.
    expect(loTomaElServicio(7n, false, r.ahora)).toBe(true);
    expect(loTomaElServicio(8n, false, r.ahora)).toBe(true);
  });

  it("con tiempo útil: se le pide otra vez y, con el sorteo en el contrato, queda guardado", async () => {
    const r = reloj();
    h.pedir.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce(YA);
    h.drawOnChain.mockImplementation(frenaEnLaPuerta(r, 7_000, puerta()));
    // La lectura del camino de siempre lo ve vacío. La del segundo pedido, ya hecho por el servicio.
    h.readDraw.mockResolvedValueOnce(null).mockResolvedValue(GANADORES);
    const { grabarElSorteo } = await cargar();
    expect(await grabarElSorteo(pedido(r))).toEqual({ estado: "guardado", yaEstaba: true });
    expect(h.pedir).toHaveBeenCalledTimes(2);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("con tiempo útil y otros ganadores en el contrato: no coincide", async () => {
    const r = reloj();
    h.pedir.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce(YA);
    h.drawOnChain.mockImplementation(frenaEnLaPuerta(r, 7_000, puerta()));
    h.readDraw.mockResolvedValueOnce(null).mockResolvedValue({ winners: [11, 4, 3], randomness: "00ff" });
    const { grabarElSorteo } = await cargar();
    expect(await grabarElSorteo(pedido(r))).toEqual({ estado: "no-coincide", esperados: [4, 11, 3], grabados: [11, 4, 3] });
  });

  it("la puerta cortó antes de firmar y el servicio volvió a estar ocupado: no se marca, y otro Guardar le vuelve a preguntar", async () => {
    const r = reloj();
    const e = puerta();
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(frenaEnLaPuerta(r, 3_000, e));
    const { grabarElSorteo, loTomaElServicio } = await cargar();
    expect(await grabarElSorteo(pedido(r))).toEqual({ estado: "fallo", error: e });
    expect(h.pedir).toHaveBeenCalledTimes(2);
    expect(loTomaElServicio(7n, false, r.ahora)).toBe(true);
    h.pedir.mockClear();
    await grabarElSorteo(pedido(r));
    expect(h.pedir).toHaveBeenCalled();
  });

  it("con un envío anterior que puede seguir vivo: no se le vuelve a pedir y el sorteo queda marcado para otro Guardar", async () => {
    const r = reloj();
    const e = puerta();
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain
      .mockImplementationOnce(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
        r.pasar(3_000);
        alPaso("signing");
        alPaso("sending", HASH);
        throw Object.assign(new Error("sin-confirmar"), { txHash: HASH });
      })
      .mockImplementation(frenaEnLaPuerta(r, 3_000, e));
    const { grabarElSorteo, loTomaElServicio } = await cargar();
    expect(await grabarElSorteo(pedido(r))).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    expect(h.pedir).toHaveBeenCalledTimes(1);
    expect(loTomaElServicio(7n, false, r.ahora)).toBe(false);
    expect(loTomaElServicio(8n, false, r.ahora)).toBe(true);
    h.pedir.mockClear();
    await grabarElSorteo(pedido(r));
    expect(h.pedir).not.toHaveBeenCalled();
  });
});
