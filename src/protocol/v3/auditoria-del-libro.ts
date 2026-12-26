import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { listHash } from "../canonical";
import { checkSignature, uncompressG1 } from "./firma";
import { BookError, MAX_LINES, MAX_NUMBER, anyoneClosesAt, basesHash, bookId, listTrouble, metaOf, peopleLeft, readBases, readMeta, recipeProblems, seriesName, type Bases, type Note, type RecipeProblem } from "./libro";
import { applyRule, peopleByLine, ruleProblem, type Outcome } from "./reglas";
import { roundTimeOf } from "./ronda";
import { drawHash, fullOrder, walk } from "./seleccion";

/**
 * Recorre un libro y dice qué pasó con cada número (docs/libro-numerado.md §8). No usa la red: la mira la función que recibe.
 *
 * Tres cosas que no se negocian:
 * - **La marca sola no alcanza.** Que un número esté usado no quiere decir que se sorteó: se pudo abrir sin sellar nada, o sellar y no
 *   grabar. Se mira el evento y su tanda.
 * - **Un resultado que nadie grabó existe igual** y se muestra. «No hay resultado» le sirve justo a quien no le gustó lo que salió.
 * - **Lo que no se pudo mirar es `unknown`,** y nunca se convierte en otro estado. Tampoco se dice nada de lo que no se comparó.
 *
 * Con una lista a la vista rehace su orden en el mismo hilo: con 100.000 renglones son unos segundos por número. Una página lo tiene que
 * llamar desde un worker. El informe guarda esos órdenes: una serie larga de listas enormes se recorre sin `papersOf` y se rehace de a uno.
 */
export type NumberState =
  | "free"
  | "opened-not-sealed"
  | "sealed-waiting"
  | "sealed-not-recorded"
  | "drawn-not-closed"
  | "drawn-once"
  | "could-draw-more"
  | "unknown";

/** `none` es de lo que no se pudo mirar: no es ni bueno ni malo. */
export type BookColor = "green" | "yellow" | "red" | "grey" | "none";

/** Lo que se vio de un número en la red. Si ni siquiera se supo si está usado, quien mira lanza. */
export interface Seen {
  /** La hora del último bloque, tomada antes de mirar el evento. */
  readonly time: bigint;
  /** Si ese número ya se abrió alguna vez. La marca no se borra nunca. */
  readonly used: boolean;
  /** El evento, o null si la red ya no lo tiene ni en el estado ni en los avisos. */
  readonly event: SeenEvent | null;
  /** Se supo que se usó y el resto no se pudo mirar. De `event` vale entonces solo lo que dice la apertura. */
  readonly cutShort?: boolean;
}
export interface SeenEvent {
  readonly openedAt: bigint;
  readonly flags: number;
  /** De 1 a 64, como lo publica el contrato. */
  readonly maxBatches: number;
  readonly devices: readonly string[];
  readonly notBefore: bigint;
  readonly endsAt: bigint;
  readonly tailDays: number;
  /** El texto corto con que se abrió, o null si no se pudo leer como texto. */
  readonly meta: string | null;
  readonly terms: string;
  readonly listLock: { readonly hash: string; readonly count: number } | null;
  /** Cuántas tandas selló. */
  readonly batches: number;
  readonly closed: boolean;
  /** Los lugares declarados ausentes en el cierre, o null si no cerró o no se vio su aviso: el estado no los guarda. */
  readonly absent: readonly number[] | null;
  /** Cerró, y no se pudo buscar el aviso de su cierre. No es que ya no esté. */
  readonly absentUnread?: boolean;
  /** La tanda 1, o null si no está. Con `batches` en 1 o más, null quiere decir que la red ya no la tiene. */
  readonly first: SeenBatch | null;
}
export interface SeenBatch {
  readonly round: bigint;
  readonly count: number;
  readonly commitment: string;
  readonly prizes: number;
  readonly alternates: number;
  /** La semilla y los elegidos, o null los dos si nadie la grabó. */
  readonly randomness: string | null;
  readonly selected: readonly number[] | null;
}

