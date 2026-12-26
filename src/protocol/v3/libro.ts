import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { canonicalList, listHash } from "../canonical";
import { orderLines } from "../orden-de-la-lista";
import { CLOSE_GRACE, FLAG_DURABLE_KEY, FLAG_FIXED_LIST, MAX_META_BYTES } from "./constantes";
import { decodeAddress, eventId } from "./direccion";
import type { CloseArgs, OpenArgs } from "./evento";
import { programHash } from "./lista";
import { groupOf, oddParticipations } from "./participaciones";
import { ONE_PER_PERSON, WHOLE_ORDER, onePerPersonWords, peopleByLine, ruleProblem, ruleShapeProblem, ruleWords, splitGroup, unreservedGroups, wholeOrderWords, type Language, type Rule } from "./reglas";
import { roundTimeOf } from "./ronda";
import { hasHidden, hasOddSpaces, lookOf } from "./texto-del-libro";

/**
 * El libro numerado (docs/libro-numerado.md): una serie, como «Bonos 2027», con sus números 1, 2, 3. Cada número se abre una sola vez
 * en la vida y da un solo resultado. Acá están la clave, las bases y la apertura. No usa la red.
 *
 * El contrato v3 ya da lo que hace falta (docs/protocolo-v3.md §5.4): la clave durable deja abrir una vez y el tope de una tanda deja
 * sellar una vez. Que un número esté abierto no quiere decir que se sorteó: eso lo mira `auditoria-del-libro.ts`.
 */

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const sha = (text: string | Uint8Array): string => bytesToHex(sha256(typeof text === "string" ? utf8(text) : text));

export const SERIES_TAG = "tinkazo-series/1";
export const NOTE_TAG = "tinkazo-book-note/1";
export const MAX_SERIES_BYTES = 80;
export const MAX_NUMBER = 0xffff_ffff;
/** Los días que la red guarda un número después del sorteo: los más que admite el contrato. */
export const TAIL_DAYS = 30;
/** Lo que se espera el número público antes de anular el número del libro. */
export const WAIT_DAYS = 7;
export const MAX_BASES_BYTES = 20_000;
/** Más renglones que estos no entran en el libro. Es el tope del recibo (docs/recibo-v3.md). */
export const MAX_LINES = 100_000;
const MAX_NAME_BYTES = 80;
const MAX_TEXT_BYTES = 1_000;
const MAX_NOTES = 50;

export type BookErrorCode =
  | "bad-series"
  | "bad-number"
  | "bad-text"
  | "bad-register"
  | "bad-rule"
  | "bad-note"
  | "bad-list"
  | "bad-closer"
  | "bases-too-long"
  | "bases-not-as-written";

/** Algo que no se puede abrir así. `detail` dice qué, en una palabra que un programa puede mirar. */
export class BookError extends RangeError {
  constructor(
    readonly code: BookErrorCode,
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = "BookError";
  }
}

/* ------------------------------------------------------------ la clave */

/** Un texto de un renglón: en NFC, recortado, sin caracteres de control, saltos ni nada que no se vea, y con el largo en bytes. */
function cleanText(raw: unknown, max: number, code: BookErrorCode, what: string): string {
  if (typeof raw !== "string") throw new BookError(code, `${what}-not-text`);
  if (/[\p{Cc}\u2028\u2029]/u.test(raw)) throw new BookError(code, `${what}-line-break-or-control`);
  // La mitad suelta de un emoji no tiene bytes propios: dos textos distintos darían la misma huella.
  if (/\p{Cs}/u.test(raw)) throw new BookError(code, `${what}-broken-character`);
  const text = raw.normalize("NFC").trim();
  if (text === "") throw new BookError(code, `${what}-empty`);
  if (hasHidden(text)) throw new BookError(code, `${what}-hidden-character`);
  if (utf8(text).length > max) throw new BookError(code, `${what}-too-long`);
  return text;
}

/** Lo mismo para un nombre que se compara con otros: además, con un solo espacio común entre palabras. */
function cleanName(raw: unknown, max: number, code: BookErrorCode, what: string): string {
  const text = cleanText(raw, max, code, what);
  if (hasOddSpaces(text)) throw new BookError(code, `${what}-odd-spaces`);
  return text;
}

/** El nombre de la serie como entra en la clave. */
export const seriesName = (raw: string): string => cleanName(raw, MAX_SERIES_BYTES, "bad-series", "series");

const checkNumber = (n: unknown): number => {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_NUMBER) throw new BookError("bad-number", "from-1-to-4294967295");
  return n;
};

