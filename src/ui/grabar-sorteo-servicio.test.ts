import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundTime } from "../protocol/quicknet";
import { anotarEntrega } from "./envio-sdk";

/**
 * La grabación del sorteo con el servicio de comisiones prendido (`grabar-sorteo.ts` y `sorteo-del-servicio.ts`): el
 * servicio manda y la red confirma, o el servicio asegura que no lo manda y sigue el camino de siempre. Lo que decide
 * cada paso del servicio se prueba en `sorteo-del-servicio.test.ts`: acá, cómo lo usa la grabación.
 */

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  readDraw: vi.fn(),
  loToma: vi.fn(),
  sortearPorElServicio: vi.fn(),
  reserva: vi.fn(),
  clave: vi.fn(),
}));
vi.mock("./anchor", () => ({
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  readDraw: (...a: unknown[]) => h.readDraw(...a),
}));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => `96:${s}` }));
vi.mock("../stellar/errores", async (orig) => ({ ...(await orig<typeof import("../stellar/errores")>()), errorKey: (e: unknown) => h.clave(e) }));
vi.mock("../stellar/alta-config", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-config")>()), sorteoPorServidor: () => true }));
vi.mock("./sorteo-del-servicio", () => ({
  loTomaElServicio: (...a: unknown[]) => h.loToma(...a),
  sortearPorElServicio: (...a: unknown[]) => h.sortearPorElServicio(...a),
  reservaDelServicioViva: (...a: unknown[]) => h.reserva(...a),
}));
const R = 32254977;
const base = { raffleId: 7n, round: R, signature: "ab".repeat(48), esperados: [4, 11, 3], ahora: () => (roundTime(R) + 60) * 1000, dormir: async () => undefined };
const GANADORES = { winners: [4, 11, 3], randomness: "00ff" };
const HASH = "cd".repeat(32);

/** Si el sorteo 7 está marcado ahora, con la marca de verdad (`marca-del-camino.ts`), la misma que lee el servicio. */
async function marcado(): Promise<boolean> {
  const { estaMarcado, claveDe } = await import("./marca-del-camino");
  return estaMarcado(claveDe(7n), base.ahora());
}

beforeEach(() => {
  vi.resetModules();
  h.drawOnChain.mockReset();
  h.readDraw.mockReset().mockResolvedValue(null);
  h.loToma.mockReset().mockReturnValue(true);
  h.sortearPorElServicio.mockReset();
  h.reserva.mockReset().mockReturnValue(false);
  h.clave.mockReset().mockReturnValue("rpcDown");
  vi.stubEnv("VITE_SORTEO_SERVIDOR", "1");
});
afterEach(() => vi.unstubAllEnvs());

describe("el servicio manda el sorteo", () => {
  it("guardado con el enlace, sin pasar por el camino de siempre", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "listo", valor: { ...GANADORES, txHash: HASH }, yaEstaba: false });
    const alPaso = vi.fn();
    const alReintentar = vi.fn();
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, alPaso, alReintentar });
    expect(fin).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.drawOnChain).not.toHaveBeenCalled();
    expect(alReintentar).not.toHaveBeenCalled();
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
    const pedido = h.sortearPorElServicio.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(pedido.raffleId).toBe(7n);
    expect(pedido.firma96).toBe(`96:${"ab".repeat(48)}`);
    expect(pedido.alPaso).toBe(alPaso);
    expect(pedido.ahora).toBe(base.ahora);
    expect(h.loToma).toHaveBeenCalledWith(7n, false, base.ahora);
  });

  it("sin el enlace si ya estaba hecho", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "listo", valor: GANADORES, yaEstaba: true });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "guardado", yaEstaba: true });
  });

  it("si el contrato dice otros ganadores que los que vio la sala, no coincide", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "listo", valor: { winners: [4, 3, 11], randomness: "00ff", txHash: HASH }, yaEstaba: false });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "no-coincide", esperados: [4, 11, 3], grabados: [4, 3, 11] });
  });

  it("un no que se muestra vuelve como fallo, sin el camino de siempre", async () => {
    const error = new Error("sin-confirmar");
    h.sortearPorElServicio.mockResolvedValue({ estado: "error", error });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error });
    expect(h.drawOnChain).not.toHaveBeenCalled();
  });

  it("el show y Mis sorteos a la vez mandan un solo pedido al servicio", async () => {
    let soltar: (v: unknown) => void = () => undefined;
    h.sortearPorElServicio.mockReturnValue(new Promise((r) => (soltar = r)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const delShow = grabarElSorteo(base);
    await vi.waitFor(() => expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1));
    const deMisSorteos = grabarElSorteo(base);
    await new Promise((r) => setTimeout(r, 20));
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
    soltar({ estado: "listo", valor: { ...GANADORES, txHash: HASH }, yaEstaba: false });
    const guardado = { estado: "guardado", txHash: HASH, yaEstaba: false };
    expect(await delShow).toEqual(guardado);
    expect(await deMisSorteos).toEqual(guardado);
  });
});