/** Lo que se publicó de un número: sus bases y, si se tiene, su lista. */
export interface Papers {
  readonly bases?: string | Uint8Array;
  readonly lines?: readonly string[];
}

export interface AuditOptions {
  readonly organizer: string;
  readonly series: string;
  /** Desde qué número: el 1, si no se dice. Para saber si uno está anulado alcanza con empezar en ese. */
  readonly from?: number;
  /** Hasta qué número, y no más de 1.000 por vez. Conviene pasarse: los libres del final no cuentan como huecos. */
  readonly upTo: number;
  /** Mira un número en la red por el id de su evento. Si algo no se pudo mirar, lanza. */
  readonly look: (id: string) => Promise<Seen>;
  /** La firma de una ronda que ya nació, 48 bytes en hexadecimal, o null si no se consiguió. */
  readonly signatureOf: (round: bigint) => Promise<string | null>;
  /** Lo que se publicó de un número, o null si no se publicó nada. Si no se pudo traer, lanza. Quien no tiene cómo saberlo no la pasa. */
  readonly papersOf?: (number: number) => Promise<Papers | null>;
  /** De a cuántos números a la vez. */
  readonly atOnce?: number;
}

export type WhyUnknown =
  /** La red no contestó. */
  | "could-not-look"
  /** El número se usó y la red ya borró el evento o su tanda: hace falta el recibo. */
  | "already-gone"
  /** Lo que contestó no cuadra consigo mismo. */
  | "does-not-add-up";

export interface BookResult {
  /** Los renglones que graba el contrato. Con la receta es uno solo, el primero del orden. */
  readonly selected: readonly number[];
  /** El orden completo y lo que da la regla sin sacar a nadie, si se tienen la lista y las bases que se sellaron. */
  readonly order: readonly number[] | null;
  readonly outcome: Outcome | null;
  /** Falso si es lo que grabó la red sin rehacer la cuenta, porque la cantidad de renglones pasa del tope del libro. */
  readonly recounted: boolean;
}

export interface VoidMark {
  /** El número cuyas bases lo anulan, y desde cuándo. */
  readonly by: number;
  readonly at: bigint;
  /** El motivo y el reemplazo están en las bases de ese número. Sin ellas van en null, y la anulación vale igual. */
  readonly reason: string | null;
  readonly replacedBy: number | null;
  /** Se anuló cuando su número público ya había nacido: quien lo anuló podía saber qué salió. Null si no se pudo saber. */
  readonly afterItsNumber: boolean | null;
}

/** Una nota anunciada en la red que no cuenta, o que no se puede saber si cuenta (docs/libro-numerado.md §7). */
export interface LooseNote {
  readonly kind: Note["kind"];
  readonly by: number;
  readonly at: bigint;
  readonly reason: string | null;
  readonly replacedBy: number | null;
  /**
   * `skips-a-number`: cuando se abrió el número que la lleva, uno del medio (`between`) todavía no estaba abierto. Quien audita se
   * detiene en el primero libre y no la habría visto. `cannot-tell`: de ese del medio no se sabe cuándo se abrió.
   */
  readonly why: "skips-a-number" | "cannot-tell";
  readonly between: number;
}

