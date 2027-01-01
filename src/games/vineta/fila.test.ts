import { describe, expect, it } from "vitest";
import { acomodarFila, CARA_MINIMA, lugarDelSigno, rinconDespuesDelContador } from "./fila";

/** La fila en un juego que tiene el contador con sus marcas arriba a la izquierda. La de la carrera se prueba en `carrera-salida.test.ts`. */
describe("la fila después del contador", () => {
  const marcas = { x0: 20, y0: 90, x1: 260, y1: 130 };
  it("deja un hueco de dos caras después de la última marca y termina donde se le dice", () => {
    for (const total of [1, 5, 11, 40]) {
      const f = rinconDespuesDelContador(marcas, 1300, total);
      expect(f, String(total)).not.toBeNull();
      const { x0, x1, alto } = f as NonNullable<typeof f>, lado = acomodarFila(total, x1 - x0 - lugarDelSigno(alto), alto).lado;
      expect(lado).toBeGreaterThanOrEqual(CARA_MINIMA);
      expect(x0 - marcas.x1).toBeGreaterThan(1.8 * lado);
      expect(x1).toBe(1300);
    }
  });
  it("sin lugar para una cara que se reconozca, o sin nadie, no hay fila", () => {
    expect(rinconDespuesDelContador(marcas, 320, 11)).toBeNull();
    expect(rinconDespuesDelContador(marcas, 1300, 0)).toBeNull();
  });
});
