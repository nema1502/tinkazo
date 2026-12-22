import { GENESIS_TIME, PERIOD } from "../quicknet-hora";
import { EXPLICIT_MARGIN, MAX_LEAD, MAX_MARGIN, MIN_MARGIN, U64_MAX, assertU64, type ErrorName } from "./constantes";

/**
 * La ronda de cada tanda (docs/protocolo-v3.md §4).
 *
 * `T` es siempre la hora de cierre del bloque del sello en segundos enteros. Desde el protocolo 30 la red guarda también
 * los milisegundos: `T` es esa hora truncada, nunca redondeada.
 *
 * Las rondas y las horas son u64 y van como BigInt. Las cuentas se hacen sin tope, como el contrato en 128 bits: ninguna
 * suma de horas desborda (§2).
 */

const G = BigInt(GENESIS_TIME);
const P = BigInt(PERIOD);

/** La hora de cierre en segundos enteros, a partir de la hora en milisegundos. */
export function closeTimeOfMs(closeTimeMs: bigint): bigint {
  assertU64(closeTimeMs, "la hora en milisegundos");
  return closeTimeMs / 1000n;
}

/** Instante en que nace la ronda `round` (desde 1), sin tope: puede pasar de u64. */
export function roundTimeOf(round: bigint): bigint {
  if (typeof round !== "bigint" || round < 1n) throw new RangeError("la ronda va desde 1");
  return G + (round - 1n) * P;
}

/**
 * La lectura `round_time` del contrato (§9.4), como en la v2: la ronda 0 da el génesis, y una hora que no entra en u64 da el
 * mayor u64. Es para mostrar una hora: las comprobaciones usan `roundTimeOf`, sin tope.
 */
export function readRoundTime(round: bigint): bigint {
  assertU64(round, "la ronda");
  const t = round === 0n ? G : roundTimeOf(round);
  return t > U64_MAX ? U64_MAX : t;
}

/** La lectura `round_at` del contrato (§9.4), como en la v2: la última ronda que ya nació a esa hora, o 1 antes del génesis. */
export function readRoundAt(time: bigint): bigint {
  assertU64(time, "la hora");
  return time < G ? 1n : (time - G) / P + 1n;
}

/** ¿El margen de una ronda a pedido está entre 30 y 600 segundos? */
export function marginOk(margin: number): boolean {
  return Number.isInteger(margin) && margin >= MIN_MARGIN && margin <= MAX_MARGIN;
}

/**
 * Ronda a pedido: la primera ronda que nace `margin` segundos o más después de `T`.
 *
 * `r = ⌈(T + margin − génesis) / 3⌉ + 1`, que en enteros es `⌊(T + margin − génesis + 2) / 3⌋ + 1`. Siempre entra en u64.
 */
export function onDemandRound(closeTime: bigint, margin: number): bigint {
  assertU64(closeTime, "la hora de cierre");
  if (closeTime < G) throw new RangeError("la hora de cierre tiene que ser posterior al génesis");
  if (!marginOk(margin)) throw new RangeError(`el margen va de ${MIN_MARGIN} a ${MAX_MARGIN} segundos`);
  return (closeTime + BigInt(margin) - G + P - 1n) / P + 1n;
}

/**
 * Una ronda escrita de antemano: entre 30 segundos y 30 días después de `T`, como en la v2. Devuelve el error o null.
 *
 * En este orden: una ronda menor que 1 es `RoundTooSoon` sin calcular su hora. Una ronda cuya hora no entra en u64 es
 * `RoundTooFar`, aunque `T` esté tan cerca del máximo que, contada sin tope, quedaría a menos de 30 segundos: una ronda
 * enorme nunca da `RoundTooSoon`. Después, los dos bordes de la v2.
 */
export function explicitRoundProblem(closeTime: bigint, round: bigint): ErrorName | null {
  assertU64(closeTime, "la hora de cierre");
  assertU64(round, "la ronda");
  if (round < 1n) return "RoundTooSoon";
  const t = roundTimeOf(round);
  if (t > U64_MAX) return "RoundTooFar";
  if (t < closeTime + BigInt(EXPLICIT_MARGIN)) return "RoundTooSoon";
  if (t > closeTime + BigInt(MAX_LEAD)) return "RoundTooFar";
  return null;
}
