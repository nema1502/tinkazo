import { describe, expect, it } from "vitest";
import { caminoDelPunado, enElCamino, holeLayout, LABIOS } from "./sapo-plan";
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

  it("de la mano a la boca van en abanico y se ven todas, y entran juntas por los labios", () => {
    const mano = { x: 1.6, y: 1.7 };
    for (const { premios, personas } of CASOS) {
      const L = holeLayout(Math.min(12, personas)), caen = caidasDelPunado(premios, personas), vuelos = caen.map((cae, j) => ({ cae, ...tragoDelPunado(cae), j }));
      const en = (v: (typeof vuelos)[number], t: number) => enElCamino(caminoDelPunado(v.j, v.traga, v.escupe, v.j, premios), mano, L, 0.5, t / v.cae);
      const entra = (vuelos[0] as (typeof vuelos)[number]).traga * (caen[0] as number);
      // Del tercio del tramo hasta la mitad pasada, dos argollas nunca ocupan el mismo lugar: se corren más de lo que miden (0,26 de ancho).
      for (let k = 0.3; k <= 0.6; k += 0.05) vuelos.forEach((a, i) => vuelos.slice(i + 1).forEach((b) => {
        const p = en(a, k * entra), q = en(b, k * entra);
        expect(Math.hypot(p.x - q.x, p.alto - q.alto), `${premios} de ${personas}`).toBeGreaterThan(0.26);
        expect(p.alto).toBeGreaterThanOrEqual(0);
      }));
      // Salen de la misma mano, llegan al mismo labio, y caen donde y cuando les tocaba.
      for (const v of vuelos) {
        expect(en(v, 0)).toMatchObject({ x: mano.x, y: mano.y });
        expect(en(v, entra).x).toBeCloseTo(LABIOS.x, 6);
        const solo = enElCamino(caminoDelPunado(v.j, v.traga, v.escupe), mano, L, 0.5, 1), junto = en(v, v.cae);
        expect(junto).toMatchObject({ x: solo.x, y: solo.y, alto: solo.alto });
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
