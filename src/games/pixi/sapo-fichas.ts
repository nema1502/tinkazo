import type { Point } from "./sapo-plan";
import { tamDeRanita } from "./sapo-coro";

/* ============================================================================ los nombres de la mesa */

/** Cuánto se separa el nombre del centro de su agujero, en radios: en un celular las ranitas son más grandes. */
export const AL_LADO_CELULAR = 1.72;
const alLado = (parado: boolean): number => (parado ? AL_LADO_CELULAR : 1.5);

/** Dónde va el nombre del agujero `h`: afuera, del lado opuesto al sapo y pegado al aro, en unidades de la mesa. */
export function puntoDelNombre(h: Point, holeR: number, parado: boolean): Point {
  const k = 1 + (holeR * alLado(parado)) / (Math.hypot(h.x, h.y) || 1);
  return { x: h.x * k, y: h.y * k };
}

/**
 * El mismo lugar con su altura, para la cámara del 3D: el del fondo, al medio, va sobre la cabeza de su ranita. Los demás, al costado de la
 * suya, y los de atrás a la altura de la cabeza.
 */
export function nombreEnEl3D(h: Point, holeR: number, parado: boolean): Point & { alto: number } {
  const p = puntoDelNombre(h, holeR, parado), R = holeR * tamDeRanita(parado);
  if (h.y >= -0.6) return { ...p, alto: 0 };
  return Math.abs(h.x) <= 0.35 ? { x: p.x, y: h.y, alto: R * 2.05 } : { ...p, alto: R * 0.9 };
}

/**
 * Por dónde se agarra la ficha: por su borde de adentro. A la derecha crece hacia la derecha, a la izquierda hacia la izquierda, y arriba y
 * abajo se centra. Centrada, una ancha volvía sobre su propio agujero. `aire` es cuánto se aparta la del medio (`apartarDelMedio`).
 */
export function anclaDelNombre(h: Point, aire = 0): { ax: number; ay: number } {
  const d = Math.hypot(h.x, h.y) || 1, ux = h.x / d, uy = h.y / d;
  return { ax: ux > 0.35 ? 0 : ux < -0.35 ? 1 : 0.5, ay: uy < -0.6 && Math.abs(ux) <= 0.35 ? 1 + aire : uy > 0.6 ? -aire : 0.5 };
}

/**
 * En un celular, el nombre de arriba y el de abajo, al medio, caían encima de los de sus vecinos: cuánto se aparta cada uno de su agujero,
 * en altos de ficha, lo justo para quedar en otro renglón. Cada ficha, con su punto, su ancla y su ancho. `alto` es el de todas.
 */
export function apartarDelMedio(fichas: readonly (Point & { ax: number; ay: number; w: number })[], alto: number): number[] {
  const cajas = fichas.map((f) => ({ ...f, x0: f.x - f.w * f.ax, x1: f.x + f.w * (1 - f.ax), y0: f.y - alto * f.ay, y1: f.y + alto * (1 - f.ay) }));
  return cajas.map((c) => {
    if (c.ax !== 0.5 || c.ay === 0.5) return 0;
    let aire = 0;
    for (const v of cajas) {
      if (v === c || v.x1 <= c.x0 || v.x0 >= c.x1 || v.y1 <= c.y0 || v.y0 >= c.y1) continue;
      aire = Math.max(aire, (c.ay === 1 ? c.y1 - v.y0 : v.y1 - c.y0) / alto);
    }
    return aire;
  });
}

/* ============================================================================ las de las coronadas */

/**
 * Dónde va la ficha de cada coronada cuando hay varios premios: arriba de su corona, y de nadie más. Puro, sin Pixi ni DOM.
 *
 * Se acomodan del primer lugar para abajo: la del primero queda siempre pegada a su ranita, y son las otras las que se corren un renglón
 * si la pisan. La que ni así entra no se dibuja, porque una ficha dos renglones más arriba cae sobre la cara de alguien del público y
 * parece su nombre. Nadie se pierde: el cartel los dice a todos.
 */
export interface FichaPuesta {
  x0: number;
  x1: number;
  /** El centro, a lo alto. */
  y: number;
}

/** A qué altura va la ficha que quiere ir en `f`, con las que ya están en `puestas`, o null si no hay lugar al lado de su ranita. `alto` es lo que ocupa un renglón. */
export function renglonDeLaFicha(f: FichaPuesta, puestas: readonly FichaPuesta[], alto: number): number | null {
  const choca = (y: number): FichaPuesta | undefined => puestas.find((p) => f.x0 < p.x1 && f.x1 > p.x0 && Math.abs(y - p.y) < alto - 1e-6);
  const una = choca(f.y);
  if (!una) return f.y;
  // Un renglón arriba de la que la pisa. Si para eso se va lejos de la suya, o ahí hay otra, no va.
  const arriba = una.y - alto;
  return f.y - arriba <= alto * 1.2 && !choca(arriba) ? arriba : null;
}