describe("el servicio asegura que no lo manda", () => {
  it("sigue el camino de siempre, una vez, con los argumentos de siempre y su presupuesto entero", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockResolvedValue({ ...GANADORES, txHash: HASH });
    const alPaso = vi.fn();
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, alPaso });
    expect(fin).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.drawOnChain).toHaveBeenCalledWith(7n, `96:${"ab".repeat(48)}`, expect.any(Function), { pagarConMiCuenta: false, alMandar: expect.any(Function) });
    // Los pasos llegan a la pantalla tal cual, con el detalle.
    (h.drawOnChain.mock.calls[0]?.[2] as Pasos)("signing", "x");
    expect(alPaso).toHaveBeenCalledWith("signing", "x");
  });

  it("y si falla, conserva sus cinco intentos", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    const e = new Error("la red no contestó");
    h.drawOnChain.mockRejectedValue(e);
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
  });

  it("si la condición dice que no (billetera propia, demo, sorteo marcado), ni se le pregunta", async () => {
    h.loToma.mockReturnValue(false);
    h.drawOnChain.mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    await grabarElSorteo({ ...base, pagarConMiCuenta: true });
    expect(h.loToma).toHaveBeenCalledWith(7n, true, base.ahora);
    expect(h.sortearPorElServicio).not.toHaveBeenCalled();
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("lo que se espera al servicio se descuenta, con un mínimo", () => {
  it("lo que se esperó al servicio se descuenta del presupuesto del camino de siempre", async () => {
    let t = (roundTime(R) + 60) * 1000;
    const ahora = (): number => t;
    const dormir = async (ms: number): Promise<void> => void (t += ms);
    // El servicio tardó 80 segundos y aseguró que no manda: al camino de siempre le queda su mínimo, 20.
    h.sortearPorElServicio.mockImplementation(async () => {
      t += 80_000;
      return { estado: "camino-de-hoy" };
    });
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, ahora, dormir });
    expect(fin.estado).toBe("fallo");
    // Las esperas de 2, 4 y 8 segundos caben en 20, la de 16 ya no: cuatro intentos en vez de cinco.
    expect(h.drawOnChain).toHaveBeenCalledTimes(4);
  });

  it("si el servicio se llevó todo el presupuesto, el camino de siempre conserva su mínimo de reintentos", async () => {
    let t = (roundTime(R) + 60) * 1000;
    const ahora = (): number => t;
    const dormir = async (ms: number): Promise<void> => void (t += ms);
    h.sortearPorElServicio.mockImplementation(async () => {
      t += 150_000;
      return { estado: "camino-de-hoy" };
    });
    h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó")).mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, ahora, dormir });
    expect(fin).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
  });

  it("si el servicio no se usó, el presupuesto es el de siempre", async () => {
    h.loToma.mockReturnValue(false);
    h.drawOnChain.mockRejectedValue(new Error("la red no contestó"));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    await grabarElSorteo(base);
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
  });
});

