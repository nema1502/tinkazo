import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { GENESIS_TIME } from "../quicknet-hora";
import { resolveAbsences } from "./ausencias";
import type { Published } from "./avisos";
import {
  CLOSE_GRACE,
  KNOWN_FLAGS,
  FLAG_DURABLE_KEY,
  FLAG_EVERYONE_ROUNDS,
  FLAG_FIXED_LIST,
  MAX_BATCHES,
  MAX_DEVICES,
  MAX_LEAD,
  MAX_OUT,
  MAX_PLACES,
  MAX_TAIL_DAYS,
  MAX_VALIDITY,
  MIN_TAIL_DAYS,
  U32_MAX,
  U64_MAX,
  assertHash,
  assertU32,
  assertU64,
  reject,
  type Rejection,
} from "./constantes";
import { decodeAddress, eventId } from "./direccion";
import { checkSignature, uncompressG1 } from "./firma";
import { chainCommitment, metaFits } from "./lista";
import { explicitRoundProblem, marginOk, onDemandRound, roundTimeOf } from "./ronda";
import { drawHash, selectEligible, type Selection } from "./seleccion";

/**
 * El evento y sus tandas encadenadas (docs/protocolo-v3.md §5 a §9), como una máquina de estados sin red: recibe las
 * llamadas en orden (abrir, sellar, grabar, cerrar) y hace las mismas comprobaciones, en el mismo orden y con los mismos
 * errores, que el contrato. Quien verifica la usa para rehacer un evento entero con los argumentos de sus transacciones.
 *
 * Lo que no hace: la autorización (se le dice quién llama) y la vida de las entradas. El número de sala y la marca de la
 * clave durable son estado del contrato, no del evento: los lleva `ContractV3` (contrato.ts), y acá se dice qué sala le
 * toca a la apertura (`room`). Grabar recibe la firma de drand y la verifica como el contrato (firma.ts). Lo que
 * publicaría el contrato queda en `published` (§9.3).
 *
 * Tipos (§2): lo que es u32 va como número entero y lo que es u64 (horas, rondas, número de sala) como BigInt. Las
 * huellas y la clave, 32 bytes en hexadecimal y en minúsculas. Un valor fuera de su tipo no llega al contrato, porque la
 * red corta la llamada antes: acá es un RangeError, no un error del contrato. Los tipos de toda la llamada, también los
 * de la tanda 1 de una apertura, se miran antes de tocar nada: después de un RangeError el evento queda como estaba.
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
  readonly notBefore: bigint;
  readonly endsAt: bigint;
  readonly tailDays: number;
  /** Hora de cierre del bloque, en segundos enteros. */
  readonly time: bigint;
  readonly validUntil: bigint;
  readonly meta: string;
  /** Los bytes del texto como vinieron en la red, si se leyó de una transacción: con ellos se mide, porque pueden no ser UTF-8. */
  readonly metaRaw?: Uint8Array | null;
  readonly terms: string;
  readonly listLock: { readonly hash: string; readonly count: number } | null;
  /** La tanda 1, sellada en la misma llamada por la organizadora, con la hora y la hora límite de la apertura. */
  readonly first?: FirstSeal | null;
  /** El número de sala que el contrato le da a esta apertura (estado del contrato, no un argumento). Si no se dice, 1. */
  readonly room?: bigint;
}

export type When = { readonly now: number } | { readonly at: bigint };
export type Pool = "remaining" | "everyone";

export interface SealArgs {
  readonly batch: number;
  readonly by: string;
  readonly time: bigint;
  readonly validUntil: bigint;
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
  /** Los bytes del texto como vinieron en la red. Ver `OpenArgs`. */
  readonly metaRaw?: Uint8Array | null;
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
  readonly time: bigint;
  /** La firma de drand sin comprimir: 96 bytes. */
  readonly signature: Uint8Array;
}

export interface CloseArgs {
  readonly by: string;
  readonly time: bigint;
  /** La hora del bloque de la apertura que se cierra: ata el cierre a esa apertura (§5.5). */
  readonly openedAt: bigint;
  readonly batches: number;
  readonly absent: readonly number[];
}

