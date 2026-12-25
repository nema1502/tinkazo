import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes } from "@noble/hashes/utils.js";
import { listHash } from "./canonical";
import type { Proof } from "./proof";
import { bytesToHex, hexToBytes } from "./quicknet";
import { MAX_PER_PERSON, groupOf } from "./v3/participaciones";

/**
 * La lista con códigos (docs/lista-con-codigos.md): cada persona entra al sorteo con un código en vez de su nombre, y el
 * comprobante abre solo a quienes salieron. Para el contrato no cambia nada, porque la lista siempre fueron renglones de texto.
 *
 * Acá está también el orden de la lista, que es uno solo en todo el proyecto, con códigos y con nombres (`compareUtf8`,
 * `linesInOrder`, `orderLines`).
 *
 * Ninguna página importa este archivo al abrir: `proof.ts` usa solo sus tipos.
 */

export const CODE_TAG = "tinkazo-codigo/1";
export const CODE_LETTERS = 32;
export const SALT_BYTES = 16;
/** Base32 de Crockford: sin I, L, O ni U, que se confunden al leer. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export type CodeErrorReason =
  | "empty-name"
  | "line-break"
  | "broken-text"
  | "bad-salt"
  | "bad-chances"
  | "salt-given"
  | "same-name"
  | "same-salt"
  | "too-few"
  | "not-in-list";

/** Por qué no se pudo. `at` dice en qué lugares de lo que se pasó, contados desde 0. Nunca trae un nombre. */
export class CodeError extends RangeError {
  constructor(
    readonly reason: CodeErrorReason,
    readonly at: readonly number[] = [],
  ) {
    super(at.length ? `${reason}: ${at.join(", ")}` : reason);
    this.name = "CodeError";
  }
}

/* ------------------------------------------------------------- el código */

/** El nombre como entra a la cuenta: en NFC y recortado. Lanza si no vale. */
export function normalName(raw: string): string {
  if (raw.includes("\n") || raw.includes("\r")) throw new CodeError("line-break");
  // Medio emoji no tiene bytes UTF-8 propios: dos nombres distintos darían el mismo código.
  for (const ch of raw) if (ch >= "\ud800" && ch <= "\udfff" && ch.length === 1) throw new CodeError("broken-text");
  const name = raw.normalize("NFC").trim();
  if (name === "") throw new CodeError("empty-name");
  return name;
}

const isSalt = (salt: unknown): salt is string => typeof salt === "string" && /^[0-9a-f]{32}$/.test(salt);

/** El código de un nombre con su sal (32 hexadecimales en minúsculas). Lanza si el nombre o la sal no valen. */
export function codeOf(name: string, salt: string): string {
  const clean = normalName(name);
  if (!isSalt(salt)) throw new CodeError("bad-salt");
  const digest = sha256(concatBytes(new TextEncoder().encode(`${CODE_TAG}\n${clean}\n`), hexToBytes(salt)));
  let code = "";
  let bits = 0;
  let held = 0;
  // Veinte bytes son 160 bits: 32 letras de cinco, sin que sobre ninguno.
  for (const byte of digest.subarray(0, 20)) {
    held = (held << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      code += ALPHABET[(held >> bits) & 31];
    }
    held &= (1 << bits) - 1;
  }
  return code;
}

/** Si ese nombre con esa sal da ese código. Se compara entero. Nunca lanza. */
export function givesCode(name: string, salt: string, code: string): boolean {
  try {
    return codeOf(name, salt) === code;
  } catch {
    return false;
  }
}

/** Una sal nueva, del azar del sistema. */
export function newSalt(): string {
  for (;;) {
    const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(SALT_BYTES)));
    // Una planilla leería como número una sal de puros dígitos, o con una sola e en el medio, y al guardar el archivo la perdería.
    // Pasa una vez cada un millón. Se pide otra.
    if (!/^\d+(e\d+)?$/.test(salt)) return salt;
  }
}

const isCode = (t: string): boolean => /^[0-9A-HJKMNP-TV-Z]{32}$/.test(t);

