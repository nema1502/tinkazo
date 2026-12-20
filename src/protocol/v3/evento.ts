import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { GENESIS_TIME, roundTime } from "../quicknet-hora";
import { resolveAbsences } from "./ausencias";
import {
  KNOWN_FLAGS,
  FLAG_FIXED_LIST,
  MAX_BATCHES,
  MAX_DEVICES,
  MAX_LEAD,
  MAX_OUT,
  MAX_PLACES,
  MAX_TAIL_DAYS,
  MIN_TAIL_DAYS,
  reject,
  type Rejection,
} from "./constantes";
import { checkSignature } from "./firma";
import { chainCommitment, metaFits } from "./lista";
import { explicitRoundProblem, marginOk, onDemandRound } from "./ronda";
import { selectEligible, type Selection } from "./seleccion";

/**
 * El evento y sus tandas encadenadas (docs/protocolo-v3.md §5 a §9), como una máquina de estados sin red: recibe las
 * llamadas en orden (abrir, sellar, grabar, cerrar) y hace las mismas comprobaciones, en el mismo orden y con los mismos
 * errores, que el contrato. Quien verifica la usa para rehacer un evento entero con los argumentos de sus transacciones.
 *
 * Lo que no hace: la autorización (se le dice quién llama), la vida de las entradas y el número de sala, que son estado
 * del contrato y no cambian ninguna cuenta. Grabar recibe la firma de drand y la verifica como el contrato (firma.ts).
 *
 * Una llamada rechazada no cambia nada, como una transacción que falla: ni la apertura con su primera tanda, ni el sello
 * que trae la firma de la tanda anterior.
 */

export interface OpenArgs {
  readonly organizer: string;
  readonly key: string;
  readonly devices: readonly string[];
  readonly flags: number;
  /** 0 quiere decir 64. */
  readonly maxBatches: number;
  readonly notBefore: number;
  readonly endsAt: number;
  readonly tailDays: number;
  /** Hora de cierre del bloque, en segundos enteros. */
  readonly time: number;
  readonly validUntil: number;
  readonly meta: string;
  readonly terms: string;
  readonly listLock: { readonly hash: string; readonly count: number } | null;
  /** La tanda 1, sellada en la misma llamada por la organizadora, con la hora y la hora límite de la apertura. */
  readonly first?: FirstSeal | null;
}

export type When = { readonly now: number } | { readonly at: number };
export type Pool = "remaining" | "everyone";

export interface SealArgs {
  readonly batch: number;
  readonly by: string;
  readonly time: number;
  readonly validUntil: number;
  readonly addCount: number;
  /** Tanda 1: la huella de la v2 de toda la lista. Después: la de los que se suman, o ceros si no se suma nadie. */
  readonly addHash: string;
  readonly retire: readonly number[];
  /** Lugares de la tanda anterior cuya persona no estaba, en el orden en que se tocó No está. */
  readonly absent: readonly number[];
  readonly prizes: number;
  readonly alternates: number;
  readonly pool: Pool;
  readonly when: When;
  readonly program: string;
  readonly meta: string;
  /**
   * La firma sin comprimir (96 bytes) del número de la tanda anterior. Si la anterior no está grabada, el sello la verifica
   * y la graba en la misma llamada (§4.3). Si ya está grabada, no se mira.
   */
  readonly prevSignature?: Uint8Array | null;
}

/** La tanda 1 de una apertura: la sella la organizadora, con la hora y la hora límite de la apertura. */
export type FirstSeal = Omit<SealArgs, "batch" | "by" | "time" | "validUntil" | "prevSignature">;

export interface DrawArgs {
  readonly batch: number;
  /** Hora de cierre del bloque, en segundos enteros. */
  readonly time: number;
  /** La firma de drand sin comprimir: 96 bytes. */
  readonly signature: Uint8Array;
}

export interface CloseArgs {
  readonly by: string;
  readonly time: number;
  readonly batches: number;
  readonly absent: readonly number[];
}

export interface SealOk {
  readonly ok: true;
  readonly round: number;
  readonly count: number;
  readonly commitment: string;
  /** Quiénes no pueden salir en esta tanda, de menor a mayor. */
  readonly out: readonly number[];
  readonly eligible: number;
}

export interface DrawOk {
  readonly ok: true;
  readonly positions: readonly number[];
  readonly selected: readonly number[];
}