export interface NumberReport {
  readonly number: number;
  /** El número de su evento en la red. */
  readonly id: string;
  readonly state: NumberState;
  readonly color: BookColor;
  readonly why?: WhyUnknown;
  /** Si se abrió alguna vez, aunque del resto no se sepa. Null si ni eso se pudo mirar. */
  readonly used: boolean | null;
  readonly openedAt: bigint | null;
  /** Cuándo nace o nació su número público, si selló. */
  readonly numberAt: bigint | null;
  /** Null en `unknown`, como las tandas: de ahí vale solo lo que dijo la apertura. */
  readonly closed: boolean | null;
  /** Cuántas tandas selló. Más de una solo en `could-draw-more`, y entonces `result` es el de la primera. */
  readonly batches: number | null;
  /**
   * Las ausencias que se declararon al cerrar, o null si no cerró. `not-seen`: están solo en un aviso que dura unos días, y ya no está.
   * No quiere decir que no haya habido. `could-not-look`: no se pudo buscar ese aviso, y mirando otra vez se puede saber.
   */
  readonly absences: "none" | "declared" | "not-seen" | "could-not-look" | null;
  /** Desde cuándo lo puede cerrar cualquiera, si falta cerrar. Null también si selló más de una tanda: depende de la última. */
  readonly anyoneClosesAt: bigint | null;
  /** Abierto sin sellar, y todavía a tiempo de sellar. */
  readonly canStillSeal: boolean;
  /**
   * Quiénes salieron. En `sealed-not-recorded`, null no quiere decir que no haya resultado: no se consiguió el número público, o la
   * lista pasa del tope del libro (`too-many-lines` en `recipe`) y no se hizo la cuenta.
   */
  readonly result: BookResult | null;
  readonly recipe: readonly RecipeProblem[];
  /**
   * `missing` es que no se publicaron, `could-not-look`, que no se pudieron traer, y `not-compared`, que nadie las pidió o que no hubo
   * contra qué compararlas.
   */
  readonly bases: "ok" | "missing" | "could-not-look" | "not-compared" | "not-the-sealed-ones" | "unreadable" | "of-another-number";
  readonly list: "ok" | "missing" | "could-not-look" | "not-compared" | "not-the-sealed-one";
  /** Un hueco: libre cuando ya se había usado otro más alto. Pide una explicación. */
  readonly needsExplaining: boolean;
  /** Este número se abrió después que ese otro, que es mayor: el libro no se usó en orden. */
  readonly openedAfter: number | null;
  /** Los números anteriores que sellaron esta misma lista. No es una falta: es para mirar. */
  readonly sameListAs: readonly number[];
  /** Una marca encima del estado. Si además hay resultado, valen los dos datos y manda la anulación. */
  readonly void: VoidMark | null;
  readonly corrections: readonly { readonly by: number; readonly at: bigint; readonly reason: string | null }[];
  /** Las notas sobre este número que no cuentan. Están a la vista porque alguien las anunció. */
  readonly looseNotes: readonly LooseNote[];
  /**
   * Podría estar anulado o corregido y no saberse: antes del primer libre que le sigue hay uno que no se pudo leer, o la recorrida
   * terminó sin llegar a uno libre.
   */
  readonly mayHaveNotes: boolean;
}

export interface BookReport {
  readonly organizer: string;
  readonly series: string;
  readonly from: number;
  readonly upTo: number;
  /**
   * La hora de la red con que se miró: la más vieja de todas, o null si no contestó ninguna vez. Si quedó lejos de la de ahora, quien
   * contestó está atrasado y puede faltar lo último.
   */
  readonly lookedAt: bigint | null;
  /**
   * El último número recorrido no está libre: falta seguir, porque uno de más arriba puede anular a estos. En falso no quiere decir que
   * no haya números más arriba, y eso no se puede saber: quiere decir que ninguno puede anular a los que están antes del último.
   */
  readonly mustLookFurther: boolean;
  readonly numbers: readonly NumberReport[];
  /** Libres cuando ya se había usado otro más alto. */
  readonly holes: readonly number[];
  /**
   * Libres que serían un hueco si se usó alguno de los que no se pudieron mirar, o si seguían libres cuando se abrió uno más alto: se
   * abrió durante la recorrida y no se los pudo volver a mirar, o no se supo a qué hora se abrió.
   */
  readonly maybeHoles: readonly number[];
}

const MAX_NUMBERS = 1_000;
const COLOR: { readonly [S in NumberState]: BookColor } = {
  free: "grey",
  "opened-not-sealed": "yellow",
  "sealed-waiting": "grey",
  "sealed-not-recorded": "yellow",
  "drawn-not-closed": "yellow",
  "drawn-once": "green",
  "could-draw-more": "red",
  unknown: "none",
};

