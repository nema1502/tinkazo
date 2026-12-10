import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet";
import { anotarEntrega } from "./envio-sdk";

/**
 * Si el módulo del servicio no se puede bajar (una pieza más que puede fallar en el celular), la grabación sigue por el
 * camino de siempre y no se corta.
 */

const h = vi.hoisted(() => ({ drawOnChain: vi.fn(), readDraw: vi.fn() }));
vi.mock("./anchor", () => ({
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  readDraw: (...a: unknown[]) => h.readDraw(...a),
}));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => `96:${s}` }));
vi.mock("../stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-config")>()), sorteoPorServidor: () => true }));
vi.mock("./sorteo-del-servicio", () => {
  throw new Error("no se pudo bajar el módulo");
});

const R = 32254977;
const base = { raffleId: 7n, round: R, signature: "ab".repeat(48), esperados: [4, 11, 3], ahora: () => (roundTime(R) + 60) * 1000, dormir: async () => undefined };
const GANADORES = { winners: [4, 11, 3], randomness: "00ff" };
const HASH = "cd".repeat(32);

beforeEach(() => {
  vi.resetModules();
  h.drawOnChain.mockReset().mockResolvedValue({ ...GANADORES, txHash: HASH });
  h.readDraw.mockReset().mockResolvedValue(null);
  vi.stubEnv("VITE_SORTEO_SERVIDOR", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** El almacenamiento del navegador, de mentira: lo comparten la pestaña que graba y otra que se abre después. */
function almacenDeMentira(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("el módulo del servicio no baja", () => {
  it("graba por el camino de siempre, una vez", async () => {
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("un envío que pudo salir deja la marca en el navegador aunque el módulo no baje: ya está mientras vuela y otra pestaña la ve", async () => {
    const almacen = almacenDeMentira();
    vi.stubGlobal("localStorage", almacen);
    let soltar: (e: unknown) => void = () => undefined;
    const enVuelo = new Promise<never>((_, rechazar) => (soltar = rechazar));
    const enElAire: number[] = [];
    h.drawOnChain.mockImplementationOnce(async (_id: bigint, _f: unknown, alPaso: (s: string, d?: string) => void) => {
      alPaso("sending", HASH);
      enElAire.push(almacen.length);
      return enVuelo;
    });
    h.drawOnChain.mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const grabando = grabarElSorteo(base);
    await vi.waitFor(() => expect(enElAire).toHaveLength(1));
    // Con el envío todavía en vuelo, la marca ya está en el navegador.
    expect(enElAire[0]).toBeGreaterThan(0);
    soltar(anotarEntrega(Object.assign(new Error("sin-confirmar"), { txHash: HASH }), true));
    expect(await grabando).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    // Otra pestaña, con sus módulos de cero y el mismo navegador, la ve.
    vi.resetModules();
    const { estaMarcado, claveDe } = await import("./marca-del-camino");
    expect(estaMarcado(claveDe(7n), base.ahora())).toBe(true);
  });
});
