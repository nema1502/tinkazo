import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roundAt, roundTime } from "../protocol/quicknet";
import { margenDelPrimerIntento, rondasDesde, sellarSinDuplicar } from "../ui/sello-seguro";
import { ahoraEnLaRed, anotarLaHora, conocerLaHora, correccionDelReloj, desfaseConocido, desfaseDelNumero, laHoraEstaAlDia, olvidarLaHora, seSabeLaHora, simularConLaHora } from "./hora-de-la-red";

/**
 * La hora de la red con el reloj del aparato corrido, en los dos sentidos. La hora de verdad es fija y el aparato dice
 * otra: lo que se mide es a cuántos segundos de la hora de verdad nace la ronda, que es lo que mira el contrato.
 */

/** La hora de verdad de estas pruebas, en segundos. */
const VERDAD = 1_797_000_000;
const MIN = 60;
const HORA = 3600;
const ANIO = 365 * 24 * HORA;
/** Lo que pide el contrato entre el ledger y la ronda. */
const PIDE_EL_CONTRATO_S = 30;

/** Cuánto corre el aparato: negativo, atrasado. */
let corrido = 0;
const elAparatoVa = (s: number): void => {
  corrido = s;
  vi.setSystemTime((VERDAD + s) * 1000);
};
/** Lo que contesta el número público: la corrección justa, con el segundo y medio que puede errar. */
const numero = (): Promise<number> => Promise.resolve(Math.abs(corrido) > 4.5 ? -corrido + 1.5 : 0);
const sinNumero = (): Promise<number> => Promise.resolve(0);

beforeEach(() => {
  vi.useFakeTimers();
  olvidarLaHora();
  elAparatoVa(0);
});
afterEach(() => {
  vi.useRealTimers();
  olvidarLaHora();
});

const CORRIDOS: [string, number][] = [
  ["20 segundos", 20],
  ["5 minutos", 5 * MIN],
  ["3 horas", 3 * HORA],
  ["2 años", 2 * ANIO],
];

describe("un reloj sano sigue igual", () => {
  it.each([0, 5, -5, 9, -9])("corrido %i segundos: ni un segundo más ni uno menos", async (s) => {
    for (const edad of [0, 3, 6]) {
      olvidarLaHora();
      elAparatoVa(s);
      await anotarLaHora(VERDAD - edad, { numero: () => Promise.reject(new Error("no se pregunta")) });
      expect(correccionDelReloj()).toBe(0);
      expect(seSabeLaHora()).toBe(true);
      const delAparato = rondasDesde(45, () => VERDAD + s)();
      expect(rondasDesde(45)()).toEqual(delAparato);
    }
  });

  it("con un servicio que se quedó 40 segundos atrás no se corrige: le quitaría margen al sello", async () => {
    await anotarLaHora(VERDAD - 40, { numero });
    expect(correccionDelReloj()).toBe(0);
    expect(roundTime(rondasDesde(45)().round) - VERDAD).toBeGreaterThanOrEqual(45);
  });

  it("no pregunta la hora del número si el ledger coincide", async () => {
    const pregunta = vi.fn(numero);
    await anotarLaHora(VERDAD - 4, { numero: pregunta });
    expect(pregunta).not.toHaveBeenCalled();
  });
});