/** Lo que se supo de un número mirándolo solo, antes de compararlo con los demás. */
type Alone = Omit<NumberReport, "color" | "needsExplaining" | "openedAfter" | "sameListAs" | "void" | "corrections" | "looseNotes" | "mayHaveNotes"> & {
  readonly commitment: string | null;
  /** Lo que anunció al abrir, o null si no se pudo leer. */
  readonly notes: readonly SeenNote[] | null;
  /** La hora de la red con que se miró. */
  readonly time: bigint | null;
};
/** Una nota anunciada en la red. Sin las bases no se sabe el motivo. */
type SeenNote = Pick<Note, "kind" | "number" | "replacedBy"> & { readonly reason: string | null };

const nothing = { openedAt: null, numberAt: null, closed: null, batches: null, absences: null, anyoneClosesAt: null, canStillSeal: false, result: null, recipe: [], bases: "not-compared", list: "not-compared", commitment: null, notes: null, time: null } as const;

/** Con cuántas segundas miradas seguidas que fallan se da por caído a quien contesta. */
const FAILS_IN_A_ROW = 3;

type NoPapers = "missing" | "could-not-look" | "not-compared";
/**
 * A quién se le pregunta por un número. Lo que ya contestó bien no se le vuelve a preguntar en la misma recorrida: así una segunda
 * mirada nunca sabe menos de los papeles ni del número público que la primera.
 */
interface Asked {
  readonly look: AuditOptions["look"];
  /** Los papeles de un número, y qué se dice de los que faltan: no publicarlos, no poder traerlos y no pedirlos son tres cosas. */
  readonly papersOf: (number: number) => Promise<[Papers | null, NoPapers]>;
  /** El número público de una ronda, con su firma comprobada, o null si no se consiguió. */
  readonly randomnessOf: (round: bigint) => Promise<Uint8Array | null>;
  /** Suelta los papeles de un número que no se va a mirar de nuevo: pueden ser listas enormes. */
  readonly forget: (number: number) => void;
}
function asking({ look, signatureOf, papersOf }: AuditOptions): Asked {
  const papers = new Map<number, Papers | null>();
  const seeds = new Map<bigint, Uint8Array>();
  return {
    look,
    papersOf: async (number) => {
      if (!papersOf) return [null, "not-compared"];
      try {
        if (!papers.has(number)) papers.set(number, (await papersOf(number)) ?? null);
        return [papers.get(number) ?? null, "missing"];
      } catch {
        return [null, "could-not-look"];
      }
    },
    randomnessOf: async (round) => {
      if (!seeds.has(round)) {
        const signature = (await quietly(() => signatureOf(round))) ?? null;
        const point = signature !== null && /^[0-9a-f]{96}$/.test(signature) ? uncompressG1(hexToBytes(signature)) : null;
        const checked = point && checkSignature(round, point);
        if (checked?.status === "valid") seeds.set(round, checked.randomness);
      }
      return seeds.get(round) ?? null;
    },
    forget: (number) => void papers.delete(number),
  };
}

export async function auditBook(o: AuditOptions): Promise<BookReport> {
  const { from = 1, upTo } = o;
  if (![from, upTo].every(Number.isInteger) || from < 1 || upTo < from || upTo > MAX_NUMBER || upTo - from >= MAX_NUMBERS) {
    throw new RangeError(`se recorren de 1 a ${MAX_NUMBERS} números por vez, hasta el ${MAX_NUMBER}`);
  }
  const series = seriesName(o.series);
  const alone = new Array<Alone>(upTo - from + 1);
  const asked = asking(o);
  const look = async (number: number): Promise<Alone> => {
    const n = await lookAt(asked, bookId(o.organizer, series, number), series, number);
    if (!stumbled(n)) asked.forget(number);
    return n;
  };
  let next = from;
  const worker = async (): Promise<void> => {
    while (next <= upTo) {
      const number = next++;
      alone[number - from] = await look(number);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.atOnce ?? 4, alone.length)) }, worker));

  // La segunda mirada, de a uno. Si sabe menos queda la primera, y si fallan varias seguidas no se insiste con las que faltan.
  const lookAgain = async (which: (n: Alone, later: readonly Alone[]) => boolean): Promise<void> => {
    let failed = 0;
    for (const [i, n] of alone.entries()) {
      if (failed === FAILS_IN_A_ROW) return;
      if (!which(n, alone.slice(i + 1))) continue;
      const again = await look(n.number);
      failed = stumbled(again) ? failed + 1 : 0;
      if (isBetter(again, n)) alone[i] = again;
    }
  };
  // Un tropiezo de la red: uno solo sin mirar deja en duda a los de abajo. También si se supo que se usó y falló el resto.
  await lookAgain(stumbled);
  // Se miró libre y después se abrió otro más alto: puede que este también se haya abierto.
  await lookAgain((n, later) => n.state === "free" && later.some((l) => l.used === true) && !isHole(n, later));
  return together(o.organizer, series, alone);
}

