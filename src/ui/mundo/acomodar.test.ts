// @vitest-environment node
import { describe, expect, it } from "vitest";
import { acomodar, ALTO, ANCHO, tonoDe } from "./acomodar";

/** Los tamaños de verdad del grupo: el celular, el celular chico, la tablet y la compu. */
const CAJAS = [[362, 118], [292, 84], [672, 190], [672, 104]] as const;
const CUANTOS = [1, 2, 3, 5, 25, 60, 61, 200, 700, 2000];

describe("dónde se para la gente", () => {
  it("todas las personas tienen su lugar y ninguna se sale, de 1 a 2.000", () => {
    for (const [ancho, alto] of CAJAS) {
      for (const n of CUANTOS) {
        for (const densidad of n > 60 ? [1, 2, 3] : [0]) {
          const { celda, lugares } = acomodar(n, ancho, alto, { densidad });
          const caso = `${n} en ${ancho}x${alto} a ${densidad}`;
          expect(lugares.length, caso).toBe(n);
          expect(Math.min(...lugares.map((l) => l.x)), caso).toBeGreaterThanOrEqual(-1);
          expect(Math.max(...lugares.map((l) => l.x)) + celda * ANCHO, caso).toBeLessThanOrEqual(ancho + 1);
          expect(Math.min(...lugares.map((l) => l.y)), caso).toBeGreaterThanOrEqual(-1);
          expect(Math.max(...lugares.map((l) => l.y)) + celda * ALTO, caso).toBeLessThanOrEqual(alto + 1);
          // En el lienzo cada celda mide píxeles enteros: nunca sale borrosa.
          if (densidad) expect(Number.isInteger(celda * densidad), caso).toBe(true);
        }
      }
    }
  });

  it("van del fondo hacia adelante, y la fila de adelante está parada en el borde", () => {
    const { celda, lugares } = acomodar(25, 672, 176);
    const filas = lugares.map((l) => l.fila);
    expect(filas).toEqual([...filas].sort((a, b) => b - a));
    expect(filas.at(-1)).toBe(0);
    expect(lugares.at(-1)?.y).toBe(176 - celda * ALTO);
  });

  it("con poca gente son grandes, y con una multitud se achican sin desaparecer", () => {
    const celdas = CUANTOS.map((n) => acomodar(n, 672, 176).celda);
    expect(celdas[0]).toBeGreaterThanOrEqual(7);
    expect([...celdas].sort((a, b) => b - a)).toEqual(celdas);
    expect(celdas.at(-1)).toBeGreaterThanOrEqual(1);
  });

  it("cada fila de atrás va un tono más apagada", () => {
    expect([0, 1, 2, 3].map((f) => tonoDe(f, 4))).toEqual([0, 1, 2, 3]);
    expect(tonoDe(1, 2)).toBe(1);
    // Una multitud se reparte entera: los de atrás no quedan todos en el más oscuro.
    expect(Array.from({ length: 12 }, (_, f) => tonoDe(f, 12))).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3]);
  });
});
