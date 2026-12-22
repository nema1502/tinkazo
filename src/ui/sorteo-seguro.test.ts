import { describe, expect, it, vi } from "vitest";
import { errorKey } from "../stellar/errores";
import { ErrorPortero, errorDeRespuesta } from "../stellar/patrocinador";
import { ESPERAS_DEL_SORTEO_MS, PRESUPUESTO_DEL_SORTEO_MS, PRESUPUESTO_MINIMO_DEL_SORTEO_MS, SORTEO_REINTENTABLE, avisoDelReintento, sorteoReintentable, sortearConReintentos } from "./sorteo-seguro";

/** Un reloj de mentira: `dormir` lo adelanta en el acto. */
function reloj() {
  let t = 0;
  return { ahora: () => t, dormir: vi.fn(async (ms: number) => void (t += ms)) };
}

const reintentable = (e: unknown): boolean => SORTEO_REINTENTABLE.has(errorKey(e, { enLinea: true }));
const GANADORES = { winners: [3, 1] };

describe("sortearConReintentos: el sorteo reintenta", () => {
  it("un corte de red: vuelve a probar solo y sale", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValueOnce(new TypeError("Load failed")).mockResolvedValue(GANADORES);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, ...r });
    expect(fin).toEqual({ ok: true, valor: GANADORES, yaEstaba: false });
    expect(intentar).toHaveBeenCalledTimes(2);
  });

  it("con espera creciente: 2, 4, 8 y 16 segundos", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, ...r });
    expect(fin.ok).toBe(false);
    expect(intentar).toHaveBeenCalledTimes(5);
    expect(r.dormir.mock.calls.map((c) => c[0])).toEqual([...ESPERAS_DEL_SORTEO_MS]);
  });

  it("con lo ya gastado en otro camino, deja de esperar antes: se descuenta del presupuesto", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, yaGastadoMs: 90_000 - 25_000, ...r });
    expect(fin.ok).toBe(false);
    // 2, 4 y 8 segundos caben en 25, los 16 siguientes ya no.
    expect(intentar).toHaveBeenCalledTimes(4);
    expect(r.dormir.mock.calls.map((c) => c[0])).toEqual([2000, 4000, 8000]);
  });

  it("con todo el presupuesto gastado en otro camino, le queda un mínimo para reintentar", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, yaGastadoMs: 200_000, ...r });
    expect(fin.ok).toBe(false);
    // Con 20 segundos de mínimo caben las esperas de 2, 4 y 8: un fallo de la red no deja un solo intento.
    expect(intentar).toHaveBeenCalledTimes(4);
    expect(r.dormir.mock.calls.map((c) => c[0])).toEqual([2000, 4000, 8000]);
    expect(PRESUPUESTO_MINIMO_DEL_SORTEO_MS).toBe(20_000);
  });

  it("la red ocupada, la ronda que la cadena todavía no ve y lo que no se sabe también se reintentan", async () => {
    for (const error of [new Error("Sending the transaction to the network failed!\n{\"status\": \"TRY_AGAIN_LATER\"}"), new Error("Transaction simulation failed: \"HostError: Error(Contract, #7)\""), new Error("tx-FAILED"), new Error("sin-confirmar"), { code: -32603, message: "internal error" }]) {
      const r = reloj();
      const intentar = vi.fn().mockRejectedValueOnce(error).mockResolvedValue(GANADORES);
      expect((await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, ...r })).ok).toBe(true);
    }
  });

  it("antes de reintentar mira si ya quedó registrado: un intento cortado que sí entró no se manda de nuevo", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValue(new TypeError("Load failed"));
    const yaEsta = vi.fn().mockResolvedValue(GANADORES);
    const fin = await sortearConReintentos({ intentar, yaEsta, reintentable, ...r });
    expect(fin).toEqual({ ok: true, valor: GANADORES, yaEstaba: true });
    expect(intentar).toHaveBeenCalledTimes(1);
  });

  it("si mirar también falla (sin red), sigue reintentando: el botón no se traba", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValueOnce(new TypeError("Load failed")).mockResolvedValue(GANADORES);
    const yaEsta = vi.fn().mockRejectedValue(new TypeError("Load failed"));
    expect((await sortearConReintentos({ intentar, yaEsta, reintentable, ...r })).ok).toBe(true);
  });

  it.each([
    ["la persona canceló en Freighter", new Error("wallet-rejected", { cause: { code: -4, message: "The user rejected this request." } })],
    ["sin saldo", new Error("txInsufficientBalance")],
    ["la cuenta de Pollar no está lista", new Error("account-not-ready")],
    ["el contrato no encuentra el sorteo", new Error("HostError: Error(Contract, #1)")],
    ["el contrato no acepta la prueba de la ronda", new Error("HostError: Error(Contract, #8)")],
  ])("no reintenta lo que no se arregla esperando: %s", async (_nombre, error) => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValue(error);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, ...r });
    expect(fin).toEqual({ ok: false, error });
    expect(intentar).toHaveBeenCalledTimes(1);
  });

  it("no espera más de 90 segundos en total: la sala está mirando", async () => {
    expect(PRESUPUESTO_DEL_SORTEO_MS).toBe(90_000);
    let t = 0;
    const empezo: number[] = [];
    const intentar = vi.fn(async () => {
      empezo.push(t);
      t += 25_000; // cada intento tarda en rendirse
      throw new TypeError("Load failed");
    });
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, ahora: () => t, dormir: async (ms) => void (t += ms) });
    expect(fin.ok).toBe(false);
    expect(intentar.mock.calls.length).toBeLessThan(5);
    expect(t).toBeLessThanOrEqual(90_000 + 25_000);
    // Ningún intento empieza pasados los 90 segundos desde el primero: es el tope que el sorteo por el servicio también respeta.
    expect(Math.max(...empezo) - (empezo[0] as number)).toBeLessThanOrEqual(PRESUPUESTO_DEL_SORTEO_MS);
  });

  it("avisa cada reintento con su número, para la línea de estado", async () => {
    const r = reloj();
    const avisos: [number, number][] = [];
    const intentar = vi.fn().mockRejectedValueOnce(new TypeError("Load failed")).mockRejectedValueOnce(new Error("tx-FAILED")).mockResolvedValue(GANADORES);
    await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable, alReintentar: (i, n) => void avisos.push([i, n]), ...r });
    expect(avisos).toEqual([
      [2, 5],
      [3, 5],
    ]);
  });
});