/** Algo de ese número no se pudo mirar porque no contestaron, y mirando otra vez se puede saber. */
const stumbled = (n: Alone): boolean => n.why === "could-not-look" || n.absences === "could-not-look";

/**
 * Si una segunda mirada reemplaza a la primera: la marca no se borra nunca, y lo que ya se supo no se pierde. Si saben lo mismo vale la
 * más nueva, porque un nodo atrasado contesta cómo estaba antes.
 */
function isBetter(again: Alone, n: Alone): boolean {
  if (again.used !== true) return again.used === false && n.used !== true;
  const known = (x: Alone): number => (x.state !== "unknown" ? 2 : x.openedAt === null ? 0 : 1);
  const more = known(again) - known(n);
  return n.used !== true || more > 0 || (more === 0 && (again.time ?? 0n) >= (n.time ?? 0n));
}

/** Si estaba libre cuando ya se había usado uno más alto. Mirados en momentos distintos, libre y usado solos no lo dicen. */
function isHole(n: Alone, later: readonly Alone[]): boolean {
  const { state, time } = n;
  if (state !== "free" || time === null) return false;
  return later.some((l) => {
    // De uno que se vio usado y no a qué hora no se sabe nada, salvo que la red ya lo haya borrado: entonces se abrió mucho antes.
    const usedAt = l.openedAt ?? (l.why === "already-gone" ? l.time : null);
    return l.used === true && usedAt !== null && time >= usedAt;
  });
}

async function lookAt(asked: Asked, id: string, series: string, number: number): Promise<Alone> {
  const unknown = (why: WhyUnknown, used: boolean | null, more: Partial<Alone> = {}): Alone => ({ ...nothing, number, id, state: "unknown", why, used, ...more });
  let seen: Seen;
  try {
    seen = await asked.look(id);
  } catch {
    return unknown("could-not-look", null);
  }
  const { event, time } = seen;
  if (!seen.used) return event ? unknown("does-not-add-up", null, { time }) : { ...nothing, number, id, state: "free", used: false, notes: [], time };
  const missing = seen.cutShort ? "could-not-look" : "already-gone";
  if (!event) return unknown(missing, true, { time });
  if (event.batches > event.maxBatches || (event.batches === 0 && event.first)) return unknown("does-not-add-up", true, { time });

  try {
    if (!event.first && (event.batches > 0 || seen.cutShort)) {
      // Falta su tanda y el resto se leyó: lo que anunció al abrir vale igual.
      const { papers, none, published, notes } = await readPapers(asked, series, number, event);
      return unknown(missing, true, { time, openedAt: event.openedAt, bases: published.state, list: checkList(papers, none, event.listLock).state, notes });
    }
    return await readEvent(asked, series, number, id, time, event);
  } catch {
    // Datos que no tienen la forma de los del contrato: no se inventa un estado con ellos.
    return unknown("does-not-add-up", true, { time });
  }
}

