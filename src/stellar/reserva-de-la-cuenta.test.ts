import { afterEach, describe, expect, it, vi } from "vitest";
import { fondosDeLaCuenta, reservaDe } from "./reserva-de-la-cuenta";
import { xlmBalance } from "./wallet-lite";

/** Lo que una cuenta tiene y lo que no puede gastar, leído de Horizon con respuestas de mentira. */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

afterEach(() => void vi.unstubAllGlobals());

describe("reservaDe", () => {
  it("dos reservas base, y una más por cada cosa anotada en la cuenta", () => {
    expect(reservaDe({ subentry_count: 0, balances: [{ asset_type: "native", balance: "5.0000000" }] })).toBe(1);
    expect(reservaDe({ subentry_count: 3, num_sponsoring: 1, num_sponsored: 0, balances: [] })).toBe(3);
  });

  it("lo que paga otra cuenta no se cuenta, y lo ofrecido en venta sí", () => {
    expect(reservaDe({ subentry_count: 1, num_sponsoring: 0, num_sponsored: 3, balances: [{ asset_type: "native", balance: "5", selling_liabilities: "0.2500000" }] })).toBe(0.25);
  });

  it("si no se entiende, no se sabe", () => {
    expect(reservaDe({ balances: [] })).toBe(-1);
  });
});

describe("fondosDeLaCuenta", () => {
  const contesta = (cuerpo: unknown, status = 200) => {
    const f = vi.fn(async () => ({ ok: status < 300, status, json: async () => cuerpo }));
    vi.stubGlobal("fetch", f);
    return f;
  };

  it("el saldo y la reserva salen de una sola lectura: no se mezclan los de dos momentos", async () => {
    const f = contesta({ subentry_count: 2, balances: [{ asset_type: "native", balance: "5.5000000" }] });
    expect(await fondosDeLaCuenta(DIR, xlmBalance)).toEqual({ saldo: 5.5, reserva: 2 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("una cuenta que todavía no existe tiene cero, y sin respuesta no se sabe nada", async () => {
    contesta({}, 404);
    expect(await fondosDeLaCuenta(DIR, xlmBalance)).toEqual({ saldo: 0, reserva: -1 });
    contesta({}, 503);
    expect(await fondosDeLaCuenta(DIR, xlmBalance)).toEqual({ saldo: -1, reserva: -1 });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("Failed to fetch"))));
    expect(await fondosDeLaCuenta(DIR, xlmBalance)).toEqual({ saldo: -1, reserva: -1 });
  });
});
