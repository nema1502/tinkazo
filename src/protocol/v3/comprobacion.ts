import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { canonicalList, listHash } from "../canonical";
import { FLAG_DURABLE_KEY } from "./constantes";
import type { BatchState, EventV3 } from "./evento";
import { chainCommitment } from "./lista";
import { roundTimeOf } from "./ronda";
import { arrivalsHash } from "./sal";

/**
 * Lo que mira quien comprueba un recibo después de rehacer el evento (docs/protocolo-v3.md §13.2), con lo que tiene la
 * referencia: la lista, las tandas y el cierre. Lo que sale de la red (los sobres, las horas de los bloques, el estado, las
 * otras aperturas) lo mira la página.
 */

/** En rojo: la lista del recibo no es la que se selló. */
export type ListProblem =
  /** No es canónica: alguien está dos veces, o una línea no es como se hashea. */
  | { readonly kind: "not-canonical" }
  /** No tiene exactamente las líneas de la última tanda sellada. Una de más también es rojo: esa persona nunca estuvo. */
  | { readonly kind: "count"; readonly sealed: number; readonly lines: number }
  /**
   * La huella de esa tanda no da con las primeras líneas de la lista. Con `missingSalt`, el recibo no trae la sal de quienes
   * llegaron en ella: puede ser la lista de verdad, y no hay con qué probarlo.
   */
  | { readonly kind: "commitment"; readonly batch: number; readonly missingSalt?: true };

/** La huella de una tanda de esa lista, partiendo de la huella sellada de la anterior (§6). `null` si la sal no vale. */
function commitmentFrom(previous: BatchState | undefined, b: BatchState, list: readonly string[], salt: string | undefined): string | null {
  if (!previous) return bytesToHex(listHash(list.slice(0, b.count)));
  if (b.count === previous.count) return bytesToHex(previous.commitment);
  const arrived = list.slice(previous.count, b.count);
  try {
    return bytesToHex(chainCommitment(previous.commitment, salt === undefined ? listHash(arrived) : arrivalsHash(arrived, salt), b.count));
  } catch {
    return null;
  }
}

/**
 * La lista final contra el evento rehecho. `salts` trae, por número de tanda, la sal de quienes llegaron (§6). Cada tanda se
 * rehace desde la huella sellada de la anterior: si a una le falta la sal o no da, las que siguen se comprueban igual. Sin
 * problemas, nada.
 */
export function listProblems(finalList: readonly string[], event: EventV3, salts: ReadonlyMap<number, string> = new Map()): ListProblem[] {
  const problems: ListProblem[] = [];
  const canonical = canonicalList(finalList.join("\n"));
  if (canonical.length !== finalList.length || canonical.some((line, i) => line !== finalList[i])) problems.push({ kind: "not-canonical" });
  const sealed = event.batches[event.batches.length - 1]?.count ?? 0;
  if (sealed !== finalList.length) problems.push({ kind: "count", sealed, lines: finalList.length });
  // Con menos líneas que las selladas no hay con qué rehacer todas las huellas: se comparan las que se pueden.
  event.batches.forEach((b, i) => {
    if (b.count > finalList.length) return;
    const previous = event.batches[i - 1];
    const salt = salts.get(b.batch);
    if (commitmentFrom(previous, b, finalList, salt) === bytesToHex(b.commitment)) return;
    const missingSalt = previous !== undefined && b.count > previous.count && salt === undefined;
    problems.push({ kind: "commitment", batch: b.batch, ...(missingSalt ? { missingSalt } : {}) });
  });
  return problems;
}

/**
 * En amarillo: las tandas que sumaron gente sin sal, y cuya huella da así. La lista está probada, pero quien llegó en esa tanda
 * se puede adivinar probando nombres (§6).
 */
export function bareArrivals(finalList: readonly string[], event: EventV3, salts: ReadonlyMap<number, string> = new Map()): number[] {
  return event.batches
    .filter((b, i) => {
      const previous = event.batches[i - 1];
      if (!previous || b.count === previous.count || b.count > finalList.length || salts.has(b.batch)) return false;
      return commitmentFrom(previous, b, finalList, undefined) === bytesToHex(b.commitment);
    })
    .map((b) => b.batch);
}

const openingOf = (event: EventV3): Extract<EventV3["published"][number], { name: "opened" }>["data"] => {
  const opened = event.published[0];
  if (opened?.name !== "opened") throw new RangeError("el evento no está abierto");
  return opened.data;
};

/**
 * Las bases contra la huella de la apertura (`terms`, §5.2). `terms` son los bytes del archivo o del texto en UTF-8 que trae el
 * recibo, o null si no los trae.
 * - `mismatch`, en rojo: no son las bases que se anunciaron al abrir. También si el evento se abrió sin huella de bases.
 * - `missing`, en amarillo: hay una huella y nadie sabe de qué.
 */
export function termsNotice(event: EventV3, terms: Uint8Array | null): "mismatch" | "missing" | null {
  const hash = hexToBytes(openingOf(event).terms);
  const none = hash.every((b) => b === 0);
  if (terms === null) return none ? null : "missing";
  return bytesToHex(sha256(terms)) === bytesToHex(hash) ? null : "mismatch";
}

/**
 * Un evento que se anunció como un solo sorteo tiene que tener las dos cosas en su apertura (§5.4): la clave durable, que deja
 * abrirlo una vez, y una sola tanda como tope. En amarillo si le falta alguna.
 */
export interface SingleDrawNotice {
  readonly durable: boolean;
  /** El tope de tandas: 64 si la apertura no lo limitó. */
  readonly maxBatches: number;
}

export function singleDrawNotice(event: EventV3): SingleDrawNotice | null {
  const { flags, max_batches: maxBatches } = openingOf(event);
  const durable = (flags & FLAG_DURABLE_KEY) !== 0;
  return durable && maxBatches === 1 ? null : { durable, maxBatches };
}

/**
 * En amarillo: el recibo no trae el cierre, así que nadie sabe si falta algo. Nunca es verde a secas. Puede haber ausencias
 * de la última tanda que no se ven, y si el evento podía tener más tandas (`moreBatches`), también tandas.
 */
export interface EndNotice {
  readonly batches: number;
  readonly moreBatches: boolean;
}

export function endNotice(event: EventV3): EndNotice | null {
  if (!event.isOpen || event.isClosed) return null;
  return { batches: event.batches.length, moreBatches: event.batches.length < event.maxBatches };
}

/**
 * En amarillo: tandas selladas sin su resultado, con el número ya nacido a la hora `now` (segundos). El resultado existe, se
 * grabe o no: `selectedBy` lo calcula con la firma de su ronda. Que falte en el recibo no quiere decir que no hubo sorteo.
 */
export function undrawnNotices(event: EventV3, now: bigint): number[] {
  return event.batches.filter((b) => b.selected === null && now >= roundTimeOf(b.round)).map((b) => b.batch);
}