export interface SealOk {
  readonly ok: true;
  readonly round: bigint;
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
  /** La hora del bloque de la apertura, que pide el cierre. */
  readonly openedAt: bigint;
  /** El número de sala de este evento («Sorteo #N»). */
  readonly room: bigint;
  /** Lo que dio la tanda 1, si vino en la apertura. */
  readonly first?: SealOk;
}

export interface BatchState {
  readonly batch: number;
  /** La cuenta que selló la tanda: la organizadora o un aparato. */
  readonly by: string;
  readonly round: bigint;
  readonly count: number;
  readonly commitment: Uint8Array;
  /** La huella con que se elige en esta tanda (§7.2): sale del número del evento, el de la tanda y `commitment`. */
  readonly drawHash: Uint8Array;
  readonly out: readonly number[];
  readonly eligible: number;
  readonly prizes: number;
  readonly alternates: number;
  readonly pool: Pool;
  /** En otra vuelta con todos, quienes ya habían ganado y volvieron a poder salir. Si no, vacío. */
  readonly returned: readonly number[];
  /** La huella del programa, en hexadecimal. */
  readonly program: string;
  readonly retire: readonly number[];
  readonly absentOfPrevious: readonly number[];
  selected: number[] | null;
  positions: number[] | null;
  /** Lo que se declaró de esta tanda en el sello siguiente o en el cierre. */
  absent: readonly number[] | null;
  /** La hora del bloque en que se declaró, en segundos. */
  absentAt: bigint | null;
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

/** Lo que da la firma del número de una tanda. */
interface Drawn {
  readonly ok: true;
  readonly selection: Selection;
  /** La firma comprimida, la que se publica. */
  readonly signature48: Uint8Array;
  readonly randomness: Uint8Array;
}

/**
 * La firma del número de una tanda y lo que elige (§10 y §7.2). La misma revisión para grabar y para el sello que graba la
 * anterior. Un punto fuera de la curva o del subgrupo también da el error 8 acá: el contrato puede además cortar la llamada.
 */
function selectionOf(
  b: BatchState,
  signature: Uint8Array,
): Drawn | Rejection {
  const check = checkSignature(b.round, signature);
  if (check.status !== "valid") return reject("InvalidSignature");
  const selection = selectEligible(check.randomness, b.drawHash, b.count, b.out, b.prizes + b.alternates);
  return { ok: true, selection, signature48: check.signature48, randomness: check.randomness };
}

/**
 * Los elegidos de una tanda sellada con la firma de su ronda, de 48 bytes o sin comprimir, o null si no es la firma. No graba
 * nada: sirve para mostrar el resultado de una tanda que nadie grabó, que existe igual (§9.4).
 */
export function selectedBy(b: BatchState, signature: Uint8Array): readonly number[] | null {
  const whole = signature.length === 48 ? uncompressG1(signature) : signature;
  const drawn = whole ? selectionOf(b, whole) : null;
  return drawn?.ok ? drawn.selection.selected : null;
}

/** Los bytes del texto que van al lado de un aviso, si se conocen. */
const rawOf = (a: { readonly metaRaw?: Uint8Array | null }): { readonly metaRaw?: Uint8Array } => (a.metaRaw ? { metaRaw: a.metaRaw } : {});

/** ¿Es una dirección de cuenta o de contrato? Si no, la llamada no llega al contrato. */
const assertAddress = (address: string): void => {
  decodeAddress(address);
};

/** Una firma sin comprimir son 96 bytes (`BytesN<96>`). Una de otro largo no llega al contrato (§10). */
function assertSignature(signature: Uint8Array): void {
  if (signature.length !== 96) throw new RangeError("una firma sin comprimir tiene 96 bytes: la llamada no llega al contrato");
}

/** ¿Una tanda cabe en sus tipos? Lo que comparten un sello y la tanda 1 de una apertura. */
function assertBatchTypes(a: FirstSeal): void {
  assertU32(a.addCount, "add_count");
  assertHash(a.addHash, "add_hash");
  for (const x of a.retire) assertU32(x, "retire");
  for (const x of a.absent) assertU32(x, "absent");
  assertU32(a.prizes, "prizes");
  assertU32(a.alternates, "alternates");
  if ("now" in a.when) assertU32(a.when.now, "el margen");
  else assertU64(a.when.at, "la ronda");
  if (a.pool !== "remaining" && a.pool !== "everyone") throw new RangeError("pool es remaining o everyone");
  assertHash(a.program, "program");
}

/** ¿Un sello cabe en sus tipos? Si no, la red corta la llamada antes del contrato. */
function assertSealTypes(a: SealArgs): void {
  assertU32(a.batch, "batch");
  assertAddress(a.by);
  assertU64(a.time, "la hora del bloque");
  assertU64(a.validUntil, "valid_until");
  assertBatchTypes(a);
  if (a.prevSignature) assertSignature(a.prevSignature);
}

/** ¿Una apertura cabe en sus tipos, con su tanda 1? */
function assertOpenTypes(a: OpenArgs): void {
  assertAddress(a.organizer);
  assertHash(a.key, "la clave");
  for (const d of a.devices) assertAddress(d);
  assertU64(a.time, "la hora del bloque");
  assertU64(a.validUntil, "valid_until");
  assertU64(a.notBefore, "not_before");
  assertU64(a.endsAt, "ends_at");
  assertU32(a.flags, "flags");
  assertU32(a.maxBatches, "max_batches");
  assertU32(a.tailDays, "tail_days");
  if (a.listLock) {
    assertHash(a.listLock.hash, "la huella de la lista anunciada");
    assertU32(a.listLock.count, "la cantidad de la lista anunciada");
  }
  assertHash(a.terms, "terms");
  if (a.room !== undefined) assertU64(a.room, "el número de sala");
  if (a.first) assertBatchTypes(a.first);
}

export class EventV3 {
  private opened = false;
  private id = "";
  private openedAt = 0n;
  private closed = false;
  private organizer = "";
  private devices: readonly string[] = [];
  private flags = 0;
  private batchCap = MAX_BATCHES;
  private notBefore = 0n;
  private endsAt = 0n;
  private listLock: OpenArgs["listLock"] = null;
  private count = 0;
  private commitment: Uint8Array = new Uint8Array(32);
  /** Quienes ganaron: premios y suplentes llamados de tandas ya resueltas. */
  private won = new Set<number>();
  /** Quienes se retiraron. No vuelven nunca, tampoco en otra vuelta con todos. */
  private retired = new Set<number>();
  private readonly list: BatchState[] = [];
  private readonly log: Published[] = [];

