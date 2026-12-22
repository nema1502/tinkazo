/** Qué escena toca en cada cuadro, y en qué segundo suyo. Puro. */

import { CUADROS_POR_SEGUNDO } from "./tipos";

/** Lo que dura el cierre y la apertura de la pantalla entre dos escenas, en segundos. */
const TELON = 0.2;

export interface Guion {
  readonly cuadros: number;
  readonly segundos: number;
  /** En qué segundo empieza cada escena. */
  readonly empieza: readonly number[];
  en(cuadro: number): MomentoDelVideo;
}
export interface MomentoDelVideo {
  readonly escena: number;
  /** Los segundos desde que empezó esa escena. */
  readonly t: number;
  /** Cuánto lleva cerrada la pantalla para pasar a la que sigue, y cuánto le falta abrirse a la que empieza. De 0 a 1. */
  readonly cierra: number;
  readonly abre: number;
}

/** Las escenas en fila. La última, quien ganó, aparece de golpe: no se abre de a poco. */
export function guionDe(duran: readonly number[]): Guion {
  const tramos = duran.map((s) => Math.round(s * CUADROS_POR_SEGUNDO)), desde = tramos.map((_, i) => tramos.slice(0, i).reduce((a, b) => a + b, 0)), cuadros = tramos.reduce((a, b) => a + b, 0);
  const corto = Math.round(TELON * CUADROS_POR_SEGUNDO), ultima = duran.length - 1;
  return {
    cuadros, segundos: cuadros / CUADROS_POR_SEGUNDO, empieza: desde.map((n) => n / CUADROS_POR_SEGUNDO),
    en(cuadro) {
      const escena = Math.max(0, desde.filter((n) => cuadro >= n).length - 1), va = cuadro - (desde[escena] ?? 0), falta = (tramos[escena] ?? 0) - va;
      return {
        escena, t: va / CUADROS_POR_SEGUNDO,
        cierra: escena < ultima ? Math.max(0, (corto + 1 - falta) / corto) : 0,
        abre: escena > 0 && escena < ultima ? Math.max(0, 1 - (va + 1) / corto) : 0,
      };
    },
  };
}
