import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet";
import { leerRespuestaDelSorteo } from "../stellar/sorteo-servidor-api";
import { anotarEntrega } from "./envio-sdk";

/**
 * El servicio ocupado, la puerta del premio y la marca, con la máquina del servicio de verdad (`sorteo-del-servicio.ts`):
 * de mentira solo el pedido al servicio, la cadena y la cuenta, y un reloj que corre con lo que se duerme y con lo que
 * tarda el camino de siempre. Que el segundo pedido salga solo si cabe en el minuto de la sala, sin espera de más, sin dejar
 * de lado al servicio y sin cambiar el error, y que el sorteo quede marcado solo si el envío dice que pudo quedar algo en el
 * aire, también tras recargar la página. Cada error de `drawOnChain` lleva lo que le anotaría el envío de verdad.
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

/** La puerta del premio de `usdc-cuenta.ts`, por su forma: corta justo antes de firmar, así que no se entregó nada. */
const puerta = (): Error => anotarEntrega(Object.assign(new Error("premio-guardado"), { name: "PremioGuardado", que: "puede-guardar" }), false);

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
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** La grabación y el módulo del servicio de la misma carga, para mirar después qué recuerda la pestaña. */
async function cargar(): Promise<{ grabarElSorteo: typeof import("./grabar-sorteo").grabarElSorteo; loTomaElServicio: typeof import("./sorteo-del-servicio").loTomaElServicio }> {
  const [{ grabarElSorteo }, { loTomaElServicio }] = await Promise.all([import("./grabar-sorteo"), import("./sorteo-del-servicio")]);
  return { grabarElSorteo, loTomaElServicio };
}

/** El almacenamiento del navegador, de mentira: lo comparten la pestaña de antes y la de después de recargar. */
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
        throw anotarEntrega(Object.assign(new Error("sin-confirmar"), { txHash: HASH }), true);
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

  it("con un envío anterior que puede seguir vivo, una recarga tampoco le pide el sorteo al servicio hasta que vence la marca", async () => {
    vi.stubGlobal("localStorage", almacenDeMentira());
    const r = reloj();
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
      r.pasar(3_000);
      alPaso("signing");
      alPaso("sending", HASH);
      throw anotarEntrega(Object.assign(new Error("sin-confirmar"), { txHash: HASH }), true);
    });
    const antes = await cargar();
    expect((await antes.grabarElSorteo(pedido(r))).estado).toBe("fallo");
    expect(h.pedir).toHaveBeenCalledTimes(1);
    // La recarga: los módulos de nuevo, sin lo que recordaba la pestaña, con el mismo almacenamiento.
    vi.resetModules();
    h.pedir.mockClear();
    const despues = await cargar();
    expect(despues.loTomaElServicio(7n, false, r.ahora)).toBe(false);
    await despues.grabarElSorteo(pedido(r));
    expect(h.pedir).not.toHaveBeenCalled();
    // Pasada la marca, el envío de antes ya no puede entrar: tras otra recarga, el servicio vuelve para este sorteo.
    r.pasar(5 * 60_000);
    vi.resetModules();
    const luego = await cargar();
    expect(luego.loTomaElServicio(7n, false, r.ahora)).toBe(true);
  });

  it("la marca ya está en el navegador mientras la grabación todavía espera el intento siguiente", async () => {
    const almacen = almacenDeMentira();
    vi.stubGlobal("localStorage", almacen);
    const r = reloj();
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain
      .mockImplementationOnce(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
        alPaso("signing");
        alPaso("sending", HASH);
        throw anotarEntrega(Object.assign(new Error("sin-confirmar"), { txHash: HASH }), true);
      })
      .mockResolvedValue({ ...GANADORES, txHash: HASH });
    const enLaEspera: number[] = [];
    const dormir = async (ms: number): Promise<void> => {
      enLaEspera.push(almacen.length);
      await r.dormir(ms);
    };
    const { grabarElSorteo } = await cargar();
    expect(await grabarElSorteo({ ...pedido(r), dormir })).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    // La ficha del intento y la clave vieja.
    expect(enLaEspera[0]).toBe(2);
    // Otra pestaña que lo vuelve a guardar en ese momento tampoco se lo pide al servicio.
    vi.resetModules();
    const otra = await cargar();
    expect(otra.loTomaElServicio(7n, false, r.ahora)).toBe(false);
  });

  it.each([
    ["429", 429, "cupo-cuenta"],
    ["503", 503, "fondo"],
  ] as const)("un %s del portero al recibir la transacción no deja nada en la red: la ficha de ese intento se quita y el servicio puede tomar el sorteo enseguida", async (_n, estado, motivo) => {
    vi.stubGlobal("localStorage", almacenDeMentira());
    const r = reloj();
    h.pedir.mockResolvedValue(OCUPADO);
    const { ErrorPortero } = await import("../stellar/patrocinador");
    h.drawOnChain.mockImplementation(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
      alPaso("signing");
      alPaso("sending");
      throw anotarEntrega(new ErrorPortero(motivo, estado, estado === 429 ? { que: "sorteos" } : {}), false);
    });
    const { grabarElSorteo, loTomaElServicio } = await cargar();
    expect((await grabarElSorteo(pedido(r))).estado).toBe("fallo");
    expect(loTomaElServicio(7n, false, r.ahora)).toBe(true);
    // Otra pestaña tampoco ve marca.
    vi.resetModules();
    expect((await cargar()).loTomaElServicio(7n, false, r.ahora)).toBe(true);
  });

  it("un envío en vuelo en otra pestaña conserva su ficha aunque esta pestaña reciba un 429; cuando también el de la otra termina sin dejar nada, el servicio vuelve", async () => {
    vi.stubGlobal("localStorage", almacenDeMentira());
    const r = reloj();
    h.pedir.mockResolvedValue(OCUPADO);
    const { ErrorPortero } = await import("../stellar/patrocinador");
    const no = (): Error => anotarEntrega(new ErrorPortero("cupo-cuenta", 429, { que: "sorteos" }), false);
    let enVuelo = false;
    let soltar: () => void = () => undefined;
    // La primera pestaña: manda y se queda esperando la respuesta.
    h.drawOnChain.mockImplementationOnce(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
      alPaso("signing");
      alPaso("sending");
      enVuelo = true;
      await new Promise<void>((res) => (soltar = res));
      throw no();
    });
    // La segunda: el portero le dice que no al recibir.
    h.drawOnChain.mockImplementationOnce(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
      alPaso("signing");
      alPaso("sending");
      throw no();
    });
    const primera = await cargar();
    const grabandoA = primera.grabarElSorteo(pedido(r));
    await vi.waitFor(() => expect(enVuelo).toBe(true));
    vi.resetModules();
    const segunda = await cargar();
    expect((await segunda.grabarElSorteo(pedido(r))).estado).toBe("fallo");
    // El 429 de esta pestaña no se lleva la ficha del envío que sigue en vuelo en la otra.
    expect(segunda.loTomaElServicio(7n, false, r.ahora)).toBe(false);
    soltar();
    expect((await grabandoA).estado).toBe("fallo");
    expect(segunda.loTomaElServicio(7n, false, r.ahora)).toBe(true);
  });
});
