import { GENESIS_TIME, PERIOD, roundTime } from "../quicknet-hora";
import { EXPLICIT_MARGIN, MAX_LEAD, MAX_MARGIN, MIN_MARGIN, type ErrorName } from "./constantes";

/**
 * La ronda de cada tanda (docs/protocolo-v3.md §4).
 *
 * `T` es siempre la hora de cierre del bloque del sello en segundos enteros. Desde el protocolo 30 la red guarda también
 * los milisegundos: `T` es esa hora truncada, nunca redondeada.
 */

/** La hora de cierre en segundos enteros, a partir de la hora en milisegundos. */
export function closeTimeOfMs(closeTimeMs: number): number {
  if (!Number.isSafeInteger(closeTimeMs) || closeTimeMs < 0) throw new RangeError("la hora en milisegundos tiene que ser un entero");
  return Math.floor(closeTimeMs / 1000);
}

/** ¿El margen de una ronda a pedido está entre 30 y 600 segundos? */
export function marginOk(margin: number): boolean {
  return Number.isInteger(margin) && margin >= MIN_MARGIN && margin <= MAX_MARGIN;
}

/**
 * Ronda a pedido: la primera ronda que nace `margin` segundos o más después de `T`.
 *
 * `r = ⌈(T + margin − génesis) / 3⌉ + 1`, que en enteros es `⌊(T + margin − génesis + 2) / 3⌋ + 1`.
 */
export function onDemandRound(closeTime: number, margin: number): number {
  if (!Number.isSafeInteger(closeTime) || closeTime < GENESIS_TIME) throw new RangeError("la hora de cierre tiene que ser un entero posterior al génesis");
  if (!marginOk(margin)) throw new RangeError(`el margen va de ${MIN_MARGIN} a ${MAX_MARGIN} segundos`);
  return Math.floor((closeTime + margin - GENESIS_TIME + PERIOD - 1) / PERIOD) + 1;
}

/** Una ronda escrita de antemano: entre 30 segundos y 30 días después de `T`, como en la v2. Devuelve el error o null. */
export function explicitRoundProblem(closeTime: number, round: number): ErrorName | null {
  if (!Number.isSafeInteger(round) || round < 1) return "RoundTooSoon";
  const t = roundTime(round);
  if (t < closeTime + EXPLICIT_MARGIN) return "RoundTooSoon";
  if (t > closeTime + MAX_LEAD) return "RoundTooFar";
  return null;
}
