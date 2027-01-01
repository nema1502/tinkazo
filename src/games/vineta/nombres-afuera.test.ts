import { describe, expect, it } from "vitest";
import { PRIORIDAD_SIEMPRE, repartirEtiquetas, type PedidoEtiqueta, type Zona } from "../tres/etiquetas";

/** Ningún nombre de la escena queda escrito encima de la viñeta, ni el de quien se nombra siempre. */
describe("los nombres de la escena y la viñeta", () => {
  const zona: Zona = { x0: 8, y0: 84, x1: 1358, y1: 650 }, vineta: Zona = { x0: 1000, y0: 360, x1: 1340, y1: 640 };
  const pisa = (l: { x: number; y: number }, p: PedidoEtiqueta, c: Zona): boolean => l.x - p.w / 2 < c.x1 - 1 && l.x + p.w / 2 > c.x0 + 1 && l.y - p.h / 2 < c.y1 - 1 && l.y + p.h / 2 > c.y0 + 1;
  /** Gente por toda la pantalla, también debajo de la viñeta. Una de cada cuatro se nombra siempre. */
  const pedidos = (n: number): PedidoEtiqueta[] => Array.from({ length: n }, (_, i) => ({ id: i, x: 80 + ((i * 397) % 1200), y: 120 + ((i * 211) % 480), alto: 90, w: 150, h: 28, prioridad: i % 4 ? i : PRIORIDAD_SIEMPRE + i }));

  it.each([8, 12, 18, 40])("con %i personas ninguno queda adentro, y sin viñeta alguno caía ahí", (n) => {
    const p = pedidos(n), con = repartirEtiquetas(p, zona, 2, [], undefined, 0, [vineta]), sin = repartirEtiquetas(p, zona, 2);
    expect(con.filter((l, i) => l.visible && pisa(l, p[i] as PedidoEtiqueta, vineta))).toEqual([]);
    expect(sin.some((l, i) => l.visible && pisa(l, p[i] as PedidoEtiqueta, vineta))).toBe(true);
    expect(con.filter((l) => l.visible).length).toBeGreaterThan(0);
  });
});
