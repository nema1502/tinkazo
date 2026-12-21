import { bytesToHex } from "@noble/hashes/utils.js";
import { resolveAbsences } from "./ausencias";
import type { EventV3 } from "./evento";
import { programHash } from "./lista";

/**
 * Lo que la página de comprobación muestra en amarillo (docs/protocolo-v3.md §8.2 y §13.2): cosas que la red deja hacer y
 * que no se pueden probar, así que quedan a la vista. Al final, lo que publica el contrato en cada llamada (§9.3).
 *
 * Una ausencia se declara después de conocer el número de su tanda, y el contrato no puede saber si la persona estaba: es
 * la palabra de quien organiza. Con suplentes, quien declara puede elegir quién se lleva el premio entre los que salieron,
 * o dejarlo sin dueño. Por eso cada ausencia declarada sale en el comprobante, con su lugar y con quién recibió el premio.
 */

export interface AbsenceNotice {
  readonly batch: number;
  /** El lugar declarado ausente: su posición en la tanda (primero los premios, después los suplentes). */
  readonly place: number;
  /** La línea de la lista que se declaró ausente. */
  readonly line: number;
  /** El premio que cambió de manos, por su posición en la tanda. */
  readonly prize: number;
  /** La línea que recibió ese premio, o null si se acabaron los suplentes y quedó sin dueño. */
  readonly to: number | null;
}

/** Cada ausencia declarada de cada tanda grabada, en el orden en que se tocó No está. */
export function absenceNotices(event: EventV3): AbsenceNotice[] {
  const notices: AbsenceNotice[] = [];
  for (const b of event.batches) {
    if (b.selected === null || b.absent === null) continue;
    const selected = b.selected;
    let before = resolveAbsences(b.prizes, b.alternates, []);
    for (let k = 0; k < b.absent.length; k++) {
      const after = resolveAbsences(b.prizes, b.alternates, b.absent.slice(0, k + 1));
      if (before === null || after === null) throw new RangeError("una ausencia guardada que no sigue la regla");
      const prize = after.owners.findIndex((o, p) => o !== before?.owners[p]);
      const owner = after.owners[prize];
      const place = b.absent[k] as number;
      notices.push({
        batch: b.batch,
        place,
        line: selected[place] as number,
        prize,
        to: owner === null || owner === undefined ? null : (selected[owner] as number),
      });
      before = after;
    }
  }
  return notices;
}

/**
 * Las tandas de otra vuelta con todos (§7.1), que la página muestra marcadas: en ellas volvieron a entrar quienes ya
 * habían ganado, también quien se declaró ausente. Solo pasan en un evento que lo anunció al abrir (`EVERYONE_ROUNDS`).
 */
export interface EveryoneNotice {
  readonly batch: number;
  /** Las líneas que ya habían ganado y volvieron a poder salir en esta tanda, de menor a mayor. Los retirados no vuelven. */
  readonly returned: readonly number[];
}

/** Cada tanda sellada como otra vuelta con todos, con quiénes volvieron a entrar. */
export function everyoneNotices(event: EventV3): EveryoneNotice[] {
  return event.batches.filter((b) => b.pool === "everyone").map((b) => ({ batch: b.batch, returned: [...b.returned] }));
}

/**
 * El programa de cada tanda frente a su texto (§8.4 y §13.2):
 * - `missing`, en amarillo: una tanda de varios premios cuyo texto no vino en el recibo. El orden de los premios quedó
 *   comprometido en la red, pero no está publicado.
 * - `mismatch`, en rojo: el texto vino y no da la huella sellada (otro orden, otra cantidad que los premios, o una etiqueta
 *   que no vale).
 * Una tanda de un premio sin texto no avisa nada: no hay orden que fijar.
 */
export interface ProgramNotice {
  readonly batch: number;
  readonly status: "missing" | "mismatch";
}

/** `labels` trae, por número de tanda, las etiquetas del programa que vinieron en el recibo. */
export function programNotices(event: EventV3, labels: ReadonlyMap<number, readonly string[]>): ProgramNotice[] {
  const notices: ProgramNotice[] = [];
  for (const b of event.batches) {
    const text = labels.get(b.batch);
    if (text === undefined) {
      if (b.prizes >= 2) notices.push({ batch: b.batch, status: "missing" });
      continue;
    }
    let hash: string | null = null;
    try {
      hash = bytesToHex(programHash(text));
    } catch {
      hash = null;
    }
    if (text.length !== b.prizes || hash !== b.program) notices.push({ batch: b.batch, status: "mismatch" });
  }
  return notices;
}

/**
 * Lo que publica el contrato (§9.3), con los nombres de la red. Cada aviso es un `#[contractevent]`: sus temas son el
 * nombre del aviso y después los campos marcados como tema, y el resto va en el dato, como mapa. Una llamada que falla no
 * publica nada.
 */
export type Published =
  | {
      readonly name: "opened";
      readonly topics: { readonly id: string; readonly organizer: string; readonly batch?: undefined };
      readonly data: {
        readonly room: bigint;
        readonly devices: readonly string[];
        readonly flags: number;
        /** El tope que queda, de 1 a 64: un 0 en los argumentos se publica como 64. */
        readonly max_batches: number;
        readonly not_before: bigint;
        readonly ends_at: bigint;
        readonly tail_days: number;
        readonly list_lock: { readonly hash: string; readonly count: number } | null;
        readonly terms: string;
        readonly meta: string;
        readonly valid_until: bigint;
      };
    }
  | {
      readonly name: "sealed";
      readonly topics: { readonly id: string; readonly batch: number };
      readonly data: {
        readonly by: string;
        readonly round: bigint;
        readonly count: number;
        readonly commitment: string;
        readonly add_count: number;
        readonly add_hash: string;
        readonly retire: readonly number[];
        readonly absent: readonly number[];
        readonly prizes: number;
        readonly alternates: number;
        /** Otra vuelta con todos: la marca de la tanda. */
        readonly everyone: boolean;
        readonly program: string;
        readonly meta: string;
        readonly valid_until: bigint;
      };
    }
  | {
      readonly name: "drawn";
      readonly topics: { readonly id: string; readonly batch: number };
      readonly data: { readonly round: bigint; readonly randomness: string; readonly selected: readonly number[] };
    }
  | {
      readonly name: "closed";
      readonly topics: { readonly id: string; readonly batch?: undefined };
      readonly data: { readonly by: string; readonly batches: number; readonly absent: readonly number[] };
    };
