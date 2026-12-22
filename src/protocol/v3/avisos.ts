import { bytesToHex } from "@noble/hashes/utils.js";
import { resolveAbsences } from "./ausencias";
import type { EventV3 } from "./evento";
import { programHash } from "./lista";
import { groupsByLine } from "./participaciones";
import { roundTimeOf } from "./ronda";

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
  /** Cuántos segundos después de que nació el número de esa tanda se declaró. En la última puede ser días después (§8.2). */
  readonly secondsAfter: bigint;
  /**
   * Esa persona ya tenía otro premio en la tanda, con otra de sus participaciones (§8.5). Está en la sala: se muestra «Ya había
   * ganado en esta tanda», nunca que no estaba. Solo se sabe con la lista.
   */
  readonly repeated?: true;
}

/** Cada ausencia declarada de cada tanda grabada, en el orden en que se tocó No está. `finalList` da los grupos. */
export function absenceNotices(event: EventV3, finalList: readonly string[] = []): AbsenceNotice[] {
  const notices: AbsenceNotice[] = [];
  const groups = groupsByLine(finalList);
  for (const b of event.batches) {
    if (b.selected === null || b.absent === null || b.absentAt === null) continue;
    const selected = b.selected;
    let before = resolveAbsences(b.prizes, b.alternates, []);
    for (let k = 0; k < b.absent.length; k++) {
      const after = resolveAbsences(b.prizes, b.alternates, b.absent.slice(0, k + 1));
      if (before === null || after === null) throw new RangeError("una ausencia guardada que no sigue la regla");
      const prize = after.owners.findIndex((o, p) => o !== before?.owners[p]);
      const owner = after.owners[prize];
      const place = b.absent[k] as number;
      const group = groups[selected[place] as number] ?? null;
      const repeated = group !== null && before.owners.some((o, p) => p !== prize && o !== null && groups[selected[o] as number] === group);
      notices.push({
        batch: b.batch,
        place,
        line: selected[place] as number,
        prize,
        to: owner === null || owner === undefined ? null : (selected[owner] as number),
        secondsAfter: b.absentAt - roundTimeOf(b.round),
        ...(repeated ? { repeated } : {}),
      });
      before = after;
    }
  }
  return notices;
}

/**
 * Un retiro, en amarillo (§7.1 y §13.2): quien organiza sacó una línea antes de que naciera el número de esa tanda, y el
 * contrato no puede saber por qué. Es su palabra, como una ausencia. No avisa el retiro que pide la regla de las
 * participaciones (§8.5): una línea del mismo grupo que otra que ya ganó.
 */
export interface RetireNotice {
  readonly batch: number;
  /** La línea retirada. */
  readonly line: number;
  /** La cuenta que selló esa tanda y pidió el retiro. */
  readonly by: string;
}

/** Cada retiro que no es de una hermana por participaciones, en el orden en que se declaró. `finalList` da los grupos. */
export function retireNotices(finalList: readonly string[], event: EventV3): RetireNotice[] {
  const notices: RetireNotice[] = [];
  const used = new Map(event.results().map((r) => [r.batch, r.used]));
  const won = new Set<number>();
  const groupsThatWon = new Set<string>();
  const groups = groupsByLine(finalList);
  for (const b of event.batches) {
    for (const x of used.get(b.batch - 1) ?? []) {
      won.add(x);
      const g = groups[x] ?? null;
      if (g !== null) groupsThatWon.add(g);
    }
    for (const line of b.retire) {
      const g = groups[line] ?? null;
      // Una línea que ya ganó no es hermana de nadie: ya estaba afuera, y retirarla la deja afuera también de otra vuelta con todos.
      const sibling = g !== null && groupsThatWon.has(g) && !won.has(line);
      if (!sibling) notices.push({ batch: b.batch, line, by: b.by });
    }
  }
  return notices;
}

