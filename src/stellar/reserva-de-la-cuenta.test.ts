import { afterEach, describe, expect, it, vi } from "vitest";
import { reservaDeLaCuenta } from "./reserva-de-la-cuenta";

/** Lo que una cuenta no puede gastar, leído de Horizon con respuestas de mentira. */

const DIR = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";
const contesta = (cuerpo: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: status < 300, status, json: async () => cuerpo })));

afterEach(() => void vi.unstubAllGlobals());

describe("reservaDeLaCuenta", () => {
  it("dos reservas base, y una más por cada cosa anotada en la cuenta", async () => {
    contesta({ subentry_count: 0, balances: [{ asset_type: "native", balance: "5.0000000" }] });
    expect(await reservaDeLaCuenta(DIR)).toBe(1);
    contesta({ subentry_count: 3, num_sponsoring: 1, num_sponsored: 0, balances: [] });
    expect(await reservaDeLaCuenta(DIR)).toBe(3);
  });

  it("lo que paga otra cuenta no se cuenta, y lo ofrecido en venta sí", async () => {
    contesta({ subentry_count: 1, num_sponsoring: 0, num_sponsored: 3, balances: [{ asset_type: "native", balance: "5", selling_liabilities: "0.2500000" }] });
    expect(await reservaDeLaCuenta(DIR)).toBe(0.25);
  });

  it("si la cuenta no existe todavía, va a necesitar la de una cuenta nueva", async () => {
    contesta({}, 404);
    expect(await reservaDeLaCuenta(DIR)).toBe(1);
  });

  it("si no contesta o no se entiende, no se sabe", async () => {
    contesta({}, 503);
    expect(await reservaDeLaCuenta(DIR)).toBe(-1);
    contesta({ balances: [] });
    expect(await reservaDeLaCuenta(DIR)).toBe(-1);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("Failed to fetch"))));
    expect(await reservaDeLaCuenta(DIR)).toBe(-1);
  });
});