export interface Done {
  readonly ok: true;
}

export interface OpenOk {
  readonly ok: true;
  /** Lo que dio la tanda 1, si vino en la apertura. */
  readonly first?: SealOk;
}

export interface BatchState {
  readonly batch: number;
  readonly round: number;
  readonly count: number;
  readonly commitment: Uint8Array;
  readonly out: readonly number[];
  readonly eligible: number;
  readonly prizes: number;
  readonly alternates: number;
  readonly pool: Pool;
  readonly retire: readonly number[];
  readonly absentOfPrevious: readonly number[];
  selected: number[] | null;
  positions: number[] | null;
  /** Lo que se declaró de esta tanda en el sello siguiente o en el cierre. */
  absent: readonly number[] | null;
  owners: (number | null)[] | null;
  consumed: number;
}

export interface BatchResult {
  readonly batch: number;
  /** Las líneas que se llevan cada premio, o null si quedó sin dueño. */
  readonly owners: (number | null)[];
  /** Los premios y los suplentes que se llamaron: quedan afuera desde la tanda siguiente. */
  readonly used: number[];
  readonly vacant: number[];
}

const ZERO_HASH = "00".repeat(32);

/**
 * La firma del número de una tanda y lo que elige (§10 y §7.2). La misma revisión para grabar y para el sello que graba la
 * anterior. Un punto fuera de la curva o del subgrupo también da el error 8 acá: el contrato puede además cortar la llamada.
 */
function selectionOf(b: BatchState, signature: Uint8Array): { readonly ok: true; readonly selection: Selection } | Rejection {
  const check = checkSignature(b.round, signature);
  if (check.status !== "valid") return reject("InvalidSignature");
  return { ok: true, selection: selectEligible(check.randomness, b.commitment, b.count, b.out, b.prizes + b.alternates) };
}

const isHash = (h: string): boolean => /^[0-9a-f]{64}$/.test(h);

export class EventV3 {
  private opened = false;
  private closed = false;
  private organizer = "";
  private devices: readonly string[] = [];
  private flags = 0;
  private maxBatches = MAX_BATCHES;
  private notBefore = 0;
  private endsAt = 0;
  private listLock: OpenArgs["listLock"] = null;
  private count = 0;
  private commitment: Uint8Array = new Uint8Array(32);
  /** Quienes ganaron: premios y suplentes llamados de tandas ya resueltas. */
  private won = new Set<number>();
  /** Quienes se retiraron. No vuelven nunca, tampoco en otra vuelta con todos. */
  private retired = new Set<number>();
  private readonly list: BatchState[] = [];