describe("si el servicio no se puede ni preparar, sigue el camino de siempre", () => {
  it("una excepción al decidir si lo toma el servicio no corta la grabación", async () => {
    h.loToma.mockImplementation(() => {
      throw new Error("no se pudo leer la configuración");
    });
    h.drawOnChain.mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.sortearPorElServicio).not.toHaveBeenCalled();
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });
});

describe("el tope de sorteos del mes cuando el servicio pudo dejar una reserva", () => {
  const cupo = (): Error => Object.assign(new Error("portero-cupo-cuenta"), { name: "ErrorPortero", motivo: "cupo-cuenta", estado: 429, que: "sorteos" });
  // Como en la aplicación: el tope de sorteos del portero no se arregla esperando.
  beforeEach(() => h.clave.mockImplementation((e: unknown) => ((e as { name?: string } | undefined)?.name === "ErrorPortero" ? "porteroCupoSorteos" : "rpcDown")));

  /** El reloj de la prueba corre solo con lo que se duerme. */
  function reloj(): { ahora: () => number; dormir: (ms: number) => Promise<void> } {
    let t = (roundTime(R) + 60) * 1000;
    return { ahora: () => t, dormir: async (ms) => void (t += ms) };
  }

  it("con una reserva posible, el tope no es definitivo: se sigue mirando la red sin firmar de nuevo y se da por hecho cuando el servicio termina", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(true);
    h.drawOnChain.mockRejectedValue(cupo());
    h.readDraw.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValue(GANADORES);
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const r = reloj();
    const fin = await grabarElSorteo({ ...base, ...r });
    expect(fin).toEqual({ estado: "guardado", yaEstaba: true });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.readDraw.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(h.reserva).toHaveBeenCalledWith(7n, r.ahora);
  });

  it("si el sorteo no aparece en lo que dura el presupuesto, dice que no se pudo cubrir y no da la fecha del tope, con una sola firma", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(true);
    h.drawOnChain.mockRejectedValue(cupo());
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, ...reloj() });
    expect(fin.estado).toBe("fallo");
    const error = (fin as { error: { name?: string; motivo?: string; detalle?: string; que?: string; liberaEn?: number } }).error;
    expect(error).toMatchObject({ name: "ErrorPortero", motivo: "fondo", detalle: "reserva-del-servicio" });
    expect(error.que).toBeUndefined();
    expect(error.liberaEn).toBeUndefined();
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.readDraw.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("sin reserva posible, el tope es definitivo como siempre: un solo intento y sin esperas", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(false);
    const e = cupo();
    h.drawOnChain.mockRejectedValue(e);
    const alReintentar = vi.fn();
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, ...reloj(), alReintentar })).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(alReintentar).not.toHaveBeenCalled();
  });

  it("con una reserva posible, otro error sigue su camino de siempre: se reintenta con la firma de siempre", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(true);
    h.drawOnChain.mockRejectedValueOnce(new Error("la red no contestó")).mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, ...reloj() })).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
  });

  it("con una reserva posible, solo el tope de sorteos se espera: el de sellos es definitivo", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(true);
    const e = Object.assign(cupo(), { que: "sellos" });
    h.drawOnChain.mockRejectedValue(e);
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, ...reloj() })).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.readDraw).toHaveBeenCalledTimes(1);
  });

  it("sin servicio y sin reserva, el tope de sorteos no se toca: un solo intento", async () => {
    h.loToma.mockReturnValue(false);
    h.reserva.mockReturnValue(false);
    const e = cupo();
    h.drawOnChain.mockRejectedValue(e);
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, ...reloj() })).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });

  it("al guardar otra vez el mismo sorteo, ya marcado, la reserva del pedido anterior sigue contando y no se da la fecha falsa", async () => {
    const { grabarElSorteo } = await import("./grabar-sorteo");
    // Primer guardado: el servicio asegura que no lo manda pero deja una reserva en duda, y el tope de sorteos aparece.
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.reserva.mockReturnValue(true);
    h.drawOnChain.mockRejectedValue(cupo());
    const primero = await grabarElSorteo({ ...base, ...reloj() });
    expect(primero).toMatchObject({ estado: "fallo", error: { motivo: "fondo", detalle: "reserva-del-servicio" } });
    // Segundo guardado en la misma pestaña: el sorteo quedó marcado, ya no se le pregunta al servicio, pero la reserva sigue viva.
    h.loToma.mockReturnValue(false);
    h.sortearPorElServicio.mockClear();
    h.drawOnChain.mockClear();
    const segundo = await grabarElSorteo({ ...base, ...reloj() });
    expect(h.sortearPorElServicio).not.toHaveBeenCalled();
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(segundo).toMatchObject({ estado: "fallo", error: { name: "ErrorPortero", motivo: "fondo", detalle: "reserva-del-servicio" } });
    expect((segundo as { error: { que?: string; liberaEn?: number } }).error.que).toBeUndefined();
    expect((segundo as { error: { que?: string; liberaEn?: number } }).error.liberaEn).toBeUndefined();
  });

  it("al guardar otra vez, si la reserva ya se cerró, el tope es definitivo", async () => {
    h.loToma.mockReturnValue(false);
    h.reserva.mockReturnValue(false);
    const e = cupo();
    h.drawOnChain.mockRejectedValue(e);
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, ...reloj() })).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------- lo que pasa cuando el camino de siempre no termina bien */

