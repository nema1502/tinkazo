/**
 * La llama del logo de Tinkazo, de perfil. Va en el pie de cada foto y, si los personajes no llegaron a bajar, en el lugar de quien
 * ganó: la foto sale igual.
 */

/** Sus rectángulos. Ocupa de 0 a 22 de ancho y de -2 a 24 de alto. */
const LLAMA: readonly (readonly [number, number, number, number])[] = [
  [2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [3, 18, 2.5, 6],
  [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6], [0, 9, 3, 4],
];
const ARRIBA = -2;
const ABAJO = 24;

/** La dibuja de `alto` píxeles, con su esquina de arriba a la izquierda en `x, y`. Mide de ancho 0,85 de su alto. */
export function dibujarLlama(c: CanvasRenderingContext2D, x: number, y: number, alto: number, color: string): void {
  const e = alto / (ABAJO - ARRIBA);
  c.fillStyle = color;
  // Cada borde en un píxel entero: si no, quedan rayas finas entre un rectángulo y el de al lado.
  for (const [rx, ry, w, h] of LLAMA) {
    const x0 = Math.round(x + rx * e), x1 = Math.round(x + (rx + w) * e), y0 = Math.round(y + (ry - ARRIBA) * e), y1 = Math.round(y + (ry + h - ARRIBA) * e);
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}