/** Los papeles de un número contra lo que anunció y selló al abrir. */
async function readPapers(asked: Asked, series: string, number: number, event: SeenEvent) {
  const [papers, none] = await asked.papersOf(number);
  const published = checkBases(papers, none, event.terms, series, number);
  const announced = readMeta(event.meta, series, number);
  // Cuenta lo que se anunció al abrir, con las bases o sin ellas. Una nota que solo está en las bases no la vio nadie hasta que se
  // publicaron: si valiera, se podría guardar y mostrar solo cuando conviene.
  const notes = (["void", "correction"] as const).flatMap((kind) =>
    (announced?.[kind === "void" ? "voids" : "corrects"] ?? []).map((n): SeenNote => {
      const own = published.bases?.notes.find((x) => x.kind === kind && x.number === n);
      return { kind, number: n, reason: own?.reason ?? null, replacedBy: own?.replacedBy ?? null };
    }),
  );
  return { papers, none, published, announced, notes };
}

async function readEvent(asked: Asked, series: string, number: number, id: string, now: bigint, event: SeenEvent): Promise<Alone> {
  const { first } = event;
  const { papers, none, published, announced, notes } = await readPapers(asked, series, number, event);
  const sealed = first ? { hash: first.commitment, count: first.count } : event.listLock;
  const list = checkList(papers, none, sealed);
  const recipe: RecipeProblem[] = recipeProblems({ ...event, first });
  if (event.absent && event.absent.length > 0) recipe.push("absences");
  recipe.push(...paperProblems({ meta: event.meta, announced, bases: published.bases, count: sealed?.count ?? null, lines: list.lines }));

  const seedOf = async (b: SeenBatch): Promise<Uint8Array | null> => {
    if (b.randomness !== null) return hexToBytes(b.randomness);
    return now < roundTimeOf(b.round) ? null : asked.randomnessOf(b.round);
  };
  // La cantidad la dijo quien abrió, y el contrato acepta cualquiera: no se arma una cuenta de miles de millones de renglones.
  const countable = first !== null && first.count <= MAX_LINES;
  const seed = countable ? await seedOf(first) : null;
  const result = first && seed ? resultOf(id, first, seed, list.lines, published.bases) : !countable && first?.selected ? { selected: first.selected, order: null, outcome: null, recounted: false } : null;
  // Lo grabado tiene que ser lo que da la cuenta. Si no, quien contestó no es de fiar.
  if (countable && first.selected && (!result || result.selected.length !== first.selected.length || result.selected.some((l, i) => l !== first.selected?.[i]))) {
    throw new RangeError("lo grabado no es lo que da la semilla");
  }

  const state = stateOf(event, now);
  return {
    number,
    id,
    state,
    used: true,
    openedAt: event.openedAt,
    numberAt: first ? roundTimeOf(first.round) : null,
    closed: event.closed,
    batches: event.batches,
    absences: !event.closed ? null : event.absentUnread ? "could-not-look" : event.absent === null ? "not-seen" : event.absent.length > 0 ? "declared" : "none",
    anyoneClosesAt: event.closed || event.batches > 1 ? null : anyoneClosesAt(event.endsAt, first?.round ?? null),
    canStillSeal: event.batches < event.maxBatches && !event.closed && now <= event.endsAt,
    result,
    recipe,
    bases: published.state,
    list: list.state,
    commitment: first?.commitment ?? null,
    notes,
    time: now,
  };
}

/** Una falla de quien trae el número público no es una falla de la red. */
async function quietly<T>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask();
  } catch {
    return null;
  }
}

/** Lo que se tiene de un número: su anuncio, sus bases si son las selladas, cuántos renglones selló y su lista si es la sellada. */
export interface SealedPapers {
  readonly meta: string | null;
  readonly announced: ReturnType<typeof readMeta>;
  readonly bases: Required<Bases> | null;
  readonly count: number | null;
  readonly lines: readonly string[] | null;
}
/** En qué se apartan de la receta esos papeles. Cada uno se mira con lo que haya: la lista, también si no se publicaron las bases. */
export function paperProblems({ meta, announced, bases, count, lines }: SealedPapers): RecipeProblem[] {
  const problems: RecipeProblem[] = [];
  if (lines && listTrouble(lines) !== null) problems.push("not-a-list-of-the-book");
  if (bases && count !== null && !fits(bases, count, lines)) problems.push("bases-do-not-fit-the-list");
  if (!announced || (bases && meta !== metaOf(bases))) problems.push("not-its-announcement");
  return problems;
}

