import { describe, expect, it } from "vitest";
import { caidasDelPunado, notaDeLaCorona, tragoDelPunado } from "./sapo-tiempos";

/** Con varios premios las argollas salen juntas: el sapo se traga el puñado, las escupe, y cada una cae a su hora. */
const CASOS = [12, 40].flatMap((personas) => Array.from({ length: 11 }, (_, i) => ({ premios: i + 2, personas })).filter((c) => c.premios <= c.personas));

describe("el puñado de argollas en la boca del sapo", () => {
  it("se las traga todas a la vez, y con la boca llena se queda un momento que se ve", () => {
    for (const { premios, personas } of CASOS) {
      const vuelos = caidasDelPunado(premios, personas).map((cae) => ({ cae, ...tragoDelPunado(cae) }));
      const entran = vuelos.map((v) => v.traga * v.cae);
      for (const v of vuelos) {
        const entra = v.traga * v.cae, sale = v.escupe * v.cae;
        expect(entra, `${premios} de ${personas}`).toBeCloseTo(entran[0] as number, 9);
        // Doce cuadros o más con la argolla adentro, y otro tanto de vuelo hasta la cabeza.
        expect(sale - entra, `${premios} de ${personas}`).toBeGreaterThan(0.2);
        expect(v.cae - sale, `${premios} de ${personas}`).toBeGreaterThan(0.3);
      }
    }
  });
});

describe("cómo suena cada corona", () => {
  const tiros = (premios: number, personas: number): { kind: string; land: number }[] =>
    [{ kind: "miss", land: 4 }, { kind: "near", land: 7 }, ...caidasDelPunado(premios, personas).reverse().map((cae) => ({ kind: "hit", land: 10 + cae }))];

  it("cada una más alta que la de antes, sin pasar de cuatro escalones, y la última tiene la suya", () => {
    for (const { premios, personas } of CASOS) {
      const L = tiros(premios, personas), notas = L.map((x, i) => (x.kind === "hit" ? notaDeLaCorona(L, i) : null));
      const suenan = notas.filter((x): x is number => x !== null);
      expect(notas[notas.length - 1]).toBeNull();
      expect(suenan[0]).toBe(3);
      expect(Math.max(...suenan)).toBeLessThanOrEqual(9);
      suenan.forEach((x, i) => i && expect(x).toBeGreaterThanOrEqual(suenan[i - 1] as number));
    }
  });

  it("las que caen juntas suenan una sola vez", () => {
    const L = tiros(12, 12), notas = L.map((x, i) => (x.kind === "hit" ? notaDeLaCorona(L, i) : null));
    // Nueve a la vez, después la tercera y la segunda. La primera va con el golpe grande.
    expect(notas.filter((x) => x !== null)).toEqual([3, 5, 7]);
    const horas = L.filter((_, i) => notas[i] !== null && notas[i] !== undefined).map((x) => x.land);
    expect(new Set(horas).size).toBe(horas.length);
  });
});