/** Lo que se muestra en pantalla. Para comparar va siempre el código entero. */
export const shortCode = (code: string): string => code.slice(0, 8);

/* -------------------------------------------------------------- el orden */

/**
 * Compara dos textos por sus bytes UTF-8. No es lo mismo que `<` en JavaScript, que compara mitades de UTF-16 y pone un emoji
 * antes que una letra como la "Ａ" ancha.
 */
export function compareUtf8(a: string, b: string): number {
  if (a === b) return 0;
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  const shared = Math.min(x.length, y.length);
  for (let i = 0; i < shared; i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number);
  return x.length - y.length;
}

interface Entry {
  readonly line: string;
  /** El código o el nombre, sin el "(k/m)". */
  readonly person: string;
  /** 0 si el renglón no lleva sufijo. */
  readonly k: number;
  readonly m: number;
}

/** El orden de siempre: la persona por los bytes UTF-8 de su código o su nombre, después k (primero quien va sin número) y después m. */
const inOrder = (a: Entry, b: Entry): number => compareUtf8(a.person, b.person) || a.k - b.k || a.m - b.m;

/** Los renglones de una persona (un código o un nombre), uno por chance: sin sufijo si es una sola. */
const entriesOf = (person: string, chances: number): Entry[] =>
  chances === 1 ? [{ line: person, person, k: 0, m: 0 }] : Array.from({ length: chances }, (_, i) => ({ line: `${person} (${i + 1}/${chances})`, person, k: i + 1, m: chances }));

/** La lista de esas personas, en el orden de siempre. Con dos nombres iguales no depende de cuál llegó antes. */
export const linesInOrder = (people: readonly { readonly person: string; readonly chances: number }[]): string[] =>
  people
    .flatMap((p) => entriesOf(p.person, p.chances))
    .sort(inOrder)
    .map((e) => e.line);

/** Un renglón leído con la regla de las participaciones (docs/protocolo-v3.md, 8.5). */
function entryOf(line: string): Entry {
  const person = groupOf(line);
  if (person === null) return { line, person: line, k: 0, m: 0 };
  const [k, m] = line.slice(person.length + 2, -1).split("/").map(Number) as [number, number];
  return { line, person, k, m };
}

/** Los mismos renglones en el orden de siempre, cuando ya vienen escritos. */
export const orderLines = (lines: readonly string[]): string[] =>
  lines
    .map(entryOf)
    .sort(inOrder)
    .map((e) => e.line);

/* -------------------------------------------------------------- la lista */

export interface PersonToCode {
  readonly name: string;
  /** Cuántas veces entra, de 1 a 10. Una si no se dice. */
  readonly chances?: number;
  /** Solo con `correcting`: la que ya tenía en este mismo sorteo. */
  readonly salt?: string;
}

export interface CodedPerson {
  readonly name: string;
  readonly code: string;
  readonly salt: string;
  readonly chances: number;
}

export interface CodedList {
  /** En el orden de la lista. Lleva los nombres y las sales: es de quien organiza y no se publica. */
  readonly people: readonly CodedPerson[];
  /** Lo que se sella y se puede publicar. */
  readonly lines: string[];
  readonly hash: Uint8Array;
  readonly hashHex: string;
}

const repeatedAt = (keys: readonly string[]): number[] => {
  const seen = new Set<string>();
  return keys.flatMap((k, i) => (seen.size === seen.add(k).size ? [i] : []));
};

/**
 * Con qué se comparan dos nombres para saber si son la misma persona (docs/lista-con-codigos.md, sección 2): sus letras y sus números,
 * sin tildes, mayúsculas, espacios ni signos. Entre dos números queda un espacio: "Mesa 1-12" y "Mesa 11-2" son dos. Al código entra el
 * nombre como se escribió, no esto.
 *
 * Primero a minúsculas y después a mayúsculas: así "ß", su mayúscula "ẞ" y "SS" terminan iguales. Al revés, la mayúscula queda aparte.
 *
 * Un emoji como el corazón rojo lleva detrás un selector que no se ve, y Unicode lo cuenta como una marca. Se saca primero: si quedara,
 * todos los nombres de esos emojis serían el mismo, y "Ana" con un corazón no sería "Ana".
 */
