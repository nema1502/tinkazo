import { afterEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import {
  COSTO_SUPUESTO_XLM,
  ENTRE_RECARGAS_MS,
  PAUSA_TRAS_FALLO_MS,
  RESERVA_BASE_XLM,
  TOPE_DE_LA_RECARGA_MS,
  asegurarSaldo,
  crearRecargador,
  saldoParaSellarYGrabar,
  sinSaldoParaGrabar,
} from "./saldo-de-prueba";

/** El saldo de Prueba antes del toque (#625): cuánto hace falta, cuándo se carga y qué queda del diagnóstico. */

const diag = (o: Partial<Diagnostico> = {}): Diagnostico => ({
  nivel: "rojo",
  caso: "sin-saldo",
  casos: [{ caso: "sin-saldo", nivel: "rojo" }],
  red: "testnet",
  rpc: null,
  pagador: "propio",
  costoXlm: 0.5,
  rojoXlm: 33,
  ms: 300,
  ledger: 1,
  protocolo: 30,
  inclusionP90: 100,
  saldoXlm: 0,
  restaurar: false,
  sinInternet: false,
  sinChequeo: false,
  motivo: "x",
  hora: 0,
  ...o,
});

const recarga = (o: { saldo?: number; recargar?: () => Promise<void>; llega?: boolean } = {}) => ({
  saldo: vi.fn(async () => o.saldo ?? 0),
  recargar: vi.fn(o.recargar ?? (async () => undefined)),
  esperarSaldo: vi.fn(async () => o.llega ?? true),
});

describe("saldoParaSellarYGrabar", () => {
  it("el sello, la grabación (que se cuenta como otro sello) y la reserva", () => {
    expect(saldoParaSellarYGrabar(0.5)).toBe(2 * 0.5 + RESERVA_BASE_XLM);
    expect(saldoParaSellarYGrabar(69)).toBe(139);
  });
  it("sin costo medido, el supuesto", () => {
    for (const c of [null, 0, -1, Number.NaN]) expect(saldoParaSellarYGrabar(c)).toBe(2 * COSTO_SUPUESTO_XLM + RESERVA_BASE_XLM);
  });
});

describe("asegurarSaldo", () => {
  it("con saldo que alcanza no carga nada", async () => {
    const r = recarga();
    expect(await asegurarSaldo(2, r, 2)).toBe("alcanza");
    expect(r.recargar).not.toHaveBeenCalled();
    expect(r.saldo).not.toHaveBeenCalled();
  });
  it("sin el saldo leído, lo pregunta", async () => {
    const r = recarga({ saldo: 10 });
    expect(await asegurarSaldo(2, r)).toBe("alcanza");
    expect(r.saldo).toHaveBeenCalledTimes(1);
  });
  it("con 0 XLM carga la cuenta y espera a ver el saldo", async () => {
    const r = recarga();
    expect(await asegurarSaldo(2, r, 0)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(r.esperarSaldo).toHaveBeenCalledWith(2);
  });
  it("si el grifo falla, o el saldo no llega, no se pudo", async () => {
    expect(await asegurarSaldo(2, recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) }), 0)).toBe("no-se-pudo");
    expect(await asegurarSaldo(2, recarga({ llega: false }), 0)).toBe("no-se-pudo");
  });
  it("si no se sabe el saldo, no toca nada", async () => {
    const r = recarga({ saldo: -1 });
    expect(await asegurarSaldo(2, r)).toBe("no-se-sabe");
    expect(r.recargar).not.toHaveBeenCalled();
  });
  it("una cuenta que todavía no existe (la está creando Pollar) no se carga, ni la que no se sabe si existe", async () => {
    for (const existe of [false, null]) {
      const r = { ...recarga(), existe: vi.fn(async () => existe) };
      expect(await asegurarSaldo(2, r, 0), String(existe)).toBe("no-se-sabe");
      expect(r.recargar).not.toHaveBeenCalled();
    }
    const r = { ...recarga(), existe: vi.fn(async () => true) };
    expect(await asegurarSaldo(2, r, 0)).toBe("recargada");
  });
});

describe("crearRecargador", () => {
  afterEach(() => void vi.useRealTimers());
  const CUENTA = "G-PRUEBA";

  it("una sola recarga en vuelo por cuenta", async () => {
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => 0 });
    const una = rec.pedir(CUENTA, 2, r, 0);
    expect(una).not.toBeNull();
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    expect(rec.enVuelo(CUENTA)).toBe(una);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    soltar();
    expect(await una).toBe("recargada");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    expect(rec.ultimo(CUENTA)).toBe("recargada");
  });

  it("después de un fallo espera la pausa antes de volver a pedirle al grifo", async () => {
    let ahora = 0;
    const r = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    const rec = crearRecargador({ ahora: () => ahora });
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("no-se-pudo");
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    ahora = PAUSA_TRAS_FALLO_MS - 1;
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("no-se-pudo");
    expect(r.recargar).toHaveBeenCalledTimes(2);
  });

  it("después de una que anduvo, no vuelve a mirar por un rato", async () => {
    let ahora = 0;
    const r = recarga();
    const rec = crearRecargador({ ahora: () => ahora });
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("recargada");
    ahora = ENTRE_RECARGAS_MS - 1;
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    ahora = ENTRE_RECARGAS_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).not.toBeNull();
  });

  it("un grifo que no contesta no la deja colgada: al tope, no se pudo, y se puede volver a pedir después de la pausa", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    const r = recarga({ recargar: () => new Promise<void>(() => undefined) });
    const rec = crearRecargador({ ahora: () => ahora });
    const una = rec.pedir(CUENTA, 2, r, 0);
    let fin: string | null = null;
    void una?.then((x) => (fin = x));
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS - 1);
    expect(fin).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fin).toBe("no-se-pudo");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).not.toBeNull();
  });

  it("las cuentas no se pisan", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ recargar: () => new Promise<void>(() => undefined) });
    expect(rec.pedir("A", 2, r, 0)).not.toBeNull();
    expect(rec.pedir("B", 2, r, 0)).not.toBeNull();
  });
});

describe("sinSaldoParaGrabar", () => {
  it("una cuenta de Google sin saldo para la grabación queda en amarillo, sin frenar", () => {
    const d = sinSaldoParaGrabar(diag({ nivel: "verde", caso: null, casos: [], pagador: "patrocinado", saldoXlm: null }), 0);
    expect(d).toMatchObject({ nivel: "amarillo", caso: "sin-saldo", saldoXlm: 0 });
  });
  it("lo que ya frenaba sigue mandando", () => {
    const d = sinSaldoParaGrabar(diag({ nivel: "rojo", caso: "protocolo", casos: [{ caso: "protocolo", nivel: "rojo" }], pagador: "patrocinado" }), 0);
    expect(d).toMatchObject({ nivel: "rojo", caso: "protocolo" });
  });
});