/** La clave de un número del libro: `SHA-256("tinkazo-series/1" LF serie LF número)`. */
export function bookKey(series: string, number: number): string {
  return sha(`${SERIES_TAG}\n${seriesName(series)}\n${checkNumber(number)}`);
}

/** Dónde vive ese número en la red. Lo calcula cualquiera, también antes de que se abra. */
export const bookId = (organizer: string, series: string, number: number): string => eventId(organizer, bookKey(series, number), true);

/* ----------------------------------------------- corregir y anular */

/**
 * Lo que un número dice de otro anterior. Va en las bases de un número que se abre después, y la apertura lo anuncia en la red
 * (`metaOf`): así quien organiza no puede guardarse una anulación y mostrarla solo si no le gustó lo que salió. Por lo mismo cuenta solo
 * si, cuando se abre el número que la lleva, todos los que hay entre los dos ya están abiertos.
 * - `void`: ese número no vale, también si después tuvo resultado.
 * - `correction`: ese número vale, y algo de lo que se publicó de él estaba mal.
 */
export interface Note {
  readonly kind: "void" | "correction";
  readonly number: number;
  readonly reason: string;
  /** El número que lo reemplaza, o null si ninguno. En una corrección es null: ese número sigue valiendo. */
  readonly replacedBy: number | null;
}

/** El texto de una corrección o una anulación, para publicarlo suelto. Sus bytes exactos son los que dan `noteHash`. */
export function noteText(series: string, note: Note): string {
  const n = checkNote(note);
  return JSON.stringify({ tag: NOTE_TAG, kind: n.kind, series: seriesName(series), number: n.number, reason: n.reason, replaced_by: n.replacedBy }, null, 2);
}
export const noteHash = (series: string, note: Note): string => sha(noteText(series, note));

function checkNote(note: Note): Note {
  if (note.kind !== "void" && note.kind !== "correction") throw new BookError("bad-note", "kind");
  const number = checkNumber(note.number);
  const reason = cleanText(note.reason, MAX_TEXT_BYTES, "bad-note", "reason");
  const replacedBy = note.replacedBy === null ? null : checkNumber(note.replacedBy);
  if (replacedBy !== null && replacedBy <= number) throw new BookError("bad-note", "replaced-by-an-earlier-number");
  if (replacedBy !== null && note.kind === "correction") throw new BookError("bad-note", "a-correction-replaces-nothing");
  return { kind: note.kind, number, reason, replacedBy };
}

const announcement = (series: string, number: number, voids: readonly number[], corrects: readonly number[]): string => {
  const list = (verb: string, numbers: readonly number[]): string => (numbers.length === 0 ? "" : ` ${verb} ${[...numbers].sort((a, b) => a - b).join(",")}`);
  return `${seriesName(series)} #${number}${list("anula", voids)}${list("corrige", corrects)}`;
};

/** El texto corto con que se abre un número: la serie, el número, y a cuáles anula o corrige (§7 de la norma). */
export function metaOf({ series, number, notes = [] }: Pick<Bases, "series" | "number" | "notes">): string {
  const of = (kind: Note["kind"]): number[] => notes.filter((n) => n.kind === kind).map((n) => n.number);
  return announcement(series, number, of("void"), of("correction"));
}

/** Lo que anunció una apertura, o null si su texto no es el de ese número del libro. Tiene que estar escrito como lo escribe `metaOf`. */
export function readMeta(meta: string | null, series: string, number: number): { readonly voids: readonly number[]; readonly corrects: readonly number[] } | null {
  const start = announcement(series, number, [], []);
  if (meta === null || !meta.startsWith(start)) return null;
  const m = /^(?: anula ([0-9,]+))?(?: corrige ([0-9,]+))?$/.exec(meta.slice(start.length));
  if (!m) return null;
  const numbers = (text: string | undefined): number[] => (text === undefined ? [] : text.split(",").map(Number));
  const [voids, corrects] = [numbers(m[1]), numbers(m[2])];
  const good = [voids, corrects].every((ns) => new Set(ns).size === ns.length && ns.every((n) => n >= 1 && n < number));
  return good && announcement(series, number, voids, corrects) === meta ? { voids, corrects } : null;
}

/* ------------------------------------------------------------ las bases */

