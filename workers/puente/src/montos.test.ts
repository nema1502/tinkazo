import { describe, expect, it } from "vitest";
import { DOLAR, enStellar, leerDolares } from "./montos";

describe("los montos entre una red y la otra", () => {
  it("convierte de seis a siete decimales, exacto, hasta el borde de Stellar", () => {
    expect(enStellar(0n)).toBe(0n);
    expect(enStellar(1n)).toBe(10n);
    expect(enStellar(831_946n)).toBe(8_319_460n);
    expect(enStellar(300n * DOLAR)).toBe(3_000_000_000n);
    // Más grande que lo que un número común puede contar sin perder la última cifra.
    expect(enStellar(9_007_199_254_740_993n)).toBe(90_071_992_547_409_930n);
    expect(enStellar(922_337_203_685_477_580n)).toBe(9_223_372_036_854_775_800n);
  });

  it("no convierte lo que no entra en un saldo de Stellar ni un negativo", () => {
    expect(() => enStellar(922_337_203_685_477_581n)).toThrow("monto-fuera-de-rango");
    expect(() => enStellar(-1n)).toThrow("monto-fuera-de-rango");
  });

  it("lee dólares escritos con punto y nada más", () => {
    expect(leerDolares("300")).toBe(300_000_000n);
    expect(leerDolares(" 0.5 ")).toBe(500_000n);
    expect(leerDolares("0.000001")).toBe(1n);
    for (const mal of ["", "1,5", "1.000.000", "0.0000001", "-1", "+1", "1e3", "0x10", ".5", "5.", "cien", "1 000"]) expect(leerDolares(mal), mal).toBeNull();
  });
});
