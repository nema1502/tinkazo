/**
 * Constantes y errores del protocolo v3 (docs/protocolo-v3.md §2 y §12).
 *
 * Los errores 1 a 9 son los de la v2, con su número. Los nuevos van del 10 en adelante. Cuando el contrato v3 se despliegue,
 * estos números pasan a ser parte de su interfaz y no se renumeran nunca.
 */

/** Margen mínimo entre la hora de cierre del bloque del sello y el nacimiento del número, en segundos. */
export const MIN_MARGIN = 30;
/** Margen máximo que se puede pedir para una ronda a pedido. */
export const MAX_MARGIN = 600;
/** Margen de una ronda escrita de antemano: el de la v2. */
export const EXPLICIT_MARGIN = 30;
/** Lo más lejos que puede estar una ronda escrita, y el plazo de un evento: 45 días. */
export const MAX_LEAD = 45 * 86_400;
/** Premios más suplentes de una tanda: el mismo tope de la v2. */
export const MAX_PLACES = 300;
/** Cuántas líneas pueden quedar afuera en un evento, contando los lugares de la tanda que se sella. */
export const MAX_OUT = 1_024;
/** Tandas por evento. */
export const MAX_BATCHES = 64;
/** Cuentas de aparatos que se anotan además de la organizadora. */
export const MAX_DEVICES = 5;
/** Largo del texto corto, en bytes de UTF-8. */
export const MAX_META_BYTES = 160;
/** Días que el evento vive en la red después de su última ronda: de 1 a 30. */
export const MIN_TAIL_DAYS = 1;
export const MAX_TAIL_DAYS = 30;

/** Lo más lejos que puede estar la hora límite de un pedido, contando desde la hora del bloque: 10 minutos. */
export const MAX_VALIDITY = 600;

/**
 * Después de `ends_at`, una cuenta que no es de quien organiza cierra recién media hora después de que nació el número de la
 * última tanda (§5.5). Las ausencias de esa tanda solo se declaran al cerrar, y esa media hora es para llamar a quienes
 * ganaron y declararlas.
 */
export const CLOSE_GRACE = 1_800;

/** Banderas del evento. */
export const FLAG_FIXED_LIST = 1;
export const FLAG_DURABLE_KEY = 2;
/** El evento anuncia al abrir que puede tener tandas de otra vuelta con todos (§7.1). Sin ella, `pool: everyone` no vale. */
export const FLAG_EVERYONE_ROUNDS = 4;
export const KNOWN_FLAGS = FLAG_FIXED_LIST | FLAG_DURABLE_KEY | FLAG_EVERYONE_ROUNDS;

/**
 * Los tipos de los argumentos (§2): u32 para cantidades, lugares, líneas, tandas, márgenes, días y banderas, y u64 para
 * rondas, horas y el número de sala. Un valor que no entra en su tipo no llega al contrato: la red corta la llamada antes.
 */
export const U32_MAX = 0xffff_ffff;
export const U64_MAX = (1n << 64n) - 1n;

/** ¿Es un u32? */
export const isU32 = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= U32_MAX;
/** ¿Es un u64? En la referencia van siempre como BigInt, para no perder precisión por encima de 2^53. */
export const isU64 = (x: unknown): x is bigint => typeof x === "bigint" && x >= 0n && x <= U64_MAX;

/** Corta como la red una llamada con un argumento fuera de su tipo. */
export function assertU32(x: unknown, name: string): asserts x is number {
  if (!isU32(x)) throw new RangeError(`${name} no es un entero sin signo de 32 bits: la llamada no llega al contrato`);
}
export function assertU64(x: unknown, name: string): asserts x is bigint {
  if (!isU64(x)) throw new RangeError(`${name} no es un entero sin signo de 64 bits (BigInt): la llamada no llega al contrato`);
}

/** ¿Son 32 bytes escritos en hexadecimal? Va siempre en minúsculas: en mayúsculas no vale (§14). */
export const isHash = (h: unknown): h is string => typeof h === "string" && /^[0-9a-f]{64}$/.test(h);
export function assertHash(x: unknown, name: string): asserts x is string {
  if (!isHash(x)) throw new RangeError(`${name} no son 32 bytes en hexadecimal, en minúsculas: la llamada no llega al contrato`);
}

/** Etiquetas que separan cada cuenta de las demás. Se hashean en UTF-8, sin largo delante. */
export const TAG_EVENT = "tinkazo-v3/evento";
/** La del número de un evento con la clave durable: es otro número, que nace siempre con su marca (§5.1). */
export const TAG_DURABLE = "tinkazo-v3/durable";
export const TAG_ADD = "tinkazo-v3/suma";
/** La de la huella de quienes llegan desde la tanda 2, que lleva sal (§6). El contrato no la conoce: solo ve la huella. */
export const TAG_ARRIVALS = "tinkazo-v3/llegan";
/** La de la huella con que se elige en cada tanda (§7.2). */
export const TAG_DRAW = "tinkazo-v3/cuenta";

export const ERRORS = {
  NotFound: 1,
  AlreadyDrawn: 2,
  TooFewEntries: 3,
  BadWinnerCount: 4,
  RoundTooSoon: 5,
  RoundTooFar: 6,
  RoundNotReady: 7,
  InvalidSignature: 8,
  MetaTooLong: 9,
  EventExists: 10,
  NotOperator: 11,
  EventClosed: 12,
  WrongBatch: 13,
  PreviousRoundPending: 14,
  PreviousNotDrawn: 15,
  RequestExpired: 16,
  OutsideWindow: 17,
  ListMismatch: 18,
  BadDeclaration: 19,
  NotEnoughEligible: 20,
  BadArguments: 21,
  LimitExceeded: 22,
} as const;

export type ErrorName = keyof typeof ERRORS;

/** Lo que devuelve una llamada rechazada: el nombre y el número del error, como los daría el contrato. */
export interface Rejection {
  readonly ok: false;
  readonly error: ErrorName;
  readonly code: number;
}

export const reject = (error: ErrorName): Rejection => ({ ok: false, error, code: ERRORS[error] });