  /** ¿Pasó la apertura? */
  get isOpen(): boolean {
    return this.opened;
  }

  get batches(): readonly BatchState[] {
    return this.list;
  }

  /** Lo que publicó el contrato, en orden: solo de las llamadas que pasaron (§9.3). */
  get published(): readonly Published[] {
    return this.log;
  }

  /** Cuántas tandas puede tener como mucho, ya sin el 0: de 1 a 64. */
  get maxBatches(): number {
    return this.batchCap;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  private isOperator(who: string): boolean {
    return who === this.organizer || this.devices.includes(who);
  }

  open(a: OpenArgs): OpenOk | Rejection {
    assertOpenTypes(a);
    const room = a.room ?? 1n;
    if (this.opened) return reject("EventExists");
    const T = a.time;
    if (a.validUntil === 0n || T > a.validUntil) return reject("RequestExpired");
    if (a.validUntil > T + BigInt(MAX_VALIDITY)) return reject("BadArguments");
    if (a.devices.length > MAX_DEVICES || new Set(a.devices).size !== a.devices.length || a.devices.includes(a.organizer)) return reject("BadArguments");
    if ((a.flags & ~KNOWN_FLAGS) !== 0) return reject("BadArguments");
    if (a.maxBatches > MAX_BATCHES) return reject("BadArguments");
    if (a.tailDays < MIN_TAIL_DAYS || a.tailDays > MAX_TAIL_DAYS) return reject("BadArguments");
    if (a.endsAt < T || a.endsAt > T + BigInt(MAX_LEAD) || a.notBefore > a.endsAt) return reject("BadArguments");
    if (!metaFits(a.metaRaw ?? a.meta)) return reject("MetaTooLong");
    if (a.listLock && a.listLock.count < 2) return reject("TooFewEntries");
    this.opened = true;
    this.organizer = a.organizer;
    this.devices = [...a.devices];
    this.flags = a.flags;
    this.batchCap = a.maxBatches === 0 ? MAX_BATCHES : a.maxBatches;
    this.notBefore = a.notBefore;
    this.endsAt = a.endsAt;
    this.listLock = a.listLock;
    this.id = eventId(a.organizer, a.key, (a.flags & FLAG_DURABLE_KEY) !== 0);
    this.openedAt = T;
    // El aviso de apertura va antes que el de la tanda 1, y se borra con todo lo demás si la apertura falla.
    this.log.push({
      name: "opened",
      topics: { id: this.id, organizer: a.organizer, room },
      ...rawOf(a),
      data: {
        opened_at: T,
        devices: [...a.devices],
        flags: a.flags,
        max_batches: this.batchCap,
        not_before: a.notBefore,
        ends_at: a.endsAt,
        tail_days: a.tailDays,
        list_lock: a.listLock ? { hash: a.listLock.hash, count: a.listLock.count } : null,
        terms: a.terms,
        meta: a.meta,
        valid_until: a.validUntil,
      },
    });
    const first = a.first ? this.seal({ ...a.first, batch: 1, by: a.organizer, time: T, validUntil: a.validUntil, prevSignature: null }) : null;
    // Si la tanda 1 falla, no se abre nada. Tampoco si no queda un número de sala para la apertura siguiente (§5.1).
    if (first && !first.ok) {
      this.forgetOpen();
      return first;
    }
    if (room === U64_MAX) {
      this.forgetOpen();
      return reject("LimitExceeded");
    }
    return first ? { ok: true, openedAt: T, room, first } : { ok: true, openedAt: T, room };
  }

  /** Deshace una apertura que falló, con su tanda 1: el evento queda como antes de la llamada. */
  private forgetOpen(): void {
    this.log.length = 0;
    this.list.length = 0;
    this.count = 0;
    this.commitment = new Uint8Array(32);
    this.opened = false;
    this.id = "";
    this.openedAt = 0n;
    this.organizer = "";
    this.devices = [];
    this.flags = 0;
    this.batchCap = MAX_BATCHES;
    this.notBefore = 0n;
    this.endsAt = 0n;
    this.listLock = null;
  }

  seal(a: SealArgs): SealOk | Rejection {
    assertSealTypes(a);
    if (!this.opened) return reject("NotFound");
    const T = a.time;
    // 1. Quién y qué tanda.
    if (this.closed) return reject("EventClosed");
    if (!this.isOperator(a.by)) return reject("NotOperator");
    if (a.batch !== this.list.length + 1) return reject("WrongBatch");
    if (a.batch > this.batchCap) return reject("LimitExceeded");
    // 2. El tiempo. La hora límite existe, no pasó y no está a más de 10 minutos.
    if (a.validUntil === 0n || T > a.validUntil) return reject("RequestExpired");
    if (a.validUntil > T + BigInt(MAX_VALIDITY)) return reject("BadArguments");
    if (T < this.notBefore || T > this.endsAt) return reject("OutsideWindow");
    const prev = this.list[this.list.length - 1] ?? null;
    if (prev && T < roundTimeOf(prev.round)) return reject("PreviousRoundPending");
    // La anterior grabada, o grabada acá con su firma. Se guarda solo si pasa todo el sello.
    let prevDraw: Drawn | null = null;
    if (prev && prev.selected === null) {
      if (!a.prevSignature) return reject("PreviousNotDrawn");
      const drawn = selectionOf(prev, a.prevSignature);
      if (!drawn.ok) return drawn;
      prevDraw = drawn;
    }
    if (!metaFits(a.metaRaw ?? a.meta)) return reject("MetaTooLong");
    // 3. La lista.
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
      // n_i entra en 32 bits (va en BE32 en la huella). Si la suma no entra, la lista no cuadra.
      count = this.count + a.addCount;
      if (count > U32_MAX) return reject("ListMismatch");
      commitment = chainCommitment(this.commitment, hexToBytes(a.addHash), count);
    }
    // 4. Las declaraciones. Más de 1.024 retiros no pueden valer nunca, y la lista no se recorre.
    let resolved = null;
    const used: number[] = [];
    if (prev === null) {
      if (a.absent.length > 0 || a.retire.length > 0) return reject("BadDeclaration");
    } else {
      resolved = resolveAbsences(prev.prizes, prev.alternates, a.absent);
      if (resolved === null) return reject("BadDeclaration");
      const selected = prev.selected ?? prevDraw?.selection.selected ?? [];
      for (let p = 0; p < prev.prizes + resolved.consumed; p++) used.push(selected[p] as number);
    }
    if (a.retire.length > MAX_OUT) return reject("BadDeclaration");
    const seen = new Set<number>();
    for (const x of a.retire) {
      if (x >= count || seen.has(x) || this.retired.has(x)) return reject("BadDeclaration");
      seen.add(x);
    }
    // 5. Los lugares. La suma se hace sin desbordar: dos u32 enormes dan BadWinnerCount.
    if (a.prizes < 1 || a.prizes + a.alternates > MAX_PLACES) return reject("BadWinnerCount");
    const places = a.prizes + a.alternates;
    // 6. Lo que se anuncia: qué se sortea va comprometido siempre, también con un premio, y otra vuelta con todos solo si el
    // evento la anunció al abrir.
    if (a.program === ZERO_HASH) return reject("BadArguments");
    if (a.pool === "everyone" && (this.flags & FLAG_EVERYONE_ROUNDS) === 0) return reject("BadArguments");
    // 7. Quiénes pueden salir.
    const won = new Set([...this.won, ...used]);
    const retired = new Set([...this.retired, ...a.retire]);
    const persistent = new Set([...won, ...retired]);
    if (persistent.size + places > MAX_OUT) return reject("LimitExceeded");
    const outSet = a.pool === "everyone" ? retired : persistent;
    const eligible = count - outSet.size;
    if (eligible < Math.max(2, places)) return reject("NotEnoughEligible");
    // 8. La ronda.
    let round: bigint;
    if ("now" in a.when) {
      // Antes del génesis de quicknet no hay ronda a pedido.
      if (!marginOk(a.when.now) || T < BigInt(GENESIS_TIME)) return reject("BadArguments");
      round = onDemandRound(T, a.when.now);
    } else {
      const problem = explicitRoundProblem(T, a.when.at);
      if (problem) return reject(problem);
      round = a.when.at;
    }
    // Pasa todo: se guarda.
    if (prev && prevDraw) {
      prev.positions = prevDraw.selection.positions;
      prev.selected = prevDraw.selection.selected;
      this.publishDrawn(prev, prevDraw);
    }
    if (prev && resolved) {
      prev.absent = [...a.absent];
      prev.absentAt = T;
      prev.owners = resolved.owners;
      prev.consumed = resolved.consumed;
    }
    this.count = count;
    this.commitment = commitment;
    this.won = won;
    this.retired = retired;
    const out = [...outSet].sort((x, y) => x - y);
    const returned = a.pool === "everyone" ? [...won].filter((x) => !retired.has(x)).sort((x, y) => x - y) : [];
    this.list.push({
      batch: a.batch,
      by: a.by,
      round,
      count,
      commitment,
      drawHash: drawHash(this.id, a.batch, commitment),
      out,
      eligible,
      prizes: a.prizes,
      alternates: a.alternates,
      pool: a.pool,
      returned,
      program: a.program,
      retire: [...a.retire],
      absentOfPrevious: [...a.absent],
      selected: null,
      positions: null,
      absent: null,
      absentAt: null,
      owners: null,
      consumed: 0,
    });
    this.log.push({
      name: "sealed",
      topics: { id: this.id, batch: a.batch, commitment: bytesToHex(commitment) },
      ...rawOf(a),
      data: {
        opened_at: this.openedAt,
        by: a.by,
        when: "now" in a.when ? { now: a.when.now } : { at: a.when.at },
        round,
        count,
        add_count: a.addCount,
        add_hash: a.addHash,
        retire: [...a.retire],
        absent: [...a.absent],
        prizes: a.prizes,
        alternates: a.alternates,
        everyone: a.pool === "everyone",
        program: a.program,
        meta: a.meta,
        valid_until: a.validUntil,
      },
    });
    return { ok: true, round, count, commitment: bytesToHex(commitment), out, eligible };
  }

