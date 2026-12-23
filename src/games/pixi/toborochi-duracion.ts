import { hastaDondeLlega } from "../../estiramiento";

/**
 * Cuánto dura de verdad El Toborochi, sin el plan: lo que el selector de duración promete antes de jugar (`src/duraciones.ts`, que carga la
 * portada). Solo cuentas, sin Pixi, sin el kit y sin el DOM.
 *
 * El juego apunta a la duración elegida, pero nadie lo estira ni lo apura más de lo que se deja (`src/estiramiento.ts`). Con mucha gente hay
 * más ráfagas de las que entran en Rápido, y entre dos o tres personas no hay tanto para contar como pide Épico: ahí se dice lo que va a durar, y el
 * juego no cambia. `toborochi-duracion.test.ts` lo compara con el plan.
 */

/** Los segundos que no se estiran: el golpe, el cartel de quien gana y la tarjeta de cómo se juega. */
const FIJOS = 0.9 + 3 + 3.5;

/** Cuántas ráfagas hay con `n` personas (`olasPara`, en el plan). */
const rafagas = (n: number): number => (n <= 2 ? 1 : n <= 7 ? 2 : n <= 18 ? 3 : n <= 42 ? 4 : n <= 102 ? 5 : 6);

/** Lo que dura sin estirar y hasta el golpe, en la mitad de lo que mueven los arcos: florece, los nombres, las ráfagas con sus calmas, quedan dos y el colibrí. */
export function duracionBase(n: number): number {
  const r = rafagas(n), nombres = n <= 64 ? Math.ceil(n / 8) * 1.5 : 0.4;
  return 2.5 + nombres + r * 2.8 + Math.min(r * 0.8, 0.12 * (n - 2)) + (r - 1) + 1.2 + 1.1 + 3.5;
}

/** Los segundos de show con `n` personas si la duración elegida apunta a `meta`: esa, o la más cercana a la que el juego llega. */
export function segundosToborochi(meta: number, n: number): number {
  return n >= 2 ? hastaDondeLlega(meta, duracionBase(n), FIJOS) : meta;
}
