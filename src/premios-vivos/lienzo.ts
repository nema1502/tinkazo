/**
 * El premio pintado en un lienzo, para la foto y el video. Se pinta a mano, con cuadritos de píxeles enteros: así nunca sale
 * borroso ni hay que esperar a que se decodifique una imagen.
 */

import { BORDE, PALETA } from "./dibujos";
import { LADO, trazos, type Pintable } from "./grilla";

/**
 * Pinta un premio centrado en el cuadrado de lado `lado` que empieza en `x, y`, sin fondo y con su borde adentro. Devuelve cuántos
 * píxeles mide cada cuadrito, o 0 si no entra ni a un píxel por cuadrito: ahí no pinta nada.
 *
 * Con `ojos: "cerrados"` sale parpadeando. Para el video, `reverso` es la otra cara de la moneda del USDC.
 */
export function pintarPremio(c: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">, cual: Pintable, x: number, y: number, lado: number, ojos: "abiertos" | "cerrados" = "abiertos"): number {
  // Deja un cuadrito de aire de cada lado: ahí entra el borde, que mide medio y como mínimo un píxel.
  const celda = Math.floor(lado / (LADO + 2)), borde = Math.ceil(celda / 2);
  if (celda < 1) return 0;
  const x0 = Math.round(x + (lado - LADO * celda) / 2), y0 = Math.round(y + (lado - LADO * celda) / 2), t = trazos(cual);
  // La mitad izquierda de un cuadrito empieza en él y la derecha termina en él, aunque el medio cuadrito no sea entero.
  const medio = (m: number): number => ((m >> 1) - 1) * celda + (m % 2 ? celda - borde : 0);
  c.fillStyle = BORDE;
  for (const [mx, my, ancho] of t.borde) c.fillRect(x0 + medio(mx), y0 + medio(my), medio(mx + ancho - 1) + borde - medio(mx), borde);
  for (const [tx, ty, ancho, letra] of ojos === "cerrados" ? [...t.dibujo, ...t.parpados] : t.dibujo) {
    c.fillStyle = PALETA[letra];
    c.fillRect(x0 + tx * celda, y0 + ty * celda, ancho * celda, celda);
  }
  return celda;
}