describe("avisoDelReintento: la línea de la sala dice lo que pasó", () => {
  it.each([
    ["un corte en Safari", new TypeError("Load failed"), "drawTryRed"],
    ["un RPC caído", { code: -32603, message: "internal error" }, "drawTryRed"],
    ["un envío que no se pudo confirmar", new Error("sin-confirmar", { cause: new TypeError("Failed to fetch") }), "drawTryRed"],
    ["la red ocupada", new Error("tx-REJECTED tx_bad_seq"), "drawTryOcupada"],
    ["la red con demasiados pedidos", Object.assign(new Error("Request failed with status code 429"), { name: "AxiosError", response: { status: 429 } }), "drawTryOcupada"],
    ["la ronda que la cadena todavía no ve", new Error("HostError: Error(Contract, #7)"), "drawTry"],
    ["algo que no se conoce", new Error("tx-REJECTED tx_malformed"), "drawTryOtra"],
  ])("%s", (_nombre, error, aviso) => {
    expect(avisoDelReintento(errorKey(error, { enLinea: true }))).toBe(aviso);
  });

  it("cada aviso existe en es y en, con el número del intento y el total, sin tecnicismos", async () => {
    const { T } = await import("../i18n");
    for (const l of ["es", "en"] as const) {
      for (const k of ["drawTryRed", "drawTryOcupada", "drawTryOtra"]) {
        const texto = T[l][k];
        expect(typeof texto, `${l}: ${k}`).toBe("string");
        expect(texto as string).toContain("{i}");
        expect(texto as string).toContain("{n}");
        expect(texto as string).not.toMatch(/\bhash|\bbytes?\b|\bfirmas?\b|drand|\bRPC\b|XDR|ledger/i);
      }
    }
  });
});