export function sameNameKey(name: string): string {
  const seen = name.replace(/[\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu, "").normalize("NFC").trim();
  const letters = seen.normalize("NFKD").replace(/[\u0300-\u036f]|\p{Me}/gu, "").toLowerCase().toUpperCase();
  if (!/[\p{L}\p{Nd}]/u.test(letters)) return seen;
  const runs = letters.match(/[\p{L}\p{M}\p{Nd}]+/gu) ?? [];
  return runs.reduce((key, run) => (/\p{Nd}$/u.test(key) && /^\p{Nd}/u.test(run) ? `${key} ${run}` : key + run));
}

export interface CodedListOptions {
  readonly sameName?: "error" | "two-people";
  /** Se corrige una lista de este mismo sorteo, antes de sellarla: quien trae su sal conserva su código. */
  readonly correcting?: boolean;
}

/**
 * La lista con códigos de esas personas, con una sal nueva para cada una.
 *
 * Con códigos nadie ve un nombre repetido, así que se avisa acá: alguien anotado dos veces tendría el doble de chances sin que se note.
 * Si de verdad son dos personas que se llaman igual, `sameName: "two-people"`.
 *
 * Quien trae una sal no pasa sin `correcting`. En otro sorteo daría el mismo código, y la sal de quien ya salió es pública: se sabría
 * que está en la lista nueva aunque no salga.
 */
export function codedList(input: readonly PersonToCode[], { sameName = "error", correcting = false }: CodedListOptions = {}): CodedList {
  if (input.length < 2) throw new CodeError("too-few");
  const people = input.map((p, i): CodedPerson => {
    const chances = p.chances ?? 1;
    if (!Number.isInteger(chances) || chances < 1 || chances > MAX_PER_PERSON) throw new CodeError("bad-chances", [i]);
    if (p.salt !== undefined && !correcting) throw new CodeError("salt-given", [i]);
    const salt = p.salt ?? newSalt();
    try {
      return { name: normalName(p.name), code: codeOf(p.name, salt), salt, chances };
    } catch (e) {
      throw e instanceof CodeError ? new CodeError(e.reason, [i]) : e;
    }
  });
  const names = repeatedAt(people.map((p) => sameNameKey(p.name)));
  if (names.length && sameName === "error") throw new CodeError("same-name", names);
  // Al abrir a quien salió se publica su sal: con la misma, el nombre de la otra persona se adivina.
  const salts = repeatedAt(people.map((p) => p.salt));
  if (salts.length) throw new CodeError("same-salt", salts);
  people.sort((a, b) => compareUtf8(a.code, b.code));
  const lines = linesInOrder(people.map((p) => ({ person: p.code, chances: p.chances })));
  const hash = listHash(lines);
  return { people, lines, hash, hashHex: bytesToHex(hash) };
}

/* -------------------------------------------------------------- buscarse */

const placesOf = (lines: readonly string[], code: string): number[] => lines.flatMap((line, i) => (entryOf(line).person === code ? [i] : []));

/**
 * En qué lugares está un código, desde 0. Se puede escribir en minúsculas y con espacios o guiones, y la O y la I se leen como 0 y 1:
 * esas letras no se usan. Hace falta entero: con las primeras ocho letras no se afirma nada.
 */
export function findCode(lines: readonly string[], typed: string): number[] {
  const code = typed.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return isCode(code) ? placesOf(lines, code) : [];
}

/** En qué lugares está una persona, por su nombre y su sal. Lanza si el nombre o la sal no valen. */
export const findPerson = (lines: readonly string[], name: string, salt: string): number[] => placesOf(lines, codeOf(name, salt));

/* ---------------------------------------------------- abrir a quienes salieron */

/** Un renglón que se abre en el comprobante: de quién es, con la sal para que cualquiera rehaga el código. */
export interface OpenedLine {
  line: string;
  name: string;
  salt: string;
}

/** Lo que se publica de los renglones que salieron. Se pasan solo esos: la sal de los demás no sale de quien organiza. */
export function openLines(people: readonly CodedPerson[], drawnLines: readonly string[]): OpenedLine[] {
  const byCode = new Map(people.map((p) => [p.code, p]));
  return drawnLines.map((line, i) => {
    const p = byCode.get(entryOf(line).person);
    if (!p) throw new CodeError("not-in-list", [i]);
    return { line, name: p.name, salt: p.salt };
  });
}

/**
 * - `open`: el nombre da el código de ese renglón. `name` es de verdad el de esa persona.
 * - `closed`: es un código y nadie lo abrió.
 * - `wrong`: lo abrieron con algo que no da ese código. `name` va en null: no se sabe de quién es.
 * - `name`: el renglón no es un código, es el nombre a la vista de siempre.
 */
export type LineState = "open" | "closed" | "wrong" | "name";

export interface ReceiptLine {
  /** El lugar en la lista, desde 0. */
  readonly position: number;
  readonly line: string;
  readonly state: LineState;
  readonly name: string | null;
}

/** En rojo: lo que se abre no es de esta lista, o no da su código. */
export interface OpeningProblem {
  readonly kind: "malformed" | "too-many" | "not-in-list" | "name-does-not-match" | "bad-salt" | "empty-name" | "line-break" | "broken-text";
  /** El lugar en `opened`, desde 0, o null si el problema es del campo entero. */
  readonly at: number | null;
  readonly line: string | null;
}

/** En amarillo: el sorteo no cambia, y conviene decirlo. */
export interface OpeningNotice {
  /**
   * - `did-not-come-out`: abre a alguien que no salió.
   * - `still-closed`: un renglón que salió y no se abrió.
   * - `same-name`: dos códigos abiertos con el mismo nombre. Son dos personas que se llaman igual, o una que está dos veces.
   * - `out-of-order`, `odd-chances`, `name-in-sight`: la lista con códigos no está escrita como dice la norma.
   *
   * Qué renglón lleva cada uno y cuántos son está en la sección 5 de la norma.
   */
  readonly kind: "did-not-come-out" | "still-closed" | "same-name" | "out-of-order" | "odd-chances" | "name-in-sight";
  readonly line: string | null;
}

export interface OpenedReceipt {
  /** Si algún renglón es un código. Con una lista de nombres no hay nada que abrir. */
  readonly coded: boolean;
  /** Uno por renglón de la lista, en su orden. */
  readonly lines: readonly ReceiptLine[];
  readonly problems: readonly OpeningProblem[];
  readonly notices: readonly OpeningNotice[];
}

/** El renglón y, si algo no cierra, por qué. */
function checkOpening(o: OpenedLine): OpeningProblem["kind"] | null {
  try {
    return codeOf(o.name, o.salt) === entryOf(o.line).person ? null : "name-does-not-match";
  } catch (e) {
    if (e instanceof CodeError) return e.reason as OpeningProblem["kind"];
    throw e;
  }
}

/** Si las chances de una persona están todas, de 1 a m, y una sola va sin número. */
function chancesClose(entries: readonly Entry[]): boolean {
  const { m } = entries[0] as Entry;
  if (m === 0) return entries.length === 1;
  return m > 1 && entries.length === m && entries.every((e) => e.m === m) && new Set(entries.map((e) => e.k)).size === m;
}

/**
 * Los nombres de un comprobante con códigos, comprobados. No usa la red y no dice nada del sorteo: eso lo revisa
 * `revisarComprobante`, igual que con una lista de nombres. Con `drawn` (los lugares que salieron, desde 0) avisa además si falta abrir
 * a alguien o si se abrió a quien no salió. Sin eso, esos dos avisos no se miran. Lo que llega puede ser cualquier cosa: viene de un enlace. Nunca lanza.
 */
export function openedInReceipt(proof: Pick<Proof, "names" | "opened">, drawn?: readonly number[]): OpenedReceipt {
  const entries = (Array.isArray(proof.names) ? (proof.names as readonly unknown[]) : []).map((line) => entryOf(typeof line === "string" ? line : ""));
  const people = new Map<string, Entry[]>();
  for (const e of entries) {
    if (!isCode(e.person)) continue;
    const own = people.get(e.person);
    if (own) own.push(e);
    else people.set(e.person, [e]);
  }
  const coded = people.size > 0;
  const problems: OpeningProblem[] = [];
  const good = new Map<string, string>();
  const bad = new Set<string>();
  const openings: { readonly line: string; readonly person: string }[] = [];

  const opened = proof.opened as unknown;
  const here = new Set(entries.map((e) => e.line));
  if (opened !== undefined && !Array.isArray(opened)) problems.push({ kind: "malformed", at: null, line: null });
  // Cada apertura cuesta una cuenta, y nadie abre más renglones que los que hay.
  else if (opened && opened.length > entries.length) problems.push({ kind: "too-many", at: null, line: null });
  else {
    (opened ?? []).forEach((raw: unknown, at) => {
      const { line, name, salt } = (raw ?? {}) as Partial<Record<keyof OpenedLine, unknown>>;
      if (typeof line !== "string" || typeof name !== "string" || typeof salt !== "string") {
        problems.push({ kind: "malformed", at, line: null });
        return;
      }
      const { person } = entryOf(line);
      const kind = here.has(line) && people.has(person) ? checkOpening({ line, name, salt }) : "not-in-list";
      if (kind) problems.push({ kind, at, line });
      if (kind === "not-in-list") return;
      openings.push({ line, person });
      if (kind) bad.add(person);
      else good.set(person, normalName(name));
    });
  }

  const lines = entries.map((e, position): ReceiptLine => {
    const at = { position, line: e.line };
    if (!isCode(e.person)) return { ...at, state: "name", name: e.line };
    if (bad.has(e.person)) return { ...at, state: "wrong", name: null };
    const name = good.get(e.person);
    return name === undefined ? { ...at, state: "closed", name: null } : { ...at, state: "open", name };
  });

  const notices: OpeningNotice[] = [];
  if (coded) {
    if (drawn) {
      const out = new Set(drawn.map((i) => entries[i]?.person));
      for (const o of openings) if (!out.has(o.person)) notices.push({ kind: "did-not-come-out", line: o.line });
      for (const l of drawn.map((i) => lines[i])) if (l?.state === "closed") notices.push({ kind: "still-closed", line: l.line });
    }
    const open = [...good].filter(([code]) => !bad.has(code));
    for (const i of repeatedAt(open.map(([, name]) => sameNameKey(name)))) notices.push({ kind: "same-name", line: (open[i] as [string, string])[0] });
    const written = entries.map((e) => e.line);
    if (orderLines(written).some((line, i) => line !== written[i])) notices.push({ kind: "out-of-order", line: null });
    for (const [code, own] of people) if (!chancesClose(own)) notices.push({ kind: "odd-chances", line: code });
    for (const l of lines) if (l.state === "name") notices.push({ kind: "name-in-sight", line: l.line });
  }
  return { coded, lines, problems, notices };
}

/* --------------------------------------------- el archivo de quien organiza */

const COLUMNS = { es: ["nombre", "código", "sal", "chances"], en: ["name", "code", "salt", "chances"] } as const;

/**
 * Lo que una planilla cambia al abrir el archivo: ejecuta lo que empieza como una fórmula, y toma por número, fecha o verdadero y falso
 * lo que se le parece ("00123" pasa a 123 y "Julio 2" a jul-02). Lleva un apóstrofo adelante. También lo que ya empieza con uno, para
 * poder sacarlo al leer.
 */
const needsQuote = (name: string): boolean => /^['=+\-@#]|\p{N}/u.test(name) || /^(true|false|verdadero|falso)$/i.test(name);

/**
 * El archivo que guarda quien organiza, con el nombre, el código, la sal y las chances de cada persona. Es el único lugar donde están
 * juntos, y no se publica: con él se abre a quienes salieron y se le dice a cada persona su código.
 *
 * Empieza con la marca que hace falta para que una planilla lea bien las tildes, y separa como la planilla de ese idioma: con punto y
 * coma en español y con comas en inglés. Con el otro separador, cada fila entera cae en la primera columna.
 */
export function organizerFile(people: readonly CodedPerson[], language: "es" | "en"): string {
  const cell = (v: string): string => `"${v.replace(/"/g, '""')}"`;
  const rows = people.map((p) => [needsQuote(p.name) ? `'${p.name}` : p.name, p.code, p.salt, String(p.chances)]);
  return `\ufeff${[COLUMNS[language], ...rows].map((r) => r.map(cell).join(language === "es" ? ";" : ",")).join("\r\n")}\r\n`;
}

/** Una planilla puede guardar el archivo en la codificación vieja de Windows, que no es UTF-8. */
function textOf(file: string | Uint8Array): string {
  if (typeof file === "string") return file;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    return new TextDecoder("windows-1252").decode(file);
  }
}

/** Las filas de un texto con ese separador. Una fila termina con un salto, con un retorno de carro o con los dos juntos. */
function rowsOf(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch !== '"') cell += ch;
      // Dos comillas seguidas son una comilla del nombre.
      else if (text.charAt(i + 1) === '"') cell += text.charAt(++i);
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === separator || ch === "\n" || ch === "\r") {
      row.push(cell);
      cell = "";
      if (ch !== separator) {
        rows.push(row);
        row = [];
        if (ch === "\r" && text.charAt(i + 1) === "\n") i++;
      }
    } else cell += ch;
  }
  rows.push([...row, cell]);
  return rows;
}