/**
 * Lo que anota quien manda (`anotarEntrega` en `envio-sdk.ts`): si la transacción pudo llegar a la red. Acá `drawOnChain` es
 * de mentira, así que cada error lleva lo que le pondría el envío de verdad (lo prueban `anchor.test.ts` y
 * `envio-portero.test.ts`).
 */
const entregado = <E extends Error>(e: E, valor: boolean): E => anotarEntrega(e, valor);
/** La puerta del premio de `usdc-cuenta.ts`, por su forma: corta antes de firmar, así que no se entregó nada. */
const puerta = (que: "puede-guardar" | "no-se-sabe" = "puede-guardar"): Error =>
  entregado(Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que }), false);
/** Mandada y sin saber cómo terminó: pudo llegar. */
const sinConfirmar = (txHash?: string): Error => entregado(Object.assign(new Error("sin-confirmar"), txHash ? { txHash } : {}), true);
/** Las claves como las da la aplicación: la puerta cerrada y el no del portero no se reintentan, la puerta que no supo sí, y lo demás es la red. */
const comoLaAplicacion = (e: unknown): string => {
  const x = (e ?? {}) as { name?: string; que?: string; message?: string };
  if (x.name === "PremioGuardado") return x.que === "puede-guardar" ? "premioGuardado" : "premioSinSaber";
  if (x.name === "ErrorPortero") return "porteroCerrado";
  if (x.message === "sin-confirmar") return "unconfirmed";
  return "rpcDown";
};
type Pasos = (s: string, d?: string) => void;
/** Un intento que firma y manda la transacción y después falla con `e`: los pasos solos no dicen si quedó algo en el aire. */
const mandaYFalla = (e: unknown) => async (_id: bigint, _f: unknown, alPaso: Pasos): Promise<never> => {
  alPaso("simulating");
  alPaso("signing");
  alPaso("sending", HASH);
  throw e;
};
/** Un intento que llega a pedir la firma y falla ahí. */
const firmaYFalla = (e: unknown) => async (_id: bigint, _f: unknown, alPaso: Pasos): Promise<never> => {
  alPaso("simulating");
  alPaso("signing");
  throw e;
};
/** Un intento que falla antes de pedir la firma (la simulación, la cuenta). */
const fallaAntes = (e: unknown) => async (_id: bigint, _f: unknown, alPaso: Pasos): Promise<never> => {
  alPaso("simulating");
  throw e;
};
const noDelPortero = (motivo: string, estado: number): Error => Object.assign(new Error(`portero-${motivo}`), { name: "ErrorPortero", motivo, estado, que: "sorteos" });