/** Lo que decide quien organiza. Lo demás que llevan las bases sale de acá. */
export interface Bases {
  readonly lang: Language;
  readonly series: string;
  readonly number: number;
  /** Qué se reparte. */
  readonly what: string;
  /** Cuántas personas había en el registro de origen, y cuántas quedaron afuera por cada motivo. */
  readonly register: { readonly total: number; readonly leftOut: readonly LeftOut[] };
  /** Cuántos renglones tiene la lista: más que personas, si alguien tiene varias participaciones. */
  readonly lines: number;
  readonly rule: Rule;
  readonly notes?: readonly Note[];
}
export interface LeftOut {
  readonly why: string;
  readonly count: number;
}

/** Cuántas personas quedan en la lista según el registro. */
export const peopleLeft = (b: Pick<Bases, "register">): number => b.register.total - b.register.leftOut.reduce((n, l) => n + l.count, 0);

const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1;

function checkRule(rule: Rule): Rule {
  const name = (raw: string): string => {
    const text = cleanName(raw, MAX_NAME_BYTES, "bad-rule", "name");
    if (text !== raw) throw new BookError("bad-rule", "name-not-clean");
    return text;
  };
  if (rule.name === "split") rule.into.forEach(name);
  else if (rule.name === "seats") rule.reserved.forEach((r) => name(r.group));
  else if (rule.name !== "pick") throw new BookError("bad-rule", "name");
  const problem = ruleShapeProblem(rule);
  if (problem) throw new BookError("bad-rule", problem);
  return rule;
}

function checkBases(b: Bases): Required<Bases> {
  if (b.lang !== "es" && b.lang !== "en") throw new BookError("bad-text", "lang");
  const number = checkNumber(b.number);
  const { total } = b.register;
  if (!isCount(total) || !b.register.leftOut.every((l) => isCount(l.count))) throw new BookError("bad-register", "not-a-count");
  const leftOut = b.register.leftOut.map((l) => ({ why: cleanText(l.why, MAX_TEXT_BYTES, "bad-register", "why"), count: l.count }));
  if (peopleLeft(b) < 2) throw new BookError("bad-register", "fewer-than-two-people");
  if (!isCount(b.lines) || b.lines < peopleLeft(b)) throw new BookError("bad-register", "fewer-lines-than-people");
  const notes = (b.notes ?? []).map(checkNote);
  if (notes.length > MAX_NOTES) throw new BookError("bad-note", "too-many");
  // Un número habla solo de los que ya pasaron, y no promete un reemplazo que todavía no existe.
  if (notes.some((n) => n.number >= number || (n.replacedBy ?? 0) > number)) throw new BookError("bad-note", "not-about-an-earlier-number");
  if (new Set(notes.map((n) => `${n.kind} ${n.number}`)).size !== notes.length) throw new BookError("bad-note", "twice");
  // Una nota que no entra en el anuncio de la red no se vería: van menos por número.
  if (utf8(metaOf({ series: b.series, number, notes })).length > MAX_META_BYTES) throw new BookError("bad-note", "do-not-fit-the-announcement");
  return {
    lang: b.lang,
    series: seriesName(b.series),
    number,
    what: cleanText(b.what, MAX_TEXT_BYTES, "bad-text", "what"),
    register: { total, leftOut },
    lines: b.lines,
    rule: checkRule(b.rule),
    notes,
  };
}

/** Qué pasa si el número público no sale, con las mismas palabras siempre. */
const ifNoNumberWords = (lang: Language): string =>
  lang === "es"
    ? `Si el número público no sale en ${WAIT_DAYS} días, este número del libro se anula con una nota en otro que se abra después. Con esa nota sigue anulado aunque el número público aparezca más tarde.`
    : `If the public number does not come out within ${WAIT_DAYS} days, this number of the book is voided with a note in another one opened later. With that note it stays void even if the public number appears afterwards.`;

/** La regla con los campos en su orden (§4 de la norma). */
function ruleFields(rule: Rule, lang: Language): object {
  const words = ruleWords(rule, lang);
  if (rule.name === "pick") return { name: rule.name, places: rule.places, words };
  if (rule.name === "split") return { name: rule.name, into: [...rule.into], words };
  return { name: rule.name, places: rule.places, reserved: rule.reserved.map((r) => ({ group: r.group, places: r.places })), words };
}

/**
 * Las bases como se publican: estos bytes exactos son los que se sellan. El orden de los campos es fijo, y lo que se puede calcular
 * (las personas, las palabras de cada regla, la huella de cada nota) lo escribe esta función y no quien organiza.
 */
