import { describe, expect, it } from "vitest";
import { esDeCuentasConDolares } from "./reglas-de-activar";

/**
 * La regla que comparten la sala y el panel desde el 30 de noviembre de 2026: una campaña de cuentas tiene premios en dólares y
 * ya no se activa sola. Una de personas, con dólares o con premio en mano, sigue como estaba.
 */
describe("esDeCuentasConDolares", () => {
  it("una campaña sin la identidad de personas es de cuentas con premios en dólares", () => {
    expect(esDeCuentasConDolares({})).toBe(true);
    expect(esDeCuentasConDolares({ enMano: false })).toBe(true);
  });

  it("una campaña de personas no lo es, con premios en dólares o con premio en mano", () => {
    expect(esDeCuentasConDolares({ identidad: "persona" })).toBe(false);
    expect(esDeCuentasConDolares({ identidad: "persona", enMano: false })).toBe(false);
    expect(esDeCuentasConDolares({ identidad: "persona", enMano: true })).toBe(false);
  });

  it("un premio en mano sin la identidad de personas no reparte dólares: no cae acá", () => {
    expect(esDeCuentasConDolares({ enMano: true })).toBe(false);
  });
});
