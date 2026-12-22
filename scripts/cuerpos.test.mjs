import { describe, expect, it } from "vitest";
import { adentroDe, cajaDe, contornoDe, cuantoSeMeten, seTocan } from "./lib/cuerpos.mjs";

/** Con lo que mide el auditor de las largadas: si esto se equivoca, da por buenas dos figuras metidas una en la otra. */

const caja = (x, y, z, w = 1, h = 1, d = 1, giro = 0) => {
  const p = [];
  for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const c of [-0.5, 0.5]) {
    const u = a * w, v = c * d;
    p.push(x + u * Math.cos(giro) + v * Math.sin(giro), y + b * h, z - u * Math.sin(giro) + v * Math.cos(giro));
  }
  return p;
};
const cono = (x, y, z, r, alto) => {
  const p = [x, y, z];
  for (let i = 0; i < 12; i++) p.push(x + r * Math.cos((i * Math.PI) / 6), y + alto, z + r * Math.sin((i * Math.PI) / 6));
  return p;
};

describe("cuánto se meten dos cuerpos", () => {
  it("dos cajas que se pisan un décimo dan un décimo, y separadas dan cero o menos", () => {
    expect(cuantoSeMeten(caja(0, 0, 0), caja(0.9, 0, 0))).toBeCloseTo(0.1, 2);
    expect(cuantoSeMeten(caja(0, 0, 0), caja(0, 0.75, 0))).toBeCloseTo(0.25, 2);
    expect(cuantoSeMeten(caja(0, 0, 0), caja(1.01, 0, 0))).toBeLessThanOrEqual(0);
    expect(cuantoSeMeten(caja(0, 0, 0), caja(0, 0, 0))).toBeGreaterThan(0.95);
  });

  it("no se confunde con las cajas que los rodean: de esquina, giradas o de punta, si no se tocan no chocan", () => {
    // Una caja girada 45 grados frente a la esquina de otra: sus cajas rectas se pisan y ellas no.
    const a = caja(0, 0, 0), b = caja(1.08, 0, 1.08, 1, 1, 1, Math.PI / 4);
    expect(seTocan(cajaDe(a), cajaDe(b))).toBe(true);
    expect(cuantoSeMeten(a, b)).toBeLessThanOrEqual(0);
    // Dos trompos: anchos arriba y de punta abajo. Uno chico cabe al lado de la punta del otro.
    expect(cuantoSeMeten(cono(0, 0, 0, 1, 2), cono(1.05, 0, 0, 0.2, 0.4))).toBeLessThanOrEqual(0);
    expect(cuantoSeMeten(cono(0, 0, 0, 1, 2), cono(1.9, 0, 0, 1, 2))).toBeCloseTo(0.09, 1);
  });

  it("dos láminas una delante de la otra no chocan, y al ladearse una, sí", () => {
    const lamina = (z, giro) => caja(0, 0, z, 2, 2, 0.1, giro);
    expect(cuantoSeMeten(lamina(0, 0), lamina(0.2, 0))).toBeLessThanOrEqual(0);
    expect(cuantoSeMeten(lamina(0, 0), lamina(0.2, 0.5))).toBeGreaterThan(0.1);
  });
});

describe("lo que se ve en la pantalla", () => {
  it("un punto está adentro del contorno, o afuera", () => {
    const c = contornoDe([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2], [1, 3]]);
    expect(c).toHaveLength(4);
    expect(adentroDe([2, 2], c)).toBe(true);
    expect(adentroDe([5, 2], c)).toBe(false);
  });
});