export function basesText(bases: Bases): string {
  const b = checkBases(bases);
  const text = JSON.stringify(
    {
      v: 1,
      lang: b.lang,
      series: b.series,
      number: b.number,
      what: b.what,
      register: { total: b.register.total, left_out: b.register.leftOut.map((l) => ({ why: l.why, count: l.count })) },
      people: peopleLeft(b),
      lines: b.lines,
      order: { name: WHOLE_ORDER, words: wholeOrderWords(b.lang) },
      rule: ruleFields(b.rule, b.lang),
      repeats: { name: ONE_PER_PERSON, words: onePerPersonWords(b.lang) },
      if_no_number: { name: "void", wait_days: WAIT_DAYS, words: ifNoNumberWords(b.lang) },
      notes: b.notes.map((n) => ({ kind: n.kind, number: n.number, reason: n.reason, replaced_by: n.replacedBy, hash: noteHash(b.series, n) })),
    },
    null,
    2,
  );
  if (utf8(text).length > MAX_BASES_BYTES) throw new BookError("bases-too-long", String(MAX_BASES_BYTES));
  return text;
}

/** La huella que se sella en `terms`: la de los bytes tal como se publicaron. */
export const basesHash = (published: string | Uint8Array): string => sha(published);

/**
 * Lee unas bases publicadas. Valen solo si volver a escribirlas da los mismos bytes: así no puede haber un campo repetido, uno de más,
 * ni unas palabras que digan otra cosa que la regla. Lanza `BookError` si no.
 */
export function readBases(published: string | Uint8Array): Required<Bases> {
  const wrong = (detail: string): BookError => new BookError("bases-not-as-written", detail);
  let text: string;
  let raw: unknown;
  try {
    if ((typeof published === "string" ? utf8(published) : published).length > MAX_BASES_BYTES) throw new BookError("bases-too-long", String(MAX_BASES_BYTES));
    text = typeof published === "string" ? published : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(published);
    raw = JSON.parse(text);
  } catch (e) {
    throw e instanceof BookError ? e : wrong("not-json");
  }
  let bases: Required<Bases>;
  let again: string;
  try {
    bases = checkBases(basesFrom(raw));
    again = basesText(bases);
  } catch (e) {
    throw e instanceof BookError ? e : wrong("fields");
  }
  if (again !== text) throw wrong("bytes");
  return bases;
}

type Fields = { readonly [field: string]: unknown };
const fieldsOf = (x: unknown): Fields => {
  if (typeof x !== "object" || x === null || Array.isArray(x)) throw new BookError("bases-not-as-written", "fields");
  return x as Fields;
};
const each = <T>(x: unknown, read: (item: unknown) => T): T[] => {
  if (!Array.isArray(x)) throw new BookError("bases-not-as-written", "fields");
  return x.map(read);
};

function ruleFrom(raw: unknown): Rule {
  const r = fieldsOf(raw);
  const places = r.places as number;
  if (r.name === "pick") return { name: "pick", places };
  if (r.name === "split") return { name: "split", into: each(r.into, (x) => x as string) };
  if (r.name !== "seats") throw new BookError("bad-rule", "name");
  return { name: "seats", places, reserved: each(r.reserved, (x) => ({ group: fieldsOf(x).group as string, places: fieldsOf(x).places as number })) };
}

/** Los campos de unas bases, sin creerles el tipo: los de cada uno los mira `checkBases`, que recibe lo que devuelve esta. */
function basesFrom(raw: unknown): Bases {
  const o = fieldsOf(raw);
  const register = fieldsOf(o.register);
  return {
    lang: o.lang as Language,
    series: o.series as string,
    number: o.number as number,
    what: o.what as string,
    register: { total: register.total as number, leftOut: each(register.left_out, (x) => ({ why: fieldsOf(x).why as string, count: fieldsOf(x).count as number })) },
    lines: o.lines as number,
    rule: ruleFrom(o.rule),
    notes: each(o.notes, (x) => {
      const n = fieldsOf(x);
      return { kind: n.kind as Note["kind"], number: n.number as number, reason: n.reason as string, replacedBy: n.replaced_by as number | null };
    }),
  };
}

/* ------------------------------------------------------------ la lista */

export type ListTrouble =
  | "too-few"
  | "too-many"
  /** Un renglón no es como se hashea: con espacios de más, con una coma, repetido, muy corto, sin NFC o con algo que no se ve. */
  | "not-clean"
  /** «(3/2)», «(1/11)» o el grupo escrito después de las participaciones. */
  | "bad-entries"
  /** Dos personas que se ven iguales y no están escritas igual: contarían como dos. */
  | "same-look"
  /** A alguien le falta una de sus participaciones, o está también sin número. */
  | "missing-entries"
  | "not-in-order";