  get batches(): readonly BatchState[] {
    return this.list;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  private isOperator(who: string): boolean {
    return who === this.organizer || this.devices.includes(who);
  }

  open(a: OpenArgs): OpenOk | Rejection {
    if (this.opened) return reject("EventExists");
    const T = a.time;
    if (!(a.validUntil > 0) || T > a.validUntil) return reject("RequestExpired");
    if (a.devices.length > MAX_DEVICES || new Set(a.devices).size !== a.devices.length || a.devices.includes(a.organizer)) return reject("BadArguments");
    if (!Number.isInteger(a.flags) || a.flags < 0 || (a.flags & ~KNOWN_FLAGS) !== 0) return reject("BadArguments");
    if (!Number.isInteger(a.maxBatches) || a.maxBatches < 0 || a.maxBatches > MAX_BATCHES) return reject("BadArguments");
    if (!Number.isInteger(a.tailDays) || a.tailDays < MIN_TAIL_DAYS || a.tailDays > MAX_TAIL_DAYS) return reject("BadArguments");
    if (a.endsAt < T || a.endsAt > T + MAX_LEAD || a.notBefore > a.endsAt) return reject("BadArguments");
    if (!metaFits(a.meta)) return reject("MetaTooLong");
    if (a.listLock && a.listLock.count < 2) return reject("TooFewEntries");
    this.opened = true;
    this.organizer = a.organizer;
    this.devices = [...a.devices];
    this.flags = a.flags;
    this.maxBatches = a.maxBatches === 0 ? MAX_BATCHES : a.maxBatches;
    this.notBefore = a.notBefore;
    this.endsAt = a.endsAt;
    this.listLock = a.listLock;
    if (!a.first) return { ok: true };
    const first = this.seal({ ...a.first, batch: 1, by: a.organizer, time: T, validUntil: a.validUntil, prevSignature: null });
    if (!first.ok) {
      // Si la tanda 1 falla, no se abre nada.
      this.forgetOpen();
      return first;
    }
    return { ok: true, first };
  }

  private forgetOpen(): void {
    this.opened = false;
    this.organizer = "";
    this.devices = [];
    this.flags = 0;
    this.maxBatches = MAX_BATCHES;
    this.notBefore = 0;
    this.endsAt = 0;
    this.listLock = null;
  }

  seal(a: SealArgs): SealOk | Rejection {
    if (!this.opened) return reject("NotFound");
    const T = a.time;
    // 1. Quién y qué tanda.
    if (this.closed) return reject("EventClosed");
    if (!this.isOperator(a.by)) return reject("NotOperator");
    if (a.batch !== this.list.length + 1) return reject("WrongBatch");
    if (a.batch > this.maxBatches) return reject("LimitExceeded");
    // 2. El tiempo.
    if (!(a.validUntil > 0) || T > a.validUntil) return reject("RequestExpired");
    if (T < this.notBefore || T > this.endsAt) return reject("OutsideWindow");
    const prev = this.list[this.list.length - 1] ?? null;
    if (prev && T < roundTime(prev.round)) return reject("PreviousRoundPending");
    // La anterior grabada, o grabada acá con su firma. Se guarda solo si pasa todo el sello.
    let prevDraw: Selection | null = null;
    if (prev && prev.selected === null) {
      if (!a.prevSignature) return reject("PreviousNotDrawn");
      const drawn = selectionOf(prev, a.prevSignature);
      if (!drawn.ok) return drawn;
      prevDraw = drawn.selection;
    }
    if (!metaFits(a.meta)) return reject("MetaTooLong");
    // 3. La lista.
    if (!isHash(a.addHash) || !Number.isInteger(a.addCount) || a.addCount < 0) return reject("ListMismatch");
    let count: number;
    let commitment: Uint8Array;
    if (a.batch === 1) {
      if (a.addCount < 2) return reject("TooFewEntries");
      if (this.listLock && (this.listLock.hash !== a.addHash || this.listLock.count !== a.addCount)) return reject("ListMismatch");
      count = a.addCount;
      commitment = hexToBytes(a.addHash);
    } else if (a.addCount === 0) {
      if (a.addHash !== ZERO_HASH) return reject("ListMismatch");
      count = this.count;
      commitment = this.commitment;
    } else {
      if ((this.flags & FLAG_FIXED_LIST) !== 0) return reject("ListMismatch");
      count = this.count + a.addCount;
      if (count > 0xffff_ffff) return reject("ListMismatch");
      commitment = chainCommitment(this.commitment, hexToBytes(a.addHash), count);
    }
    // 4. Las declaraciones.
    let resolved = null;
    const used: number[] = [];
    if (prev === null) {
      if (a.absent.length > 0 || a.retire.length > 0) return reject("BadDeclaration");
    } else {
      resolved = resolveAbsences(prev.prizes, prev.alternates, a.absent);
      if (resolved === null) return reject("BadDeclaration");
      const selected = prev.selected ?? prevDraw?.selected ?? [];
      for (let p = 0; p < prev.prizes + resolved.consumed; p++) used.push(selected[p] as number);
    }
    const seen = new Set<number>();
    for (const x of a.retire) {
      if (!Number.isInteger(x) || x < 0 || x >= count || seen.has(x) || this.retired.has(x)) return reject("BadDeclaration");
      seen.add(x);
    }
    // 5. Los lugares.
    if (!Number.isInteger(a.prizes) || !Number.isInteger(a.alternates) || a.prizes < 1 || a.alternates < 0 || a.prizes + a.alternates > MAX_PLACES) {
      return reject("BadWinnerCount");
    }
    const places = a.prizes + a.alternates;
    // 6. Quiénes pueden salir.
    const won = new Set([...this.won, ...used]);
    const retired = new Set([...this.retired, ...a.retire]);
    const persistent = new Set([...won, ...retired]);
    if (persistent.size + places > MAX_OUT) return reject("LimitExceeded");
    const outSet = a.pool === "everyone" ? retired : persistent;
    const eligible = count - outSet.size;
    if (eligible < Math.max(2, places)) return reject("NotEnoughEligible");
    // 7. La ronda.
    let round: number;
    if ("now" in a.when) {
      // Antes del génesis de quicknet no hay ronda a pedido.
      if (!marginOk(a.when.now) || T < GENESIS_TIME) return reject("BadArguments");
      round = onDemandRound(T, a.when.now);
    } else {
      const problem = explicitRoundProblem(T, a.when.at);
      if (problem) return reject(problem);
      round = a.when.at;
    }
    // Pasa todo: se guarda.
    if (prev && prevDraw) {
      prev.positions = prevDraw.positions;
      prev.selected = prevDraw.selected;
    }
    if (prev && resolved) {
      prev.absent = [...a.absent];
      prev.owners = resolved.owners;
      prev.consumed = resolved.consumed;
    }
    this.count = count;
    this.commitment = commitment;
    this.won = won;
    this.retired = retired;
    const out = [...outSet].sort((x, y) => x - y);
    this.list.push({
      batch: a.batch,
      round,
      count,
      commitment,
      out,
      eligible,
      prizes: a.prizes,
      alternates: a.alternates,
      pool: a.pool,
      retire: [...a.retire],
      absentOfPrevious: [...a.absent],
      selected: null,
      positions: null,
      absent: null,
      owners: null,
      consumed: 0,
    });
    return { ok: true, round, count, commitment: bytesToHex(commitment), out, eligible };
  }

  /** Graba la tanda `batch` con la firma de su número (§9). No pide permiso, y vale también después del cierre. */
  draw(a: DrawArgs): DrawOk | Rejection {
    if (!this.opened) return reject("NotFound");
    const b = Number.isInteger(a.batch) && a.batch >= 1 ? this.list[a.batch - 1] : undefined;
    if (!b) return reject("NotFound");
    if (b.selected !== null) return reject("AlreadyDrawn");
    if (a.time < roundTime(b.round)) return reject("RoundNotReady");
    const drawn = selectionOf(b, a.signature);
    if (!drawn.ok) return drawn;
    b.positions = drawn.selection.positions;
    b.selected = drawn.selection.selected;
    return { ok: true, positions: b.positions, selected: b.selected };
  }

  close(a: CloseArgs): Done | Rejection {
    if (!this.opened) return reject("NotFound");
    if (this.closed) return reject("EventClosed");
    const operator = this.isOperator(a.by);
    if (!operator && a.time <= this.endsAt) return reject("NotOperator");
    if (a.batches !== this.list.length) return reject("WrongBatch");
    const last = this.list[this.list.length - 1] ?? null;
    if (a.absent.length > 0) {
      if (!operator || last === null) return reject("BadDeclaration");
      if (a.time < roundTime(last.round)) return reject("PreviousRoundPending");
      if (last.selected === null) return reject("PreviousNotDrawn");
      const resolved = resolveAbsences(last.prizes, last.alternates, a.absent);
      if (resolved === null) return reject("BadDeclaration");
      last.absent = [...a.absent];
      last.owners = resolved.owners;
      last.consumed = resolved.consumed;
    }
    this.closed = true;
    return { ok: true };
  }

  /** Quién se lleva cada premio de cada tanda grabada. Lo que no se declaró queda con su ganador. */
  results(): BatchResult[] {
    return this.list
      .filter((b) => b.selected !== null)
      .map((b) => {
        const selected = b.selected ?? [];
        const owners = b.owners ?? Array.from({ length: b.prizes }, (_, p) => p);
        const vacant: number[] = [];
        owners.forEach((o, i) => {
          if (o === null) vacant.push(i);
        });
        return {
          batch: b.batch,
          owners: owners.map((p) => (p === null ? null : (selected[p] as number))),
          used: selected.slice(0, b.prizes + b.consumed),
          vacant,
        };
      });
  }

  /** Quienes ganaron, contando la última tanda, y quienes se retiraron, de menor a mayor. */
  summary(): { won: number[]; retired: number[] } {
    const won = new Set(this.won);
    const results = this.results();
    const lastResult = results[results.length - 1];
    const lastBatch = this.list[this.list.length - 1];
    if (lastResult && lastBatch && lastResult.batch === lastBatch.batch) for (const x of lastResult.used) won.add(x);
    return { won: [...won].sort((x, y) => x - y), retired: [...this.retired].sort((x, y) => x - y) };
  }
}