/** Si lo que dicen las bases de la lista es lo que se selló. Con la lista a la vista se mira también la gente y la regla. */
function fits(bases: Bases, count: number, lines: readonly string[] | null): boolean {
  return bases.lines === count && (!lines || (peopleLeft(bases) === new Set(peopleByLine(lines)).size && ruleProblem(bases.rule, lines) === null));
}

function stateOf(e: SeenEvent, now: bigint): NumberState {
  if (e.maxBatches !== 1) return "could-draw-more";
  if (!e.first) return "opened-not-sealed";
  if (e.first.selected) return e.closed ? "drawn-once" : "drawn-not-closed";
  return now < roundTimeOf(e.first.round) ? "sealed-waiting" : "sealed-not-recorded";
}

function resultOf(id: string, b: SeenBatch, seed: Uint8Array, lines: readonly string[] | null, bases: Bases | null): BookResult {
  const hash = drawHash(id, 1, hexToBytes(b.commitment));
  const selected = walk(seed, hash, b.count, b.prizes + b.alternates);
  // El orden entero, solo con la lista a la vista: sin ella, la cantidad es la que dijo quien abrió y puede ser enorme.
  const order = lines ? fullOrder(seed, hash, lines.length) : null;
  const outcome = order && lines && bases && ruleProblem(bases.rule, lines) === null ? applyRule(bases.rule, lines, order) : null;
  return { selected, order, outcome, recounted: true };
}

/** Las bases publicadas de un número contra la huella que selló (`terms`). */
export function checkBases(papers: Papers | null, none: NoPapers, terms: string, series: string, number: number): { state: NumberReport["bases"]; bases: Required<Bases> | null } {
  if (papers?.bases === undefined) return { state: none, bases: null };
  if (basesHash(papers.bases) !== terms) return { state: "not-the-sealed-ones", bases: null };
  try {
    const bases = readBases(papers.bases);
    return bases.series === series && bases.number === number ? { state: "ok", bases } : { state: "of-another-number", bases: null };
  } catch (e) {
    if (e instanceof BookError) return { state: "unreadable", bases: null };
    throw e;
  }
}

/** La lista publicada contra la huella y la cantidad que selló. */
export function checkList(papers: Papers | null, none: NoPapers, sealed: { readonly hash: string; readonly count: number } | null): { state: NumberReport["list"]; lines: readonly string[] | null } {
  if (papers?.lines === undefined) return { state: none, lines: null };
  if (!sealed) return { state: "not-compared", lines: null };
  const { lines } = papers;
  return lines.length === sealed.count && bytesToHex(listHash([...lines])) === sealed.hash ? { state: "ok", lines } : { state: "not-the-sealed-one", lines: null };
}

const SEVERITY: readonly BookColor[] = ["green", "grey", "yellow", "red"];
const worse = (a: BookColor, b: BookColor): BookColor => (SEVERITY.indexOf(a) >= SEVERITY.indexOf(b) ? a : b);

function colorOf(n: Alone): BookColor {
  if (n.state === "unknown") return "none";
  let color = COLOR[n.state];
  if (n.recipe.length > 0) color = worse(color, "yellow");
  if (["not-the-sealed-ones", "of-another-number"].includes(n.bases) || n.list === "not-the-sealed-one") color = worse(color, "red");
  // Las ausencias que no se pudieron buscar se pueden saber mirando de nuevo. Con las que ya no están no se puede, y queda dicho.
  if (n.bases === "unreadable" || n.absences === "could-not-look") color = worse(color, "yellow");
  return color;
}

/**
 * Por qué no cuenta una nota sellada a la hora `at`, o null si cuenta. `between` son los números que hay entre el que nombra y el que la
 * lleva: todos tenían que estar abiertos a esa hora. Si no, quien organiza la dejaría preparada en un número lejano, que nadie recorre,
 * y la mostraría solo si no le gustó lo que salió.
 */