describe("la marca: solo si el envío dice que pudo quedar algo en el aire", () => {
  beforeEach(() => h.clave.mockImplementation(comoLaAplicacion));

  it("un fallo de red después de mandar (pudo llegar): el sorteo queda marcado y los pasos llegan a la pantalla", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(mandaYFalla(sinConfirmar(HASH)));
    const alPaso = vi.fn();
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, alPaso });
    expect(fin.estado).toBe("fallo");
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    expect(await marcado()).toBe(true);
    expect(alPaso).toHaveBeenCalledWith("sending", HASH);
  });

  it("la marca queda escrita apenas falla el intento que pudo dejar algo, mientras la grabación todavía espera", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementationOnce(mandaYFalla(sinConfirmar(HASH))).mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { estaMarcado, claveDe } = await import("./marca-del-camino");
    const marcasAlEsperar: boolean[] = [];
    const dormir = async (): Promise<void> => void marcasAlEsperar.push(estaMarcado(claveDe(7n), base.ahora()));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo({ ...base, dormir })).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    // La primera espera, la de antes del segundo intento, ya la encuentra escrita.
    expect(marcasAlEsperar[0]).toBe(true);
  });

  it("la marca ya está escrita mientras el envío está en vuelo, antes de que vuelva; un intento que todavía no mandó no marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    let soltar: (v: { winners: number[]; randomness: string; txHash: string }) => void = () => undefined;
    const enVuelo = new Promise<{ winners: number[]; randomness: string; txHash: string }>((r) => (soltar = r));
    const { estaMarcado, claveDe } = await import("./marca-del-camino");
    const antes: boolean[] = [];
    h.drawOnChain.mockImplementation(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
      alPaso("simulating");
      alPaso("signing");
      // Hasta acá no salió nada: sin marca.
      antes.push(estaMarcado(claveDe(7n), base.ahora()));
      alPaso("sending", HASH);
      // Ya salió y todavía no volvió: la marca está.
      antes.push(estaMarcado(claveDe(7n), base.ahora()));
      return enVuelo;
    });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const grabando = grabarElSorteo(base);
    await vi.waitFor(() => expect(antes).toHaveLength(2));
    expect(antes).toEqual([false, true]);
    expect(estaMarcado(claveDe(7n), base.ahora())).toBe(true);
    soltar({ ...GANADORES, txHash: HASH });
    expect(await grabando).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
  });

  it("con Pollar, que firma y manda sin avisar ningún paso, la ficha ya está puesta cuando arranca el envío, y un no definitivo la quita", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    const { estaMarcado, claveDe } = await import("./marca-del-camino");
    const alArrancar: boolean[] = [];
    h.drawOnChain.mockImplementation(async (_id: bigint, _f: unknown, _alPaso: Pasos, op: { alMandar?: () => void }) => {
      alArrancar.push(estaMarcado(claveDe(7n), base.ahora()));
      op.alMandar?.();
      alArrancar.push(estaMarcado(claveDe(7n), base.ahora()));
      throw entregado(noDelPortero("cupo-cuenta", 429), false);
    });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(alArrancar.slice(0, 2)).toEqual([false, true]);
    expect(estaMarcado(claveDe(7n), base.ahora())).toBe(false);
  });

  it("un intento que falla antes de llegar a mandar no deja marca, ni en el aire ni al fallar", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(fallaAntes(entregado(new Error("la red no contestó"), false)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(await marcado()).toBe(false);
  });

  it("el portero contesta 429 o 503 al recibir la transacción firmada: la ficha está mientras vuela y se quita al terminar, el sorteo no queda marcado", async () => {
    for (const estado of [429, 503]) {
      vi.resetModules();
      h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
      const { estaMarcado, claveDe } = await import("./marca-del-camino");
      const durante: boolean[] = [];
      h.drawOnChain.mockImplementation(async (_id: bigint, _f: unknown, alPaso: Pasos) => {
        alPaso("simulating");
        alPaso("signing");
        alPaso("sending", HASH);
        durante.push(estaMarcado(claveDe(7n), base.ahora()));
        throw entregado(noDelPortero("cupo-cuenta", estado), false);
      });
      const { grabarElSorteo } = await import("./grabar-sorteo");
      expect((await grabarElSorteo(base)).estado).toBe("fallo");
      expect(durante[0]).toBe(true);
      expect(estaMarcado(claveDe(7n), base.ahora())).toBe(false);
    }
  });

  it("la persona canceló la firma: no se mandó nada, no se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(firmaYFalla(entregado(new Error("User declined access"), false)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(await marcado()).toBe(false);
  });

  it("un error sin el dato de la entrega cuenta como que pudo llegar: se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(firmaYFalla(new Error("el proveedor no contestó")));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(await marcado()).toBe(true);
  });

  it("un no del portero con un envío anterior cortado (pudo llegar): se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(mandaYFalla(entregado(noDelPortero("cupo-cuenta", 429), true)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(await marcado()).toBe(true);
  });

  it("la puerta del premio cortó antes de firmar: no se marca y el servicio sigue para este sorteo", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    const e = puerta();
    h.drawOnChain.mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(await marcado()).toBe(false);
  });

  it("el camino de siempre no llegó a pedir la firma (la simulación): no se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(async () => {
      throw entregado(new Error("la red no contestó"), false);
    });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    expect(await marcado()).toBe(false);
  });

  it("basta un intento que pudo llegar entre varios que no: se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain
      .mockImplementationOnce(mandaYFalla(sinConfirmar(HASH)))
      .mockImplementation(fallaAntes(entregado(new Error("la red no contestó"), false)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    // El primer intento dejó su ficha y los otros, que no mandaron nada, no la quitan.
    expect(await marcado()).toBe(true);
  });

  it("también cuando esta vez no se le preguntó al servicio: si pudo llegar y no terminó bien, se marca", async () => {
    h.loToma.mockReturnValue(false);
    h.drawOnChain.mockImplementation(mandaYFalla(sinConfirmar(HASH)));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect((await grabarElSorteo(base)).estado).toBe("fallo");
    expect(h.sortearPorElServicio).not.toHaveBeenCalled();
    expect(await marcado()).toBe(true);
  });

  it("si termina bien sin que ningún intento dejara algo en el aire, no se marca", async () => {
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementationOnce(fallaAntes(entregado(new Error("la red no contestó"), false))).mockResolvedValue({ ...GANADORES, txHash: HASH });
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(await marcado()).toBe(false);
  });
});

