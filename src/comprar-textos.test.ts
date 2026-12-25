import { describe, expect, it } from "vitest";
import { TEXTOS_DE_COMPRAR, montoDicho, precioDicho } from "./comprar-textos";

/** Los textos de comprar con Mis dólares: los dos idiomas parejos, cortos y sin lo que no se dice. */
const { es, en } = TEXTOS_DE_COMPRAR;
const PROHIBIDAS = /\b(USDC|Stellar|billetera|wallet|red|network|Pollar|token|hash|transacci[oó]n|transaction|cr[eé]dito|credit|rifa|raffle|loter[ií]a|lottery|apuesta|bet|ticket|boleto)\b/iu;

describe("los textos", () => {
  it("las mismas claves, en el mismo orden y con los mismos datos en los dos idiomas", () => {
    expect(Object.keys(en)).toEqual(Object.keys(es));
    const datos = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(es) as (keyof typeof es)[]) expect(datos(en[k]), k).toEqual(datos(es[k]));
  });

  it("sin signos ni palabras que no van, sin ningún número y el inglés en ASCII", () => {
    for (const [k, t] of [...Object.entries(es), ...Object.entries(en)]) {
      expect(t, k).not.toMatch(/[;«»·—–→\d]/u);
      expect(t, k).not.toMatch(PROHIBIDAS);
      expect(t.split(/\s+/).length, k).toBeLessThanOrEqual(12);
    }
    for (const [k, t] of Object.entries(en)) expect(t, k).toMatch(/^[\x20-\x7e]+$/);
  });
});

describe("los montos", () => {
  it("con dos decimales en su idioma, y lo que falta para arriba", () => {
    expect(precioDicho("2.45", "es")).toBe("US$ 2,45");
    expect(precioDicho("2.45", "en")).toBe("US$ 2.45");
    expect(montoDicho("1.4500001", "es", "arriba")).toBe("1,46");
    expect(montoDicho("10", "en")).toBe("10.00");
  });
});