describe("la co-firma pendiente de Pollar no se reintenta", () => {
  it("el sorteo pide la firma una sola vez mientras la anterior puede seguir viva", async () => {
    const r = reloj();
    const signAndSubmit = vi.fn().mockRejectedValue(new Error("pollar-pending"));
    const fin = await sortearConReintentos({ intentar: signAndSubmit, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin.ok).toBe(false);
    expect(signAndSubmit).toHaveBeenCalledTimes(1);
    expect(r.dormir).not.toHaveBeenCalled();
  });

  it.each(["SDK_COSIGN_REJECTED", "SDK_COSIGN_VERIFICATION_FAILED"])("%s tampoco: repetir no cambia nada y cada intento pediría otra aprobación", async (codigo) => {
    const r = reloj();
    const error = new Error(`co-sign request rejected · ${codigo}`);
    expect(sorteoReintentable(error)).toBe(false);
    const signAndSubmit = vi.fn().mockRejectedValue(error);
    const fin = await sortearConReintentos({ intentar: signAndSubmit, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin.ok).toBe(false);
    expect(signAndSubmit).toHaveBeenCalledTimes(1);
    expect(r.dormir).not.toHaveBeenCalled();
  });

  it("también con el error envuelto, y lo demás sin confirmar sigue reintentándose", () => {
    expect(sorteoReintentable(new Error("tx", { cause: new Error("pollar-pending") }))).toBe(false);
    expect(sorteoReintentable(new Error("sin-confirmar", { cause: new TypeError("Failed to fetch") }))).toBe(true);
    expect(sorteoReintentable(new Error("envio-lento"))).toBe(true);
    expect(sorteoReintentable(new TypeError("Load failed"))).toBe(true);
  });
});

describe("la puerta del premio y el sorteo", () => {
  const premio = (que: "puede-guardar" | "no-se-sabe"): Error => Object.assign(new Error(que === "puede-guardar" ? "premio-guardado" : "premio-sin-saber"), { name: "PremioGuardado", que });

  it("una cuenta que puede guardar dinero no se reintenta; una lectura que no se pudo hacer sí", () => {
    expect(sorteoReintentable(premio("puede-guardar"))).toBe(false);
    expect(sorteoReintentable(premio("no-se-sabe"))).toBe(true);
    expect(SORTEO_REINTENTABLE.has("premioGuardado")).toBe(false);
    expect(SORTEO_REINTENTABLE.has("premioGuardadoSorteo")).toBe(false);
    expect(SORTEO_REINTENTABLE.has("premioSinSaber")).toBe(true);
  });

  it("puede-guardar: el sorteo pide la firma una sola vez y muestra el aviso, sin esperas ni reintentos", async () => {
    const r = reloj();
    const error = premio("puede-guardar");
    const intentar = vi.fn().mockRejectedValue(error);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin).toEqual({ ok: false, error });
    expect(intentar).toHaveBeenCalledTimes(1);
    expect(r.dormir).not.toHaveBeenCalled();
  });

  it("no-se-sabe: la lectura que falló se vuelve a pedir, y si la segunda sale, el sorteo se guarda", async () => {
    const r = reloj();
    const intentar = vi.fn().mockRejectedValueOnce(premio("no-se-sabe")).mockResolvedValue(GANADORES);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin).toEqual({ ok: true, valor: GANADORES, yaEstaba: false });
    expect(intentar).toHaveBeenCalledTimes(2);
    expect(r.dormir.mock.calls.map((c) => c[0])).toEqual([ESPERAS_DEL_SORTEO_MS[0]]);
  });

  it("no-se-sabe de punta a punta: si la red no deja saberlo en ningún intento, sale el error con sus esperas de siempre", async () => {
    const r = reloj();
    const error = premio("no-se-sabe");
    const intentar = vi.fn().mockRejectedValue(error);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin).toEqual({ ok: false, error });
    expect(intentar).toHaveBeenCalledTimes(5);
  });

  it("una cuenta que pasa de no-se-sabe a puede-guardar corta ahí", async () => {
    const r = reloj();
    const error = premio("puede-guardar");
    const intentar = vi.fn().mockRejectedValueOnce(premio("no-se-sabe")).mockRejectedValue(error);
    const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
    expect(fin).toEqual({ ok: false, error });
    expect(intentar).toHaveBeenCalledTimes(2);
  });

  it("el aviso del reintento es el de siempre para lo que no se sabe", () => {
    expect(avisoDelReintento("premioSinSaber")).toBe("drawTryOtra");
  });
});

describe("el portero no cubre lo que cuesta guardarlo (la red de prueba llena)", () => {
  const caros = () => [errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "simulacion" }), errorDeRespuesta(400, { motivo: "fee-alta", detalle: "simulacion" })];

  it("no se reintenta: la salida de pagar con la cuenta aparece con el primer no, sin esperas", async () => {
    for (const error of caros()) {
      const r = reloj();
      const intentar = vi.fn().mockRejectedValue(error);
      const fin = await sortearConReintentos({ intentar, yaEsta: async () => null, reintentable: sorteoReintentable, ...r });
      expect(fin).toEqual({ ok: false, error });
      expect(intentar).toHaveBeenCalledTimes(1);
      expect(r.dormir).not.toHaveBeenCalled();
    }
  });

  it("lo que se arregla armando de nuevo se sigue reintentando", () => {
    expect(sorteoReintentable(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "inclusion" }))).toBe(true);
    expect(sorteoReintentable(errorDeRespuesta(400, { motivo: "no-permitida", razon: "fee-alta", detalle: "total" }))).toBe(true);
  });
});

describe("el tope de sorteos del mes", () => {
  it("no se reintenta solo: sin reserva del servicio es un no definitivo", () => {
    expect(sorteoReintentable(new ErrorPortero("cupo-cuenta", 429, { que: "sorteos" }))).toBe(false);
  });
});
