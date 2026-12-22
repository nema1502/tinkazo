/**
 * El ritmo del pase de tarjetas del selector de juegos. La pauta de accesibilidad pide que lo que se mueve solo no pase
 * de 5 segundos: la vuelta entera reparte `PASE_VUELTA_MS` entre todas las tarjetas, así que con más juegos cada una
 * pasa más rápido y el total no crece. Sumada la salida de la última (`PASE_SALIDA_MS`), queda por debajo de los 5 s.
 */

/** Lo que dura la vuelta, de la primera tarjeta a la última, sea cual sea la cantidad. */
export const PASE_VUELTA_MS = 4000;
/** Lo más que se queda una tarjeta adelante, con pocas tarjetas. */
export const PASE_PASO_MAX_MS = 1500;
/** Lo que tarda la última tarjeta en volver a su lugar (la transición del CSS) antes de que el panel suelte la marca. */
export const PASE_SALIDA_MS = 600;

/** Cuánto se queda adelante cada tarjeta, para que la vuelta entera no pase de `PASE_VUELTA_MS`. */
export function pasoDelPase(cuantas: number): number {
  return Math.min(PASE_PASO_MAX_MS, PASE_VUELTA_MS / Math.max(1, cuantas));
}
