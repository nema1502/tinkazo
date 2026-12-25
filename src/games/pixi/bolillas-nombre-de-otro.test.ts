// @vitest-environment node
import { describe, expect, it } from "vitest";
import { pareceDeOtro } from "./bolillas-nombres-3d";

describe("el nombre de quien todavía espera su golpe", () => {
  // Alguien que ya ganó y cayó adelante: 100 de alto, con la cabeza en y = 200.
  const cayo = [{ x: 200, y: 200, alto: 100 }], caja = (x: number, y: number) => ({ x0: x - 40, x1: x + 40, y0: y - 12, y1: y + 12 });

  it("encima de quien ya ganó, o justo a sus pies, se lee como si fuera el suyo", () => {
    expect(pareceDeOtro(caja(200, 230), cayo, 5)).toBe(true);
    expect(pareceDeOtro(caja(150, 290), cayo, 5)).toBe(true);
    expect(pareceDeOtro(caja(210, 318), cayo, 5)).toBe(true);
  });
  it("al costado, más abajo o arriba de su cabeza sigue siendo de su canica", () => {
    expect(pareceDeOtro(caja(280, 250), cayo, 5)).toBe(false);
    expect(pareceDeOtro(caja(200, 350), cayo, 5)).toBe(false);
    expect(pareceDeOtro(caja(200, 180), cayo, 5)).toBe(false);
  });
  it("si nadie cayó todavía, van todos", () => {
    expect(pareceDeOtro(caja(200, 230), [], 5)).toBe(false);
  });
});
