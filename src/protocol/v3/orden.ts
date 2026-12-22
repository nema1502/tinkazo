/**
 * El orden de las llamadas de un recibo (docs/protocolo-v3.md §13.2, pasos 1 a 3).
 *
 * Los argumentos de un sello no dicen de qué apertura es. Con una clave común, que se puede volver a abrir cuando su evento
 * venció, el sello de la primera apertura encaja en el recibo de la segunda: mismo número, misma ventana, la firma vale y las
 * cuentas dan. Lo único que lo delata es que entró antes que la apertura. El contrato no da ese error porque en la red no puede
 * pasar, así que esto no es una comprobación de `EventV3`: va aparte.
 */

/** Dónde entró a la red una llamada del recibo. */
export interface CallPlace {
  readonly call: "open" | "seal" | "close";
  /** La tanda, en un sello. */
  readonly batch: number | null;
  /** El hash de su transacción. Si otra cuenta pagó la comisión, siempre el mismo de los dos: el de adentro. */
  readonly tx: string;
  /** La hora de cierre de su bloque, en segundos. */
  readonly time: bigint;
  /** Su bloque y su posición en él, si se saben. */
  readonly ledger?: number;
  readonly index?: number;
}

/**
 * En rojo:
 * - `before-previous`: entró antes que una llamada que en el recibo va antes, también que la apertura.
 * - `not-the-first`: la apertura traía la tanda 1 adentro, y el recibo muestra otra transacción como su sello.
 */
export interface OrderProblem {
  readonly kind: "before-previous" | "not-the-first";
  readonly call: CallPlace["call"];
  readonly batch: number | null;
}

/** ¿Entró `b` antes que `a`? Lo que no se sabe no se inventa: sin bloque, o sin posición en el mismo bloque, decide la hora. */
function isBefore(b: CallPlace, a: CallPlace): boolean {
  // Un contrato puede hacer varias llamadas en una sola transacción: el orden ya lo da ella.
  if (b.tx === a.tx) return false;
  if (b.time < a.time) return true;
  if (a.ledger === undefined || b.ledger === undefined) return false;
  if (b.ledger !== a.ledger) return b.ledger < a.ledger;
  return a.index !== undefined && b.index !== undefined && b.index < a.index;
}

/**
 * Las llamadas en el orden del recibo: la apertura, los sellos desde la tanda 1 y el cierre. `firstInOpening` dice si la
 * apertura traía `first`: entonces la tanda 1 es esa y ninguna otra. Sin problemas, nada.
 */
export function orderProblems(calls: readonly CallPlace[], firstInOpening: boolean): OrderProblem[] {
  const problems: OrderProblem[] = [];
  const opening = calls[0];
  if (!opening || opening.call !== "open") throw new RangeError("la primera llamada de un recibo es la apertura");
  let latest = opening;
  for (const c of calls.slice(1)) {
    if (firstInOpening && c.call === "seal" && c.batch === 1 && c.tx !== opening.tx) problems.push({ kind: "not-the-first", call: c.call, batch: c.batch });
    // Contra la última de todas las que van antes, así una sola llamada vieja no tapa a la que sigue.
    if (isBefore(c, latest)) problems.push({ kind: "before-previous", call: c.call, batch: c.batch });
    else latest = c;
  }
  return problems;
}

/**
 * En rojo: lo que entró después del último bloque de un contrato oficial retirado (§13.1), también en un evento abierto antes.
 * Grabar vale siempre, así que las grabaciones no van acá. Una llamada sin su bloque no se puede dar por buena: lanza.
 */
export function afterLastLedger(calls: readonly CallPlace[], lastLedger: number | null): CallPlace[] {
  if (lastLedger === null) return [];
  return calls.filter((c) => {
    if (c.ledger === undefined) throw new RangeError("en un contrato retirado hace falta el bloque de cada llamada");
    return c.ledger > lastLedger;
  });
}

/** Un evento, como se anuncia y como se compara: las tres cosas juntas (§5.1). */
export interface EventIdentity {
  readonly net: string;
  readonly contract: string;
  /** El número del evento, 32 bytes en hexadecimal. */
  readonly id: string;
}

/** En rojo: qué no es lo anunciado. El mismo número se puede abrir una vez en cada contrato y en cada red. */
export function announcedProblems(event: EventIdentity, announced: EventIdentity): (keyof EventIdentity)[] {
  return (["net", "contract", "id"] as const).filter((k) => event[k] !== announced[k]);
}
