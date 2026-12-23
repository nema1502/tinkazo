import { describe, expect, it } from "vitest";
import { nombresQueEntran, type Recuadro } from "./guajojo-nombres";

/** Tres filas de seis personas que se saltean, cada una con su cara y la ficha de su nombre arriba de la cabeza. */
const FILAS = 3, POR_FILA = 6, n = FILAS * POR_FILA, todas = Array.from({ length: n }, (_, i) => i);
const lugar = (i: number): { x: number; y: number } => ({ x: 100 + (i % POR_FILA) * 120 + (Math.floor(i / POR_FILA) % 2) * 60, y: 200 + Math.floor(i / POR_FILA) * 55 });
const cara = (i: number): Recuadro => ({ x: lugar(i).x - 18, y: lugar(i).y + 14, w: 36, h: 32 });
const ficha = (i: number): Recuadro => ({ x: lugar(i).x - 75, y: lugar(i).y - 30, w: 150, h: 30 });
const caras = todas.map(cara);
const cruza = (a: Recuadro, b: Recuadro): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

describe("los nombres de la noche en vela", () => {
  it("ninguna ficha le tapa la cara a otra persona ni pisa a otra ficha, y siempre hay alguna", () => {
    for (let turno = 0; turno < 40; turno++) {
      const van = nombresQueEntran(todas, 8, turno, ficha, caras);
      expect(van.length).toBeGreaterThan(0);
      expect(van.length).toBeLessThanOrEqual(8);
      for (const i of van) {
        for (const j of todas) if (j !== i && cruza(ficha(i), cara(j))) throw new Error(`turno ${turno}: el nombre de ${i} tapa a ${j}`);
        for (const j of van) if (j !== i) expect(cruza(ficha(i), ficha(j))).toBe(false);
      }
    }
  });

  it("se reparten: a cada persona de la fila que tiene lugar le toca en algún turno", () => {
    const vistas = new Set<number>();
    for (let turno = 0; turno < 40; turno++) for (const i of nombresQueEntran(todas, 8, turno, ficha, caras)) vistas.add(i);
    expect([...vistas].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("con lugar de sobra salen todos hasta el tope, y sin nadie no sale ninguno", () => {
    const suelta = (i: number): Recuadro => ({ x: i * 200, y: 0, w: 150, h: 30 });
    expect(nombresQueEntran([0, 1, 2, 3], 3, 0, suelta, [])).toEqual([0, 1, 2]);
    expect(nombresQueEntran([0, 1, 2, 3], 3, 1, suelta, [])).toEqual([1, 2, 3]);
    expect(nombresQueEntran([], 8, 3, suelta, [])).toEqual([]);
    expect(nombresQueEntran([0], 8, 3, () => null, [])).toEqual([]);
  });
});
