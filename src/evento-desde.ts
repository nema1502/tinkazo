/**
 * Desde cuándo un evento entero cuenta como uno: el 23 de diciembre de 2026 a las 20:30 de Bolivia.
 *
 * Es el único lugar donde se escribe la hora. Si la salida se corre, se cambia acá, y `evento-desde.test.ts` dice qué textos llevan el
 * día. Tiene que ser la hora en que el servicio empieza a contar así, o una anterior: desde ahí, mostrar solo una parte de la noche sale
 * gratis, y el tramo en que la página del evento lo marca empieza más temprano (`noche.ts`).
 *
 * En segundos, como la hora de un sello. Sin imports.
 */
export const EVENTO_COMO_UNO_DESDE_S = Date.parse("2026-12-23T20:30:00-04:00") / 1000;

/** Su día en Bolivia (AAAA-MM-DD): desde cuándo valen los Términos con la regla (`alta-textos-con-cobro.ts`). */
export const DIA_DEL_EVENTO_COMO_UNO = new Date((EVENTO_COMO_UNO_DESDE_S - 4 * 3_600) * 1000).toISOString().slice(0, 10);