describe.each(CORRIDOS)("el aparato corrido %s", (_, s) => {
  it.each([45, 65])("atrasado, con %i s de margen la ronda nace a tiempo para el contrato y sin espera de más", async (margen) => {
    for (const edad of [0, 3, 6]) {
      olvidarLaHora();
      elAparatoVa(-s);
      await anotarLaHora(VERDAD - edad, { numero });
      const { round, ts } = rondasDesde(margen)();
      const falta = roundTime(round) - VERDAD;
      expect(falta).toBeGreaterThan(margen - 7);
      expect(falta).toBeLessThan(margen + 9);
      expect(Math.abs(ts - VERDAD)).toBeLessThan(7);
    }
  });

  it("atrasado y sin la hora del número, alcanza con la del ledger", async () => {
    elAparatoVa(-s);
    await anotarLaHora(VERDAD - 2, { numero: sinNumero });
    expect(roundTime(rondasDesde(45)().round) - VERDAD).toBeGreaterThan(PIDE_EL_CONTRATO_S + 8);
  });

  it("adelantado, la espera es la de siempre y no la de la diferencia", async () => {
    elAparatoVa(s);
    await anotarLaHora(VERDAD - 4, { numero });
    const falta = roundTime(rondasDesde(45)().round) - VERDAD;
    expect(falta).toBeGreaterThan(PIDE_EL_CONTRATO_S + 8);
    expect(falta).toBeLessThan(45 + 9);
  });

  it("adelantado y sin quien lo confirme, no se corrige: puede ser el servicio el que se quedó atrás", async () => {
    elAparatoVa(s);
    await anotarLaHora(VERDAD - 4, { numero: sinNumero });
    expect(correccionDelReloj()).toBe(0);
  });

  it("atrasado, el sello entra en el primer intento", async () => {
    elAparatoVa(-s);
    await anotarLaHora(VERDAD - 4, { numero });
    const rondaNueva = rondasDesde(margenDelPrimerIntento(45, { conPortero: false, paraAprobar: 0 }));
    const sellar = vi.fn(async (round: number) => {
      // El ledger cierra 8 segundos después: la regla del contrato.
      if (roundTime(round) < VERDAD + 8 + PIDE_EL_CONTRATO_S) throw new Error("HostError: Error(Contract, #5)");
      return { raffleId: 1n, txHash: "tx" };
    });
    await sellarSinDuplicar(rondaNueva(), {
      sellar,
      resolver: async () => ({ estado: "no-entro" as const }),
      rondaNueva,
      sinGrabar: () => true,
      guardarPendiente: () => undefined,
      dormir: async () => undefined,
    });
    expect(sellar).toHaveBeenCalledTimes(1);
  });
});

describe("cuándo vale la medida", () => {
  it("sigue valiendo mientras el tiempo pasa", async () => {
    elAparatoVa(-300);
    await anotarLaHora(VERDAD - 3, { numero });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(Math.abs(ahoraEnLaRed() - (VERDAD + 120))).toBeLessThan(3);
  });

  it("si el reloj se corrige solo después de medir, no se suma la diferencia de antes", async () => {
    elAparatoVa(-300);
    await anotarLaHora(VERDAD - 3, { numero });
    elAparatoVa(0);
    expect(desfaseConocido()).toBeNull();
    expect(correccionDelReloj()).toBe(0);
  });

  it("algo que no es una hora no mide nada", async () => {
    for (const x of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) await anotarLaHora(x);
    expect(seSabeLaHora()).toBe(false);
  });

  it("la hora del número que no contesta no deja el sello esperando", async () => {
    elAparatoVa(300);
    const fin = anotarLaHora(VERDAD - 3, { numero: () => new Promise(() => undefined) });
    await vi.advanceTimersByTimeAsync(4_000);
    await fin;
    expect(correccionDelReloj()).toBe(0);
  });

  it("sin cuenta y con el reloj sano, el número se pregunta una sola vez: el toque siguiente no lo espera (#576)", async () => {
    const preguntado = vi.fn(numero);
    await conocerLaHora({ numero: preguntado });
    await conocerLaHora({ numero: preguntado });
    expect(preguntado).toHaveBeenCalledTimes(1);
    // Lo sano no cuenta como hora medida: el sello de muestra sigue sin culpar a la red por un reloj que nadie midió.
    expect(seSabeLaHora()).toBe(false);
  });

  it("sin cuenta, si el número no contestó, se le vuelve a preguntar", async () => {
    const colgado = vi.fn((): Promise<number> => Promise.reject(new Error("sin red")));
    await conocerLaHora({ numero: colgado });
    await conocerLaHora({ numero: colgado });
    expect(colgado).toHaveBeenCalledTimes(2);
  });

  it("la hora está al día solo si el número contestó y el reloj no saltó después: así el toque sabe si le hace falta preguntar", async () => {
    expect(laHoraEstaAlDia()).toBe(false);
    const fin = conocerLaHora({ numero: () => new Promise<number>(() => undefined) });
    await vi.advanceTimersByTimeAsync(4_000);
    await fin;
    // No contestó a tiempo: sigue la hora del aparato, pero no está al día.
    expect(laHoraEstaAlDia()).toBe(false);
    await conocerLaHora({ numero });
    expect(laHoraEstaAlDia()).toBe(true);
    elAparatoVa(3 * HORA);
    expect(laHoraEstaAlDia()).toBe(false);
  });

  it("sin cuenta, si el reloj salta después de que el número lo dio por sano, se pregunta de nuevo", async () => {
    const preguntado = vi.fn(numero);
    await conocerLaHora({ numero: preguntado });
    elAparatoVa(3 * HORA);
    await conocerLaHora({ numero: preguntado });
    expect(preguntado).toHaveBeenCalledTimes(2);
    expect(Math.abs(ahoraEnLaRed() - VERDAD)).toBeLessThan(3);
  });

  it("sin cuenta, la hora sale del número; con el reloj sano no anota nada", async () => {
    await conocerLaHora({ numero });
    expect(correccionDelReloj()).toBe(0);
    elAparatoVa(3 * HORA);
    await conocerLaHora({ numero });
    expect(Math.abs(ahoraEnLaRed() - VERDAD)).toBeLessThan(3);
  });
});