describe("el servicio ocupado y la puerta del premio: se le vuelve a pedir una vez", () => {
  beforeEach(() => h.clave.mockImplementation(comoLaAplicacion));
  const OCUPADO = { estado: "camino-de-hoy", ocupado: true };

  /** El reloj de la prueba corre solo con lo que se duerme y con lo que tarda el camino de siempre. */
  function reloj(): { ahora: () => number; dormir: (ms: number) => Promise<void>; pasar: (ms: number) => void } {
    let t = (roundTime(R) + 60) * 1000;
    return { ahora: () => t, dormir: async (ms) => void (t += ms), pasar: (ms) => void (t += ms) };
  }

  it("con tiempo: el segundo pedido lleva la entrada del primero y, si el sorteo queda, se comparan los ganadores", async () => {
    const r = reloj();
    const entrada = r.ahora();
    h.sortearPorElServicio.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce({ estado: "listo", valor: { ...GANADORES, txHash: HASH }, yaEstaba: false });
    h.drawOnChain.mockImplementation(async (id: bigint, f: unknown, alPaso: Pasos) => {
      r.pasar(7_000);
      return firmaYFalla(puerta())(id, f, alPaso);
    });
    const alPaso = vi.fn();
    const { grabarElSorteo } = await import("./grabar-sorteo");
    const fin = await grabarElSorteo({ ...base, ...r, alPaso });
    expect(fin).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(2);
    const primero = h.sortearPorElServicio.mock.calls[0]?.[0] as Record<string, unknown>;
    const segundo = h.sortearPorElServicio.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(primero.inicioMs).toBeUndefined();
    expect(segundo).toMatchObject({ raffleId: 7n, firma96: `96:${"ab".repeat(48)}`, alPaso, ahora: r.ahora, dormir: r.dormir, inicioMs: entrada });
    expect(await marcado()).toBe(false);
  });

  it("con ganadores distintos de los que vio la sala, no coincide", async () => {
    h.sortearPorElServicio.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce({ estado: "listo", valor: { winners: [4, 3, 11], randomness: "00ff", txHash: HASH }, yaEstaba: false });
    h.drawOnChain.mockImplementation(firmaYFalla(puerta()));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "no-coincide", esperados: [4, 11, 3], grabados: [4, 3, 11] });
  });

  it.each<[string, unknown]>([
    ["otra vez ocupado", OCUPADO],
    ["sin tiempo para otro pedido en el minuto de la sala", { estado: "camino-de-hoy" }],
    ["un no del servicio", { estado: "error", error: Object.assign(new Error("portero-cupo-cuenta"), { name: "ErrorPortero", motivo: "cupo-cuenta", estado: 429, que: "sorteos" }) }],
  ])("%s: queda el error de la puerta, que es lo que pasó", async (_n, segundo) => {
    const e = puerta();
    h.sortearPorElServicio.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce(segundo);
    h.drawOnChain.mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(2);
    expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    expect(await marcado()).toBe(false);
  });

  it("si el servicio pudo mandarlo y no se sabe cómo terminó, se dice eso: el error de la puerta ya no sería verdad", async () => {
    const duda = sinConfirmar(HASH);
    h.sortearPorElServicio.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce({ estado: "error", error: duda });
    h.drawOnChain.mockImplementation(firmaYFalla(puerta()));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: duda });
    expect(await marcado()).toBe(false);
  });

  it("con un envío anterior que puede seguir vivo no se le vuelve a pedir, y el sorteo queda marcado", async () => {
    const e = puerta();
    h.sortearPorElServicio.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementationOnce(mandaYFalla(sinConfirmar(HASH))).mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(2);
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
    expect(await marcado()).toBe(true);
  });

  it("un primer intento que mandó y la red rechazó al recibir (nada quedó) no impide pedirle otra vez al servicio cuando la puerta frena el siguiente", async () => {
    const e = puerta();
    h.sortearPorElServicio.mockResolvedValueOnce(OCUPADO).mockResolvedValueOnce({ estado: "listo", valor: { ...GANADORES, txHash: HASH }, yaEstaba: false });
    h.drawOnChain.mockImplementationOnce(mandaYFalla(entregado(new Error("tx-bad-seq"), false))).mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "guardado", txHash: HASH, yaEstaba: false });
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(2);
  });

  it("sin el ocupado no se le vuelve a pedir: el servicio ya dijo que no por otra razón", async () => {
    const e = puerta();
    h.sortearPorElServicio.mockResolvedValue({ estado: "camino-de-hoy" });
    h.drawOnChain.mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
  });

  it("con la puerta que no pudo mirar la cuenta no se le vuelve a pedir: es pasajera y el botón Guardar sigue", async () => {
    const e = puerta("no-se-sabe");
    h.sortearPorElServicio.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.drawOnChain).toHaveBeenCalledTimes(5);
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
    expect(await marcado()).toBe(false);
  });

  it("si mientras tanto el servicio quedó de lado en la pestaña, no se le vuelve a pedir", async () => {
    const e = puerta();
    h.loToma.mockReturnValueOnce(true).mockReturnValue(false);
    h.sortearPorElServicio.mockResolvedValue(OCUPADO);
    h.drawOnChain.mockImplementation(firmaYFalla(e));
    const { grabarElSorteo } = await import("./grabar-sorteo");
    expect(await grabarElSorteo(base)).toEqual({ estado: "fallo", error: e });
    expect(h.sortearPorElServicio).toHaveBeenCalledTimes(1);
  });
});