function whyLoose(between: readonly Alone[], at: bigint): Pick<LooseNote, "why" | "between"> | null {
  let doubt: Pick<LooseNote, "why" | "between"> | null = null;
  for (const b of between) {
    if (b.openedAt !== null && b.openedAt <= at) continue;
    // Libre en un bloque anterior a la nota no quiere decir libre cuando se selló.
    if (b.openedAt !== null || (b.state === "free" && b.time !== null && b.time >= at)) return { why: "skips-a-number", between: b.number };
    doubt ??= { why: "cannot-tell", between: b.number };
  }
  return doubt;
}

/** Lo que solo se ve con todos los números juntos: los huecos, el orden en que se abrieron, las listas repetidas y las notas. */
function together(organizer: string, series: string, alone: readonly Alone[]): BookReport {
  const numbers = alone.map(({ commitment, notes: _notes, time: _time, ...n }, i): NumberReport => {
    const later = alone.slice(i + 1);
    const about = later.flatMap((l, j) =>
      (l.notes ?? [])
        .filter((x) => x.number === n.number)
        .map(({ kind, reason, replacedBy }) => ({ kind, by: l.number, at: l.openedAt as bigint, reason, replacedBy, loose: whyLoose(later.slice(0, j), l.openedAt as bigint) })),
    );
    // Entre las que cuentan, la del número más bajo es también la que se selló primero: la otra lo tuvo que encontrar abierto.
    const notes = about.filter((x) => x.loose === null);
    // Vale la primera: anular dos veces no cambia nada, y anular después el número que lo anuló tampoco lo revive.
    const voided = notes.find((x) => x.kind === "void");
    // Más allá del primer libre no hay ninguna que cuente.
    const last = later.find((l) => l.state === "free" || l.notes === null);
    const earlier = later.find((l) => l.openedAt !== null && n.openedAt !== null && l.openedAt < n.openedAt);
    // Un número anulado no vale, y verde diría que sí. De uno que nadie abrió no hay nada que valer: la anulación explica el hueco.
    // Si la nota está en la red y no se sabe si cuenta, tampoco se sabe si el número vale.
    const shaken = voided ? n.state !== "free" : about.some((x) => x.kind === "void" && x.loose?.why === "cannot-tell");
    const color = colorOf(alone[i] as Alone);
    return {
      ...n,
      color: shaken && n.state !== "unknown" ? worse(color, "yellow") : color,
      needsExplaining: isHole(alone[i] as Alone, later),
      openedAfter: earlier?.number ?? null,
      sameListAs: commitment === null ? [] : alone.slice(0, i).filter((l) => l.commitment === commitment).map((l) => l.number),
      void: voided ? { by: voided.by, at: voided.at, reason: voided.reason, replacedBy: voided.replacedBy, afterItsNumber: n.state === "unknown" ? null : n.numberAt !== null && voided.at >= n.numberAt } : null,
      corrections: notes.filter((x) => x.kind === "correction").map(({ by, at, reason }) => ({ by, at, reason })),
      looseNotes: about.flatMap(({ loose, ...x }) => (loose ? [{ ...x, ...loose }] : [])),
      mayHaveNotes: last === undefined || last.notes === null,
    };
  });
  const holes = numbers.filter((n) => n.needsExplaining).map((n) => n.number);
  const maybeHoles = numbers.filter((n, i) => n.state === "free" && !n.needsExplaining && numbers.slice(i + 1).some((l) => l.used !== false)).map((n) => n.number);
  const times = alone.flatMap((l) => l.time ?? []);
  const lookedAt = times.length === 0 ? null : times.reduce((a, b) => (b < a ? b : a));
  const [first, last] = [alone[0], alone.at(-1)] as [Alone, Alone];
  return { organizer, series, from: first.number, upTo: last.number, lookedAt, mustLookFurther: last.state !== "free", numbers, holes, maybeHoles };
}