/**
 * Las tandas de otra vuelta con todos (§7.1), que la página muestra marcadas: en ellas volvieron a entrar quienes ya
 * habían ganado, también quien se declaró ausente. Solo pasan en un evento que lo anunció al abrir (`EVERYONE_ROUNDS`),
 * pero ese anuncio dice que puede haberlas, no cuándo. Va en amarillo si la tanda anterior ya le había dado dueño a todos
 * sus premios (`previousOwned`): quien organiza la eligió con ese resultado a la vista.
 */
export interface EveryoneNotice {
  readonly batch: number;
  /** Las líneas que ya habían ganado y volvieron a poder salir en esta tanda, de menor a mayor. Los retirados no vuelven. */
  readonly returned: readonly number[];
  /** En amarillo: la tanda anterior no dejó ningún premio sin dueño. En la tanda 1, falso. */
  readonly previousOwned: boolean;
}

/** Cada tanda sellada como otra vuelta con todos, con quiénes volvieron a entrar y si va en amarillo. */
export function everyoneNotices(event: EventV3): EveryoneNotice[] {
  const vacant = new Map(event.results().map((r) => [r.batch, r.vacant.length]));
  return event.batches
    .filter((b) => b.pool === "everyone")
    .map((b) => ({ batch: b.batch, returned: [...b.returned], previousOwned: vacant.get(b.batch - 1) === 0 }));
}

/**
 * El programa de cada tanda frente a su texto (§8.4 y §13.2):
 * - `missing`, en amarillo: una tanda cuyo texto no vino en el recibo, también de un solo premio. En la red hay una huella,
 *   pero sin el texto nadie sabe de qué: ni qué se sorteó ni en qué orden está comprometido ante nadie.
 * - `mismatch`, en rojo: el texto vino y no da la huella sellada (otro orden, otra cantidad que los premios, o una etiqueta
 *   que no vale).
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
      notices.push({ batch: b.batch, status: "missing" });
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
      readonly topics: { readonly id: string; readonly organizer: string; readonly room: bigint; readonly batch?: undefined };
      /** Los bytes de `meta`, si se leyeron de la red. No es un campo del aviso: es el mismo, sin pasarlo a texto. */
      readonly metaRaw?: Uint8Array;
      readonly data: {
        /** La hora del bloque de la apertura. */
        readonly opened_at: bigint;
        readonly devices: readonly string[];
        readonly flags: number;
        /** El tope que queda, de 1 a 64: un 0 en los argumentos se publica como 64. */
        readonly max_batches: number;
        readonly not_before: bigint;
        readonly ends_at: bigint;
        readonly tail_days: number;
        /** Nulo sin lista anunciada. En la red es la variante `Unannounced`, no `Void` (§9.5). */
        readonly list_lock: { readonly hash: string; readonly count: number } | null;
        readonly terms: string;
        readonly meta: string;
        readonly valid_until: bigint;
      };
    }
  | {
      readonly name: "sealed";
      readonly topics: { readonly id: string; readonly batch: number; readonly commitment: string };
      /** Los bytes de `meta`, como en la apertura. */
      readonly metaRaw?: Uint8Array;
      readonly data: {
        /** De qué apertura de esa clave es la tanda. */
        readonly opened_at: bigint;
        readonly by: string;
        /** Cómo se pidió la ronda, tal como vino: a pedido con su margen, o escrita. */
        readonly when: { readonly now: number } | { readonly at: bigint };
        readonly round: bigint;
        readonly count: number;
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
      /** `signature` es la firma comprimida de la ronda, de 48 bytes: de ella sale la semilla. */
      readonly data: { readonly round: bigint; readonly signature: string; readonly randomness: string; readonly selected: readonly number[] };
    }
  | {
      readonly name: "closed";
      readonly topics: { readonly id: string; readonly batch?: undefined };
      readonly data: { readonly opened_at: bigint; readonly by: string; readonly batches: number; readonly absent: readonly number[] };
    };
