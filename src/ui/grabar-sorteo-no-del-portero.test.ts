import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet";
import { errorKey } from "../stellar/errores";
import { errorDeRespuesta } from "../stellar/patrocinador";
import { leerRespuestaDelSorteo } from "../stellar/sorteo-servidor-api";
import { anotarEntrega } from "./envio-sdk";
import { sorteoReintentable } from "./sorteo-seguro";

/**
 * Cuando el portero no paga el sorteo firmado (`recursos` o `muchos-fallos`), lo manda el servicio, que arma la transacción él: sin otra
 * firma, sin otra pantalla y sin esperar. De mentira solo el pedido al servicio, la cadena y la cuenta, con un reloj manual.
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
const OCUPADO = leerRespuestaDelSorteo(503, { motivo: "ocupado" });
const YA = leerRespuestaDelSorteo(200, { ya: true });
const recursos = (): Error => errorDeRespuesta(400, { motivo: "recursos", detalle: "huella" });
const muchosFallos = (): Error => errorDeRespuesta(429, { motivo: "muchos-fallos" });

type Pasos = (s: string, d?: string) => void;
/** Un intento del camino de siempre que llega a entregárselo al portero, y el portero dice que no. */
const diceQueNo = (e: Error, entregado = false) => async (_id: bigint, _f: unknown, alPaso: Pasos): Promise<never> => {
  for (const paso of ["simulating", "signing", "sending"]) alPaso(paso);
  throw anotarEntrega(e, entregado);
};

let t: number;
const pasos: string[] = [];
async function grabar() {
  // Los módulos que la grabación baja al empezar, ya cargados y de a uno: así uno que no carga se ve acá, y no como si no hubiera servicio.
  await import("../stellar/alta-config");
  await import("./anchor");
  const { loTomaElServicio } = await import("./sorteo-del-servicio");
  expect(loTomaElServicio(7n, false, () => t)).toBe(true);
  const { grabarElSorteo } = await import("./grabar-sorteo");
  return grabarElSorteo({ raffleId: 7n, round: R, signature: "ab".repeat(48), esperados: [4, 11, 3], ahora: () => t, dormir: async (ms) => void (t += ms), alPaso: (s) => void pasos.push(s) });
}

beforeEach(() => {
  vi.resetModules();
  t = (roundTime(R) + 60) * 1000;
  pasos.length = 0;
  h.drawOnChain.mockReset();
  h.readDraw.mockReset().mockResolvedValue(null);
  h.pedir.mockReset();
  vi.stubEnv("VITE_SORTEO_SERVIDOR", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("el portero no paga el sorteo firmado", () => {
  it.each([["recursos", recursos], ["muchos-fallos", muchosFallos]] as const)("%s: lo hace el servicio, sin pedir otra firma", async (_, no) => {
    h.pedir.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce(YA);
    h.drawOnChain.mockImplementation(diceQueNo(no()));
    h.readDraw.mockResolvedValueOnce(null).mockResolvedValue(GANADORES);
    expect(await grabar()).toEqual({ estado: "guardado", yaEstaba: true });
    expect([h.pedir.mock.calls.length, h.drawOnChain.mock.calls.length]).toEqual([2, 1]);
    // Ningún paso que la persona no viera ya.
    expect(new Set(pasos)).toEqual(new Set(["simulating", "signing", "sending"]));
  });

  it("muchos-fallos: también si los intentos de antes dejaron el sorteo por el camino de siempre", async () => {
    h.pedir.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce(YA);
    h.drawOnChain.mockImplementationOnce(diceQueNo(new Error("tx-fallo: txFailed"), true)).mockImplementation(diceQueNo(muchosFallos()));
    h.readDraw.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(GANADORES);
    expect(await grabar()).toEqual({ estado: "guardado", yaEstaba: true });
    expect([h.pedir.mock.calls.length, h.drawOnChain.mock.calls.length]).toEqual([2, 2]);
  });

  it("recursos con un envío anterior que puede seguir vivo: no se le pide al servicio, se arma otra", async () => {
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain
      .mockImplementationOnce(diceQueNo(new Error("sin-confirmar"), true))
      .mockImplementationOnce(diceQueNo(recursos()))
      .mockResolvedValue(GANADORES);
    expect(await grabar()).toMatchObject({ estado: "guardado", yaEstaba: false });
    expect([h.pedir.mock.calls.length, h.drawOnChain.mock.calls.length]).toEqual([1, 3]);
  });

  it("sin el servicio: con recursos se arma otra vez, y con muchos-fallos no se insiste", async () => {
    vi.stubEnv("VITE_SORTEO_SERVIDOR", "0");
    h.drawOnChain.mockImplementationOnce(diceQueNo(recursos())).mockResolvedValue(GANADORES);
    expect(await grabar()).toMatchObject({ estado: "guardado", yaEstaba: false });
    h.drawOnChain.mockReset().mockImplementation(diceQueNo(muchosFallos()));
    expect(await grabar()).toMatchObject({ estado: "fallo", error: { motivo: "muchos-fallos" } });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.pedir).not.toHaveBeenCalled();
  });

  it("recursos con el servicio ocupado: sigue con los reintentos de siempre y se guarda solo", async () => {
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementationOnce(diceQueNo(recursos())).mockResolvedValue(GANADORES);
    const desde = t;
    expect(await grabar()).toMatchObject({ estado: "guardado", yaEstaba: false });
    expect([h.pedir.mock.calls.length, h.drawOnChain.mock.calls.length]).toEqual([2, 2]);
    expect(t - desde).toBeLessThan(60_000);
  });

  it("si no se sabe si el servicio lo mandó, no se firma otro: queda sin confirmar", async () => {
    h.pedir.mockResolvedValueOnce(OCUPADO).mockResolvedValue(leerRespuestaDelSorteo(502, { motivo: "red" }));
    h.drawOnChain.mockImplementation(diceQueNo(recursos()));
    h.readDraw.mockImplementation(async () => {
      if (h.pedir.mock.calls.length > 1) throw new TypeError("Failed to fetch");
      return null;
    });
    expect(await grabar()).toMatchObject({ estado: "fallo", error: { message: "sin-confirmar" } });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("si ninguno de los dos puede, los intentos son los de siempre y queda el no del portero", async () => {
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(diceQueNo(recursos()));
    const desde = t;
    expect(await grabar()).toMatchObject({ estado: "fallo", error: { motivo: "recursos" } });
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    expect(t - desde).toBeLessThan(90_000);
  });

  it("muchos-fallos con el servicio ocupado: por el camino de siempre no se insiste", async () => {
    h.pedir.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(diceQueNo(muchosFallos()));
    expect(await grabar()).toMatchObject({ estado: "fallo", error: { motivo: "muchos-fallos" } });
    expect([h.pedir.mock.calls.length, h.drawOnChain.mock.calls.length]).toEqual([2, 1]);
  });
});

it("cada uno con una frase que ya existe, y solo el primero se vuelve a probar", () => {
  expect([errorKey(recursos()), errorKey(muchosFallos())]).toEqual(["busy", "porteroFondo"]);
  expect([sorteoReintentable(recursos()), sorteoReintentable(muchosFallos())]).toEqual([true, false]);
});
