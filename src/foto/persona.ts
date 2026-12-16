/**
 * El dibujo de la persona que ganó: el único lugar donde se pinta. Hoy es la llama de la marca, parada de perfil.
 *
 * Quien la pone (`resultado.ts`) ya decidió dónde se para y cuánto mide: acá solo se la dibuja con los pies en `y`, pegada a la
 * derecha en `x` y de `alto` píxeles.
 */

/** La llama del logo, en sus rectángulos. Ocupa de 0 a 22 de ancho y de -2 a 24 de alto. */
const LLAMA: readonly (readonly [number, number, number, number])[] = [
  [2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [3, 18, 2.5, 6],
  [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6], [0, 9, 3, 4],
];
const ANCHO = 22;
const ARRIBA = -2;
const ABAJO = 24;

export function dibujarPersona(c: CanvasRenderingContext2D, x: number, y: number, alto: number, color: string): void {
  const e = alto / (ABAJO - ARRIBA);
  c.fillStyle = color;
  // Cada borde en un píxel entero: si no, quedan rayas finas entre un rectángulo y el de al lado.
  for (const [rx, ry, w, h] of LLAMA) {
    const x0 = Math.round(x + (rx - ANCHO) * e), x1 = Math.round(x + (rx + w - ANCHO) * e);
    const y0 = Math.round(y + (ry - ABAJO) * e), y1 = Math.round(y + (ry + h - ABAJO) * e);
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}
