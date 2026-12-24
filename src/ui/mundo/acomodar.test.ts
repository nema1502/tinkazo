// @vitest-environment node
import { describe, expect, it } from "vitest";
import { acomodar, ALTO, ANCHO, multitud, TOPE, type Acomodo } from "./acomodar";

/** Los tamaños de verdad del grupo: el celular, el celular chico, la tablet y la compu. */
const CAJAS = [[338, 118], [268, 84], [672, 190], [672, 104], [672, 64]] as const;

describe("dónde se para la gente", () => {
  it("cada persona que se ve tiene su lugar y ninguna se sale", () => {
    for (const [ancho, alto] of CAJAS) {
      const muchas = multitud(ancho, alto);
      const casos: Array<[number, Acomodo]> = [1, 2, 3, 5, 12, 25, 40].map((n) => [n, acomodar(n, ancho, alto)]);
      for (const [n, { celda, lugares }] of [...casos, [muchas.lugares.length, muchas] as const]) {
        const caso = `${n} en ${ancho}x${alto}`;
        expect(lugares.length, caso).toBe(n);
        expect(Math.min(...lugares.map((l) => l.x)), caso).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...lugares.map((l) => l.x)) + celda * ANCHO, caso).toBeLessThanOrEqual(ancho + 1);
        expect(Math.min(...lugares.map((l) => l.y)), caso).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...lugares.map((l) => l.y)) + celda * ALTO, caso).toBeLessThanOrEqual(alto + 1);
      }
    }
  });

  it("en una multitud las caras de adelante se reconocen igual que en un grupo de veinticinco, y detrás asoman más cabezas", () => {
    for (const [ancho, alto] of CAJAS) {
      const muchas = multitud(ancho, alto), caso = `${ancho}x${alto}`;
      expect(muchas.celda, caso).toBeGreaterThanOrEqual(acomodar(25, ancho, alto).celda * 0.7);
      expect(muchas.lugares.length, caso).toBeGreaterThanOrEqual(40);
      expect(muchas.lugares.length, caso).toBeLessThanOrEqual(TOPE);
      expect(muchas.lugares.at(-1)?.fila, caso).toBe(0);
      expect(muchas.lugares[0]?.fila, caso).toBeGreaterThanOrEqual(2);
    }
  });

  it("van del fondo hacia adelante, y la fila de adelante está parada en el borde", () => {
    const { celda, lugares } = acomodar(25, 672, 176), filas = lugares.map((l) => l.fila);
    expect(filas).toEqual([...filas].sort((a, b) => b - a));
    expect(filas.at(-1)).toBe(0);
    expect(lugares.at(-1)?.y).toBe(176 - celda * ALTO);
  });

  it("con poca gente a nadie le tapan la cara: de la fila de atrás se ve hasta la boca, y todos siguen siendo casi igual de grandes", () => {
    for (const [ancho, alto] of [[338, 118], [672, 176], [672, 190], [336, 84], [366, 84], [700, 168]] as const) {
      for (let n = 2; n <= 12; n++) {
        const { celda, lugares } = acomodar(n, ancho, alto, 1.2, true), caso = `${n} en ${ancho}x${alto}`;
        const alturas = [...new Set(lugares.map((l) => l.y))].sort((a, b) => a - b);
        for (let i = 1; i < alturas.length; i++) expect(((alturas[i] ?? 0) - (alturas[i - 1] ?? 0)) / celda, caso).toBeGreaterThanOrEqual(10.9);
        expect(celda / acomodar(n, ancho, alto).celda, caso).toBeGreaterThan(0.78);
        expect(lugares.length, caso).toBe(n);
        expect(Math.min(...lugares.map((l) => l.y)), caso).toBeGreaterThanOrEqual(-1);
        expect(Math.max(...lugares.map((l) => l.x)) + celda * ANCHO, caso).toBeLessThanOrEqual(ancho + 1);
      }
    }
    // Con muchas, entrar todas es más importante: queda como un grupo grande.
    expect(acomodar(25, 672, 176, 1.2, true)).toEqual(acomodar(25, 672, 176));
  });

  it("con poca gente son más grandes", () => {
    const celdas = [1, 3, 8, 25, 60].map((n) => acomodar(n, 672, 176).celda);
    expect(celdas[0]).toBeGreaterThanOrEqual(7);
    expect([...celdas].sort((a, b) => b - a)).toEqual(celdas);
  });
});