  private publishDrawn(b: BatchState, drawn: Drawn): void {
    this.log.push({
      name: "drawn",
      topics: { id: this.id, batch: b.batch },
      data: { round: b.round, signature: bytesToHex(drawn.signature48), randomness: bytesToHex(drawn.randomness), selected: [...(b.selected ?? [])] },
    });
  }

  /** Graba la tanda `batch` con la firma de su número (§9). No pide permiso, y vale también después del cierre. */
  draw(a: DrawArgs): DrawOk | Rejection {
    assertU32(a.batch, "batch");
    assertU64(a.time, "la hora del bloque");
    assertSignature(a.signature);
    if (!this.opened) return reject("NotFound");
    const b = a.batch >= 1 ? this.list[a.batch - 1] : undefined;
    if (!b) return reject("NotFound");
    if (b.selected !== null) return reject("AlreadyDrawn");
    if (a.time < roundTimeOf(b.round)) return reject("RoundNotReady");
    const drawn = selectionOf(b, a.signature);
    if (!drawn.ok) return drawn;
    b.positions = drawn.selection.positions;
    b.selected = drawn.selection.selected;
    this.publishDrawn(b, drawn);
    return { ok: true, positions: b.positions, selected: b.selected };
  }

  /**
   * Cierra el evento (§5.5), con las ausencias de la última tanda. `openedAt` lo ata a su apertura: el de otra apertura de la
   * misma clave no lo encuentra. No lleva hora límite: `batches` hace fallar a un cierre viejo.
   */
  close(a: CloseArgs): Done | Rejection {
    assertAddress(a.by);
    assertU64(a.time, "la hora del bloque");
    assertU64(a.openedAt, "opened_at");
    assertU32(a.batches, "batches");
    for (const x of a.absent) assertU32(x, "absent");
    if (!this.opened || a.openedAt !== this.openedAt) return reject("NotFound");
    if (this.closed) return reject("EventClosed");
    const operator = this.isOperator(a.by);
    const last = this.list[this.list.length - 1] ?? null;
    // Hasta el plazo cierra quien organiza. Después, también una cuenta ajena, pero recién media hora después de que nació el
    // número de la última tanda, para que quien organiza pueda declarar sus ausencias. Quien cierra firma siempre.
    if (!operator && (a.time <= this.endsAt || (last !== null && a.time < roundTimeOf(last.round) + BigInt(CLOSE_GRACE)))) {
      return reject("NotOperator");
    }
    if (a.batches !== this.list.length) return reject("WrongBatch");
    if (a.absent.length > 0) {
      if (!operator || last === null) return reject("BadDeclaration");
      if (a.time < roundTimeOf(last.round)) return reject("PreviousRoundPending");
      if (last.selected === null) return reject("PreviousNotDrawn");
      const resolved = resolveAbsences(last.prizes, last.alternates, a.absent);
      if (resolved === null) return reject("BadDeclaration");
      last.absent = [...a.absent];
      last.absentAt = a.time;
      last.owners = resolved.owners;
      last.consumed = resolved.consumed;
    }
    this.closed = true;
    this.log.push({ name: "closed", topics: { id: this.id }, data: { opened_at: this.openedAt, by: a.by, batches: a.batches, absent: [...a.absent] } });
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
