/** Qué escena toca en cada cuadro, y en qué segundo suyo. Puro. Todo corte es seco: cae en un golpe de la música. */

import { CUADROS_POR_SEGUNDO } from "./tipos";

export interface Guion {
  readonly cuadros: number;
  readonly segundos: number;
  /** En qué segundo empieza cada escena. */
  readonly empieza: readonly number[];
  /** La escena de un cuadro y los segundos desde que empezó. */
  en(cuadro: number): { readonly escena: number; readonly t: number };
}

/** Las escenas en fila. */
export function guionDe(duran: readonly number[]): Guion {
  const tramos = duran.map((s) => Math.round(s * CUADROS_POR_SEGUNDO)), desde = tramos.map((_, i) => tramos.slice(0, i).reduce((a, b) => a + b, 0)), cuadros = tramos.reduce((a, b) => a + b, 0);
  return {
    cuadros, segundos: cuadros / CUADROS_POR_SEGUNDO, empieza: desde.map((n) => n / CUADROS_POR_SEGUNDO),
    en(cuadro) {
      const escena = Math.max(0, desde.filter((n) => cuadro >= n).length - 1);
      return { escena, t: (cuadro - (desde[escena] ?? 0)) / CUADROS_POR_SEGUNDO };
    },
  };
}
