import type { Graphics } from "pixi.js";
import { conMundo } from "./cara";

/** Lo que va escrito encima de un juego: con qué letra y en qué caja, la de siempre o la de la cara nueva del show (`cara.ts`). */

export const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
export const MONO = "ui-monospace, Consolas, monospace";
const TINTA = 0x191919;

/** La placa oscura de la cara nueva: un rótulo, el contador, una lista. Sin sombra dura: un borde fino que la separa de la noche. */
export function placaDelShow(g: Graphics, x: number, y: number, w: number, h: number, r: number, borde: number): Graphics {
  return g.roundRect(x, y, w, h, r).fill({ color: 0x171126, alpha: 0.94 }).stroke({ width: borde, color: 0x5a4c74, alignment: 1 });
}

/** Lo que dice el contador: en mayúsculas de máquina, como siempre, o con la cara nueva como se habla (Quedan 14 de 18). */
export const textoDelContador = (s: string): string => (conMundo() ? s.toLowerCase().replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase()) : s);
/** Con qué letra: la de máquina o, con la cara nueva, la de todo el show. */
export const letraDelContador = (): string => (conMundo() ? FONT : MONO);

/** La caja del contador de cada juego: la de siempre o, con la cara nueva, la placa oscura. */
export function cajaDelContador(g: Graphics, w: number, h: number, k: number, fondo = 0x221a33): void {
  g.clear();
  if (conMundo()) placaDelShow(g, 0, 0, w, h, 11 * k, 1.5 * k);
  else g.rect(5 * k, 5 * k, w, h).fill(TINTA).rect(0, 0, w, h).fill(fondo).stroke({ width: 3 * k, color: TINTA });
}