describe("la hora del número público más nuevo", () => {
  const contesta = (ronda: number): Response => ({ ok: true, json: async () => ({ round: ronda }) }) as unknown as Response;
  const cloudflare = (u: unknown): boolean => String(u).includes("cloudflare");

  it("vale el primero que contesta: un servicio colgado no gasta el plazo", async () => {
    elAparatoVa(3 * HORA);
    const d = await desfaseDelNumero((async (u: string) => (cloudflare(u) ? contesta(roundAt(VERDAD)) : new Promise(() => undefined))) as unknown as typeof fetch);
    expect(Math.abs(d + 3 * HORA)).toBeLessThanOrEqual(3);
  });

  it("si uno falla, espera al otro, y con el reloj bien da cero", async () => {
    const d = await desfaseDelNumero((async (u: string) => {
      if (cloudflare(u)) throw new TypeError("Failed to fetch");
      return contesta(roundAt(VERDAD));
    }) as unknown as typeof fetch);
    expect(d).toBe(0);
  });

  it("si ninguno sirve, no inventa una hora", async () => {
    await expect(desfaseDelNumero((async (u: string) => (cloudflare(u) ? ({ ok: false } as Response) : contesta(Number.NaN))) as unknown as typeof fetch)).rejects.toThrow();
  });
});

describe("el sello de muestra del chequeo con el reloj corrido", () => {
  const BIEN = { minResourceFee: 64_099, restaurar: false };
  /** El contrato: la ronda de la muestra va cinco minutos adelante de la hora con la que se armó. */
  const simular = vi.fn(async (muestra: string): Promise<{ minResourceFee: number; restaurar: boolean; error?: string }> => {
    const ronda = Number(muestra) + 300;
    if (ronda < VERDAD + PIDE_EL_CONTRATO_S) return { minResourceFee: 0, restaurar: false, error: "HostError: Error(Contract, #5)" };
    if (ronda > VERDAD + 30 * 24 * HORA) return { minResourceFee: 0, restaurar: false, error: "HostError: Error(Contract, #6)" };
    return BIEN;
  });
  const armar = async (ahoraS: number): Promise<string> => String(ahoraS);
  beforeEach(() => simular.mockClear());

  it.each([0, 5, -5, -20, 20, 3 * HORA])("corrido %i segundos, la primera muestra alcanza", async (s) => {
    elAparatoVa(s);
    expect(await simularConLaHora(await armar(VERDAD + s), { armar, simular, horaLeida: anotarLaHora(VERDAD - 3, { numero }) })).toEqual(BIEN);
    expect(simular).toHaveBeenCalledTimes(1);
  });

  it.each([-5 * MIN, -3 * HORA, -2 * ANIO, 2 * ANIO])("corrido %i segundos, se arma otra con la hora de la red", async (s) => {
    elAparatoVa(s);
    expect(await simularConLaHora(await armar(VERDAD + s), { armar, simular, horaLeida: anotarLaHora(VERDAD - 3, { numero }) })).toEqual(BIEN);
    expect(simular).toHaveBeenCalledTimes(2);
  });

  it("si la hora no se pudo leer, la muestra no dice que la red no deja sellar", async () => {
    elAparatoVa(-5 * MIN);
    const r = await simularConLaHora(await armar(VERDAD - 5 * MIN), { armar, simular, horaLeida: Promise.resolve() });
    expect(r.error).toBeUndefined();
    expect(seSabeLaHora()).toBe(false);
  });

  it("un rechazo que no es de la hora sale tal cual", async () => {
    const error = { minResourceFee: 0, restaurar: false, error: "HostError: Error(Contract, #12)" };
    simular.mockResolvedValueOnce(error);
    expect(await simularConLaHora("0", { armar, simular, horaLeida: Promise.resolve() })).toEqual(error);
  });

  it("con la hora bien y la ronda igual rechazada, el problema es de la red y se dice", async () => {
    const error = { minResourceFee: 0, restaurar: false, error: "HostError: Error(Contract, #5)" };
    simular.mockResolvedValueOnce(error);
    expect(await simularConLaHora("0", { armar, simular, horaLeida: anotarLaHora(VERDAD - 3, { numero }) })).toEqual(error);
  });
});
