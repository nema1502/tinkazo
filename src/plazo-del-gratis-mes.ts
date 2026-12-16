import { inicioDelMesQueVieneDeBolivia } from "./alta-textos-con-cobro";

/**
 * Hasta cuándo vale lo que el sitio sabe del gratis por mes mientras el servicio no dice su plazo (`gratisMes.faltaMs`).
 *
 * El servicio cuenta el mes del regalo con `instanteDelGratisMes` (`workers/patrocinio/src/config.ts`): en las últimas 24
 * horas del mes de Bolivia ya cuenta el mes que empieza. Su cambio de mes es entonces 24 horas antes del fin del mes de
 * Bolivia, y el sitio lo calcula igual, con el reloj de este aparato. Va aparte de `alta-textos-con-cobro.ts` para que no
 * pese en las páginas que importan los textos y no usan esto.
 */

/** Cuánto antes del fin del mes de Bolivia el servicio ya cuenta el mes siguiente: su mismo `ANTICIPO_GRATIS_MES_MS`. */
export const ANTICIPO_GRATIS_MES_MS = 24 * 3_600_000;

/**
 * El primer instante (ms UTC) en que, visto desde `ms`, el servicio ya cuenta otro mes del gratis por mes: lo mismo que
 * `ms + faltaMs + 1` con el `faltaMs` que dice el servicio a esa hora. Hasta un milisegundo antes vale lo sabido. En las
 * últimas 24 horas del mes de Bolivia el cambio de ese mes ya pasó, y el que sigue es el del mes que empieza.
 */
export function hastaDelGratisMes(ms: number): number {
  const cambio = inicioDelMesQueVieneDeBolivia(ms) - ANTICIPO_GRATIS_MES_MS;
  const siguiente = ms <= cambio ? cambio : inicioDelMesQueVieneDeBolivia(ms + ANTICIPO_GRATIS_MES_MS) - ANTICIPO_GRATIS_MES_MS;
  return siguiente + 1;
}
