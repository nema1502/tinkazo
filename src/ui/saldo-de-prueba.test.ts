import { describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import { COSTO_SUPUESTO_XLM, RESERVA_BASE_XLM, asegurarSaldo, conSaldoRepuesto, saldoParaSellarYGrabar } from "./saldo-de-prueba";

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
});

describe("conSaldoRepuesto", () => {
  it("la cuenta cargada deja de estar frenada por el saldo", () => {
    const d = conSaldoRepuesto(diag(), 5000);
    expect(d).toMatchObject({ nivel: "verde", caso: null, casos: [], saldoXlm: 5000 });
  });
  it("si el sello está caro, queda el aviso del costo, sin frenar (paga la cuenta)", () => {
    const d = conSaldoRepuesto(diag({ costoXlm: 10 }), 5000);
    expect(d).toMatchObject({ nivel: "amarillo", caso: "costo-alto" });
  });
  it("lo demás que frenaba sigue frenando", () => {
    const d = conSaldoRepuesto(diag({ casos: [{ caso: "sin-saldo", nivel: "rojo" }, { caso: "protocolo", nivel: "rojo" }] }), 5000);
    expect(d).toMatchObject({ nivel: "rojo", caso: "protocolo" });
  });
});
