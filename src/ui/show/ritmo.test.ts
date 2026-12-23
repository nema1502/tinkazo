import { describe, expect, it } from "vitest";
import { cadaCuanto, nitidez } from "./ritmo";

/** La escena de quien ganó queda abierta minutos: el celular y el proyector van nítidos, y el aparato trabaja cada vez menos. */
describe("lo que trabaja el aparato con la escena abierta", () => {
  it("un celular y un proyector van con toda su nitidez", () => {
    expect(nitidez(390, 844, 3)).toBe(2);
    expect(nitidez(844, 390, 2)).toBe(2);
    expect(nitidez(1920, 1080, 1)).toBe(1);
    expect(nitidez(3840, 2160, 1)).toBe(1);
  });

  it("una pantalla fina y grande pinta casi la mitad, y ninguna pasa de 4K", () => {
    expect(nitidez(1920, 1080, 2)).toBeCloseTo(1.5, 5);
    for (const [w, h, dpr] of [[1920, 1080, 2], [2560, 1440, 2], [3840, 2160, 2], [7680, 4320, 1], [5120, 1440, 1]] as const) {
      const d = nitidez(w, h, dpr);
      expect(w * h * d * d, `${w} por ${h}`).toBeLessThanOrEqual(3840 * 2160 + 1);
    }
  });

  it("sin medida de pantalla no se rompe", () => {
    expect(nitidez(0, 0, 0)).toBe(1);
    expect(nitidez(800, 600, Number.NaN)).toBe(1);
  });

  it("la entrada va con todos los cuadros, después con treinta por segundo y al minuto con quince", () => {
    expect([0, 1.3, 5].map(cadaCuanto)).toEqual([0, 0, 0]);
    expect(1000 / cadaCuanto(20)).toBeGreaterThan(30);
    const tarde = 1000 / cadaCuanto(120);
    expect(tarde).toBeGreaterThan(15);
    expect(tarde).toBeLessThan(20);
  });
});