/** Qué le falta a una lista para entrar en el libro, o null. */
export function listTrouble(lines: readonly string[]): ListTrouble | null {
  if (lines.length < 2) return "too-few";
  if (lines.length > MAX_LINES) return "too-many";
  const canonical = canonicalList(lines.join("\n"));
  if (canonical.length !== lines.length || lines.some((l, i) => l !== canonical[i] || l !== l.normalize("NFC") || /[\p{Cc}\u2028\u2029\p{Cs}]/u.test(l) || hasHidden(l) || hasOddSpaces(l))) return "not-clean";
  const people = peopleByLine(lines);
  const beforeTheGroup = people.flatMap((p) => splitGroup(p)?.base ?? []);
  if (oddParticipations([...lines, ...beforeTheGroup]).length > 0 || beforeTheGroup.some((b) => groupOf(b) !== null)) return "bad-entries";
  const each = new Set(people);
  if (new Set([...each].map(lookOf)).size !== each.size) return "same-look";
  const own = new Map<string, string[]>();
  lines.forEach((l, i) => own.set(people[i] as string, [...(own.get(people[i] as string) ?? []), l]));
  for (const [person, his] of own) {
    // Quien tiene una sola va sin número: «Ana» y «Ana (1/1)» serían dos listas para la misma gente.
    if (his.length === 1 ? his[0] !== person : !Array.from({ length: his.length }, (_, k) => `${person} (${k + 1}/${his.length})`).every((l) => his.includes(l))) return "missing-entries";
  }
  return orderLines(lines).every((l, i) => l === lines[i]) ? null : "not-in-order";
}

/* --------------------------------------------------------- la apertura */

/**
 * Las etiquetas de un número del libro: siempre una sola, la del orden entero (docs/protocolo-v3.md §7.3), sin importar cuántos
 * renglones haya. Con una por renglón, el comprobante le diría a quien quedó en espera que ganó su lugar.
 */
export const ORDER_LABELS: readonly string[] = ["Orden completo"];

export interface Opening {
  readonly organizer: string;
  readonly bases: Bases;
  readonly lines: readonly string[];
  /** La hora del último bloque, en segundos. No la del aparato, que puede ir adelantado. */
  readonly now: bigint;
  /** El contrato que abre y cierra en la misma llamada, si se usa uno. Es el único aparato que admite el libro. */
  readonly closer?: string;
  /** Segundos entre el sello y el número público: de 30 a 600. */
  readonly margin?: number;
  /** En `seats`, los grupos de la lista que no tienen reserva y quien organiza ya confirmó: uno puede ser otro mal escrito. */
  readonly withoutReserve?: readonly string[];
}

/** Cuánto vale el pedido firmado, y hasta cuándo se puede sellar: corto, para que a la media hora lo pueda cerrar cualquiera. */
export const OPEN_FOR = 300n;

/** Los argumentos con que se abre un número del libro, con su lista sellada en la misma llamada (§6 de la norma). */
export function openingOf({ organizer, bases, lines, now, closer, margin = 60, withoutReserve = [] }: Opening): Omit<OpenArgs, "time" | "room"> {
  const text = basesText(bases);
  const trouble = listTrouble(lines);
  if (trouble) throw new BookError("bad-list", trouble);
  const people = new Set(peopleByLine(lines)).size;
  if (bases.lines !== lines.length || peopleLeft(bases) !== people) throw new BookError("bad-register", "does-not-match-the-list");
  const problem = ruleProblem(bases.rule, lines);
  if (problem) throw new BookError("bad-rule", problem);
  const unconfirmed = unreservedGroups(bases.rule, lines).filter((g) => !withoutReserve.includes(g));
  if (unconfirmed.length > 0) throw new BookError("bad-rule", `group-without-reserve: ${unconfirmed.join(", ")}`);
  if (closer !== undefined && (closer === organizer || decodeAddress(closer).kind !== "contract")) throw new BookError("bad-closer", "not-a-contract");
  const hash = bytesToHex(listHash([...lines]));
  return {
    organizer,
    key: bookKey(bases.series, bases.number),
    devices: closer === undefined ? [] : [closer],
    flags: FLAG_DURABLE_KEY | FLAG_FIXED_LIST,
    maxBatches: 1,
    notBefore: 0n,
    endsAt: now + OPEN_FOR,
    tailDays: TAIL_DAYS,
    validUntil: now + OPEN_FOR,
    meta: metaOf(bases),
    terms: basesHash(text),
    listLock: { hash, count: lines.length },
    first: {
      addCount: lines.length,
      addHash: hash,
      retire: [],
      absent: [],
      prizes: ORDER_LABELS.length,
      alternates: 0,
      pool: "remaining",
      when: { now: margin },
      program: bytesToHex(programHash(ORDER_LABELS)),
      meta: "",
    },
  };
}