/**
 * Una fila entera metida en la primera celda. Así queda si la planilla usa otro separador que el del archivo: las comillas del nombre se
 * van y las demás quedan. Se parte desde el final, porque el nombre puede llevar comas.
 */
const WHOLE_ROW = /^([^]*)[,;]"([0-9A-Z]{32})"[,;]"([0-9a-f]{32})"[,;]"(\d{1,2})"$/;

interface OrganizerRows {
  people: CodedPerson[];
  bad: number[];
}

function readRows(rows: readonly string[][]): OrganizerRows {
  const people: CodedPerson[] = [];
  const bad: number[] = [];
  rows.forEach((cells, i) => {
    // Una fila vacía, también si se leyó con el otro separador.
    if (!cells.some((c) => /[^,;]/.test(c))) return;
    const [written = "", code = "", salt = "", many = ""] = WHOLE_ROW.exec(cells[0] as string)?.slice(1) ?? cells;
    if (i === 0 && !isCode(code) && !isSalt(salt)) return;
    // Sin el apóstrofo que puso `organizerFile`, o tal cual si la planilla ya lo sacó.
    const name = written.startsWith("'") && givesCode(written.slice(1), salt, code) ? written.slice(1) : written;
    const chances = Number(many);
    if (givesCode(name, salt, code) && Number.isInteger(chances) && chances >= 1 && chances <= MAX_PER_PERSON) people.push({ name, code, salt, chances });
    else bad.push(i + 1);
  });
  return { people, bad };
}

/**
 * Lo contrario de `organizerFile`, también después de guardarlo con una planilla. Conviene pasar los bytes del archivo: si la planilla no
 * lo guardó en UTF-8, con el texto ya leído las tildes se perdieron. `bad` son las filas (contadas como las muestra la planilla) donde el
 * nombre y la sal ya no dan el código: esas no vuelven. La primera fila son los títulos, y si no los tiene es una persona más.
 *
 * Se lee con los dos separadores y queda el que da más personas, o más filas para avisar si no da ninguna. El primer signo no alcanza
 * para saber cuál es: una planilla que separa con punto y coma guarda "Quispe, Ana" sin comillas.
 */
export function readOrganizerFile(file: string | Uint8Array): OrganizerRows {
  const text = textOf(file).replace(/^\ufeff/, "");
  const [commas, semicolons] = [readRows(rowsOf(text, ",")), readRows(rowsOf(text, ";"))];
  return (semicolons.people.length - commas.people.length || semicolons.bad.length - commas.bad.length) > 0 ? semicolons : commas;
}