/** Los argumentos del cierre. `openedAt` es la hora que devolvió la apertura. */
export const closingOf = (by: string, openedAt: bigint): Omit<CloseArgs, "time"> => ({ by, openedAt, batches: 1, absent: [] });

/** Desde qué segundo puede cerrar cualquiera (docs/protocolo-v3.md §5.5). `round` es la de su tanda, o null si no selló ninguna. */
export function anyoneClosesAt(endsAt: bigint, round: bigint | null): bigint {
  const afterTheWindow = endsAt + 1n;
  const afterTheNumber = round === null ? 0n : roundTimeOf(round) + BigInt(CLOSE_GRACE);
  return afterTheWindow > afterTheNumber ? afterTheWindow : afterTheNumber;
}

/** En qué se aparta de la receta una apertura. Con cualquiera de estas, el número no es verde. */
export type RecipeProblem =
  | "can-be-opened-again"
  | "more-than-one-batch"
  | "list-can-grow"
  | "list-not-announced"
  | "everyone-can-return"
  | "devices"
  | "alternates"
  | "more-than-one-place"
  | "window-too-long"
  /** Se abrió con una hora desde la que recién se puede sellar. */
  | "not-before"
  /** La red lo guarda menos que lo que dice la receta: una nota que lleve se podría dejar vencer. */
  | "short-tail"
  /** El pedido no vale justo hasta que termina el plazo. Se ve en los argumentos y en los avisos, no en el estado. */
  | "valid-until"
  /** Lo que dice la apertura en la red no es el texto de ese número, o no nombra a los mismos que las notas de sus bases. */
  | "not-its-announcement"
  | "absences"
  | "too-many-lines"
  /** La lista sellada no vale para el libro (`listTrouble`): alguien puede estar dos veces. Se ve solo con la lista. */
  | "not-a-list-of-the-book"
  | "bases-do-not-fit-the-list";

export interface RecipeFacts {
  readonly openedAt: bigint;
  readonly notBefore: bigint;
  readonly endsAt: bigint;
  readonly tailDays: number;
  /** Sin él no se dice nada de hasta cuándo valía el pedido. */
  readonly validUntil?: bigint;
  readonly flags: number;
  readonly maxBatches: number;
  readonly devices: readonly string[];
  readonly listLock: { readonly hash: string; readonly count: number } | null;
  readonly first: { readonly count: number; readonly prizes: number; readonly alternates: number } | null;
}

export function recipeProblems(f: RecipeFacts): RecipeProblem[] {
  const problems: RecipeProblem[] = [];
  if ((f.flags & FLAG_DURABLE_KEY) === 0) problems.push("can-be-opened-again");
  if (f.maxBatches !== 1) problems.push("more-than-one-batch");
  if ((f.flags & FLAG_FIXED_LIST) === 0) problems.push("list-can-grow");
  if ((f.flags & ~(FLAG_FIXED_LIST | FLAG_DURABLE_KEY)) !== 0) problems.push("everyone-can-return");
  if (f.listLock === null) problems.push("list-not-announced");
  // Un contrato puede ser el aparato que cierra. Una cuenta, nunca: podría gastar el número.
  if (f.devices.length > 1 || f.devices.some((d) => decodeAddress(d).kind !== "contract")) problems.push("devices");
  if (f.first && f.first.alternates !== 0) problems.push("alternates");
  if (f.first && f.first.prizes !== ORDER_LABELS.length) problems.push("more-than-one-place");
  if (f.first && f.first.count > MAX_LINES) problems.push("too-many-lines");
  // Con más plazo se puede abrir ahora, sin sellar, y elegir después cuándo.
  if (f.endsAt - f.openedAt > OPEN_FOR) problems.push("window-too-long");
  if (f.notBefore !== 0n) problems.push("not-before");
  if (f.tailDays !== TAIL_DAYS) problems.push("short-tail");
  if (f.validUntil !== undefined && f.validUntil !== f.endsAt) problems.push("valid-until");
  return problems;
}
