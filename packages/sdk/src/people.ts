import { cleanName } from "../../../src/ui/csv";
import { esCodigo } from "../../../src/forma-de-codigo";
import { sinNadaQueSeVea, sinSustitutosSueltos, tieneSustitutoSuelto } from "../../../src/invisibles";
import { TOPE_POR_PERSONA, nombreDePersona } from "../../../src/participaciones";
import { canonicalList, listHash } from "../../../src/protocol/canonical";
import { CodeError, compareUtf8, linesInOrder, normalName } from "../../../src/protocol/codigos";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { TinkazoError } from "./errors";
import { isDecorated, readName, type PersonName } from "./person";
import type { AppPeople, Ticket } from "./types";
import { withCodes, type Entrant, type Who } from "./who";

/**
 * De las personas que da quien integra a la lista que se sella.
 *
 * La lista canónica del protocolo (docs/protocolo.md, sección 1) descarta sin avisar lo repetido y corta en la primera coma.
 * Para una lista que se ve en pantalla está bien. Para un programa no: acá todo eso se dice antes, con el lugar de cada caso,
 * y lo que sale ya es canónico.
 *
 * Quien tiene varias participaciones entra con una línea por cada una, "Ana (1/3)", "Ana (2/3)" y "Ana (3/3)", igual que en la
 * herramienta (src/participaciones.ts): la página de verificación las junta sola.
 *
 * Las personas van en el orden de docs/lista-con-codigos.md, sección 3, y no en el que llegaron. El protocolo acepta cualquier
 * orden, y ese es el problema: con la misma gente en otro orden la huella es otra, y se podría sellar la misma lista varias veces
 * sin que se note. Ordenada, la misma gente da siempre la misma huella, y otro sello de la misma lista se encuentra en la red. Por
 * lo mismo, una tilde es siempre la misma: "María" se puede escribir con la í entera o con una i y la tilde aparte, que es como la
 * guardan algunos programas de Mac. Y de un nombre repetido queda una forma de escribirlo que no depende de cuál llegó antes.
 *
 * Todo eso es para nombres, que los escriben personas. Un identificador lo escribe un programa: se sella tal cual, una mayúscula lo hace
 * otro, y si así no se puede sellar se dice. Nunca se cambia.
 */

/** The most entries one person can have. */
export const MAX_ENTRIES_PER_PERSON = TOPE_POR_PERSONA;
/** The most lines a list can have, counting every entry. */
export const MAX_LIST = 5_000;
export const MAX_NAME = 120;

/** @internal */
export interface PreparedPerson {
  readonly name: string;
  readonly entries: number;
}

/** @internal */
export interface PreparedList {
  readonly people: readonly PreparedPerson[];
  /** Lo que se sella, ya canónico. */
  readonly lines: string[];
  readonly hash: Uint8Array;
  readonly hashHex: string;
  /** De quién es cada renglón. Vacío si se sellan los nombres. */
  readonly who: Who;
  /** Solo con códigos. */
  readonly tickets?: readonly Ticket[];
  /** La misma lista en el orden que usaba este paquete hasta el 25 de diciembre de 2026, si es otro: así se retoma lo que se selló antes. */
  readonly older?: { readonly lines: string[]; readonly hashHex: string };
  /** En qué filas hay alguien que ya estaba más arriba. */
  readonly repeatedRows: readonly number[];
}

const places = (list: readonly number[]): string => (list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", "));

interface Merged {
  text: string;
  readonly id?: string;
  name?: string;
  entries: number;
  readonly at: number;
  readonly read?: PersonName;
}

/** El nombre como se sella. Con códigos no hace falta tocarlo: lo que se sella es el código. Sin nada que sirva, vacío. */
function sealedName(raw: unknown, codes: boolean): string {
  if (typeof raw !== "string") return "";
  if (!codes) return cleanName(sinSustitutosSueltos(raw)).normalize("NFC");
  try {
    return normalName(raw);
  } catch (e) {
    if (e instanceof CodeError) return "";
    throw e;
  }
}

/**
 * Si un identificador se puede sellar sin cambiarle nada: que el protocolo lo lea igual, en un solo renglón. Con códigos, el código sale del
 * texto recortado y en NFC, y así se abre en el comprobante: " u1" volvía como "u1", que puede ser otra persona.
 *
 * El protocolo corta los renglones en "\n" y nada más. Con los otros saltos, lo que lee el "(1/3)" de quien tiene varias participaciones no
 * lo encuentra, y volvía otra persona.
 *
 * Uno sin nada que se vea volvía en blanco. Y uno escrito como un código, sin códigos, es lo mismo que uno de verdad: quien abre el
 * comprobante no los puede distinguir. Con códigos entran todos.
 */
function sealsAsItIs(id: string, codes: boolean): boolean {
  if (sinNadaQueSeVea(id) || (!codes && esCodigo(id))) return false;
  if (codes) return id !== "" && sealedName(id, true) === id;
  return !/[\r\n\u2028\u2029]/.test(id) && sinSustitutosSueltos(id) === id && nombreDePersona(id) === id && canonicalList(id).length === 1 && canonicalList(id)[0] === id;
}

/** Anota un error de una fila. Sin nadie que los junte, lo lanza ahí mismo. */
type Note = (error: TinkazoError) => void;

/**
 * @internal `seal` y `review` dan el primer error. La revisión sin conexión (`offline.ts`) pasa `onErrors` y los recibe todos juntos, en el
 * mismo orden, para mostrar de una vez las filas que hay que corregir.
 */
export function preparePeople(input: AppPeople, repeated: "error" | "once" | "add" = "error", codes = false, onErrors?: (errors: readonly TinkazoError[]) => void): PreparedList {
  if (!Array.isArray(input)) {
    throw new TinkazoError("option-invalid", "people has to be an array.", 'Pass names, or objects like { name: "Ana", entries: 3 }.');
  }
  // Un valor mal escrito valía como "once": alguien quedaba con menos participaciones, sellado en público y sin aviso.
  if (repeated !== "error" && repeated !== "once" && repeated !== "add") {
    throw new TinkazoError("option-invalid", 'repeated is "error", "once" or "add".', "Leave it out if every name is there once.");
  }
  if (input.length === 0) throw new TinkazoError("list-empty", "The list is empty.", "Add at least two people.");
  if (input.length > MAX_LIST) throw tooBig(input.length);

  const byKey = new Map<string, Merged>();
  const again: number[] = [];
  const short: number[] = [];
  const long: number[] = [];
  const reserved: number[] = [];
  const cut: number[] = [];
  const badEntries: number[] = [];
  const rowErrors: TinkazoError[] = [];
  const note: Note = (error) => {
    if (!onErrors) throw error;
    rowErrors.push(error);
  };
  // Quien escribe `chances: 3` en vez de `entries: 3` sellaba en público con una sola participación, sin enterarse.
  const odd = input.flatMap((raw: unknown, i) => (raw && typeof raw === "object" && Object.keys(raw).some((k) => k !== "name" && k !== "entries" && k !== "id") ? [i + 1] : []));
  if (odd.length) {
    // Lo que sobra no se repite: podría ser el nombre de alguien.
    note(new TinkazoError("option-unknown", `A person takes only name, id and entries. Check position ${places(odd)}.`, 'entries is how many chances they have: { name: "Ana", entries: 3 }. Leave everything else out.', { positions: odd }));
  }
  const given = input.map((raw: unknown) => (raw && typeof raw === "object" ? raw : { name: raw }) as { id?: unknown; name?: unknown; entries?: unknown });
  const byId = given.some((p) => p.id !== undefined);
  /** Las que ya se anotaron y no se pueden seguir leyendo: no se dice otra cosa de ellas. */
  const unread = new Set<number>();
  if (byId) checkIds(given, codes, note, unread);
  else {
    // Un número de socio salía como un nombre corto, con el consejo de dejar a esa persona afuera.
    const notText = given.flatMap((p, i) => (p.name === undefined || p.name === null || typeof p.name === "string" ? [] : [i + 1]));
    if (notText.length) note(new TinkazoError("option-invalid", `name is text. Check position ${places(notText)}.`, "Pass a number as String(n).", { positions: notText }));
    for (const at of notText) unread.add(at);
  }
  given.forEach((person, i) => {
    const at = i + 1;
    if (unread.has(at)) return;
    const name = byId ? (person.id as string) : sealedName(person.name, codes);
    const entries = person.entries === undefined ? 1 : person.entries;
    let invalid: number[] | undefined;
    if (!byId) {
      if (codes && isCut(person.name)) invalid = cut;
      // Con códigos no se toca lo escrito, así que un nombre de puros caracteres que no se ven quedaba como una persona en blanco.
      else if (codes ? sinNadaQueSeVea(name) : name.length < 2) invalid = short;
      else if (name.length > MAX_NAME) invalid = long;
      // También con códigos: "Ana (1/3)" y "Ana (2/3)" son dos participaciones de Ana, y con un código cada una eran dos personas.
      else if (nombreDePersona(name) !== name) invalid = reserved;
    }
    invalid?.push(at);
    if (typeof entries !== "number" || !Number.isInteger(entries) || entries < 1 || entries > MAX_ENTRIES_PER_PERSON) {
      badEntries.push(at);
      return;
    }
    // Un nombre que no sirve no se compara con los demás: dos vacíos no son la misma persona.
    if (invalid) return;
    const read = byId ? undefined : readName(name);
    const shown = byId && typeof person.name === "string" && !sinNadaQueSeVea(person.name) ? person.name : undefined;
    const key = read ? read.key : name;
    const before = byKey.get(key);
    if (!before) byKey.set(key, { text: name, ...(byId ? { id: name } : {}), ...(shown === undefined ? {} : { name: shown }), entries, at, ...(read ? { read } : {}) });
    else {
      again.push(at);
      if (name < before.text) before.text = name;
      // De un id repetido queda un nombre si alguna fila lo trae, y tampoco depende de cuál llegó antes.
      if (shown !== undefined && (before.name === undefined || shown < before.name)) before.name = shown;
      before.entries = repeated === "add" ? before.entries + entries : Math.min(before.entries, entries);
    }
  });

  if (cut.length) note(broken("name", cut));
  if (short.length) {
    note(new TinkazoError("name-too-short", `${codes ? "Names cannot be empty, blank or have a line break." : "Names need at least 2 characters."} Check position ${places(short)}.`, "Write the full name, or leave that row out.", { positions: short }));
  }
  if (long.length) {
    note(new TinkazoError("name-too-long", `Names can have up to ${MAX_NAME} characters. Check position ${places(long)}.`, "Check that the right column was used.", { positions: long }));
  }
  if (reserved.length) {
    note(
      new TinkazoError(
        "name-reserved",
        `A name cannot end in something like (1/3), which is how several entries are written. Check position ${places(reserved)}.`,
        'To give someone more entries, pass { name: "Ana", entries: 3 }.',
        { positions: reserved },
      ),
    );
  }
  if (badEntries.length) {
    note(
      new TinkazoError(
        "entries-invalid",
        `entries has to be a whole number from 1 to ${MAX_ENTRIES_PER_PERSON}. Check position ${places(badEntries)}.`,
        `Leave out people with 0, and cap the rest at ${MAX_ENTRIES_PER_PERSON}: Math.min(n, ${MAX_ENTRIES_PER_PERSON}). It is not done for you because it changes their chances.`,
        { positions: badEntries, max: MAX_ENTRIES_PER_PERSON },
      ),
    );
  }
  if (again.length && repeated === "error") {
    note(
      new TinkazoError(
        "name-repeated",
        byId ? `Some ids are on the list more than once. Check position ${places(again)}.` : `Some names are on the list more than once (capital letters, accents, spaces and signs do not count). Check position ${places(again)}.`,
        `If it is the same person signed up twice, pass repeated: "once". To add up their entries, repeated: "add". If they are two people, ${byId ? "each one needs an id of their own" : "write the names so they differ, or give each one an id"}.`,
        { positions: again },
      ),
    );
  }
  if (rowErrors[0]) {
    onErrors?.(rowErrors);
    throw rowErrors[0];
  }
  const unclear = decorated(byKey);
  if (unclear.length) {
    throw new TinkazoError(
      "name-repeated",
      `Some names are another one on the list plus small letters, signs or letters of another alphabet, so it is not clear if they are the same person. Check position ${places(unclear)}.`,
      "If it is the same person, leave one of the two. If they are two people, write the names so they differ, with ordinary letters or numbers.",
      { positions: unclear },
    );
  }
  const entrants: Entrant[] = [...byKey.values()];
  const people: PreparedPerson[] = entrants.map(({ text, entries }) => ({ name: text, entries })).sort((a, b) => compareUtf8(a.name, b.name));
  const over = entrants.flatMap((p) => (p.entries > MAX_ENTRIES_PER_PERSON ? [p.at] : []));
  if (over.length) {
    throw new TinkazoError(
      "entries-invalid",
      `Adding up the repeated ${byId ? "ids" : "names"}, someone goes over ${MAX_ENTRIES_PER_PERSON} entries. Check position ${places(over)}.`,
      `The most is ${MAX_ENTRIES_PER_PERSON} per person. Add them up yourself and pass each person once, with entries: Math.min(n, ${MAX_ENTRIES_PER_PERSON}). It is not done for you because it changes their chances.`,
      { positions: over, max: MAX_ENTRIES_PER_PERSON },
    );
  }
  if (people.length < 2) throw new TinkazoError("list-too-small", "There is only one person on the list.", "A draw needs at least two people.");

  const total = people.reduce((sum, p) => sum + p.entries, 0);
  if (total > MAX_LIST) throw tooBig(total);
  if (codes) return { people, ...withCodes(entrants, byId), repeatedRows: again };
  const lines = linesOf(people);
  // Lo que se sella tiene que ser lo que lee el protocolo, letra por letra. Si no, el comprobante no cerraría nunca.
  const canonical = canonicalList(lines.join("\n"));
  if (canonical.length !== lines.length || canonical.some((n, i) => n !== lines[i])) {
    throw new TinkazoError("name-reserved", "Two people end up with the same line once the entries are written.", "Write the names so they differ.");
  }
  const hash = listHash(lines);
  const who: Who = new Map(entrants.flatMap((p) => (p.id === undefined ? [] : [[p.text, { id: p.id, name: p.name ?? p.id }] as const])));
  const older = byId ? undefined : inOldOrder(people);
  return { people, lines, hash, hashHex: bytesToHex(hash), who, ...(older ? { older } : {}), repeatedRows: again };
}

const linesOf = (people: readonly PreparedPerson[]): string[] => linesInOrder(people.map((p) => ({ person: p.name, chances: p.entries })));

/** El orden de texto de JavaScript, que con un emoji no es el de los bytes. */
function inOldOrder(people: readonly PreparedPerson[]): PreparedList["older"] {
  const before = [...people].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (before.every((p, i) => p === people[i])) return undefined;
  const lines = before.flatMap((p) => linesOf([p]));
  return { lines, hashHex: bytesToHex(listHash(lines)) };
}

/** Los identificadores: los tienen todos o ninguno, y cada uno se tiene que poder sellar tal cual. En `unread` quedan las filas que no. */
function checkIds(people: readonly { readonly id?: unknown; readonly name?: unknown }[], codes: boolean, note: Note, unread: Set<number>): void {
  const at = (wrong: (p: { readonly id?: unknown; readonly name?: unknown }) => boolean): number[] => people.flatMap((p, i) => (!unread.has(i + 1) && wrong(p) ? [i + 1] : []));
  const tell = (error: TinkazoError, rows: readonly number[]): void => {
    note(error);
    for (const row of rows) unread.add(row);
  };
  // En una base, quien no tiene id vuelve como null.
  const without = at((p) => p.id === undefined || p.id === null);
  if (without.length === people.length) {
    tell(new TinkazoError("option-invalid", "Everyone came with an empty id, null.", "If they have one, check the query that brings it. If not, leave id out: people.map(({ id, ...rest }) => rest)."), without);
  } else if (without.length) {
    tell(new TinkazoError("option-invalid", `Some people have an id and some do not. Check position ${places(without)}.`, "Give each one an id of their own, or an id to nobody. Do not turn null into text: it would be sealed as their id.", { positions: without }), without);
  }
  const notText = at((p) => typeof p.id !== "string" || (p.name !== undefined && p.name !== null && typeof p.name !== "string"));
  if (notText.length) {
    tell(new TinkazoError("option-invalid", `id and name are text. Check position ${places(notText)}.`, "Pass a number as String(id).", { positions: notText }), notText);
  }
  const long = at((p) => (p.id as string).length > MAX_NAME);
  if (long.length) tell(new TinkazoError("name-too-long", `An id can have up to ${MAX_NAME} characters. Check position ${places(long)}.`, "Use a shorter one, such as the number of the account.", { positions: long }), long);
  const cut = at((p) => isCut(p.id));
  if (cut.length) tell(broken("id", cut), cut);
  const cannot = at((p) => !sealsAsItIs(p.id as string, codes));
  if (!cannot.length) return;
  const why = codes
    ? new TinkazoError(
        "name-reserved",
        `An id cannot be empty or blank, have a line break or a space at one end, or have an accent written as a separate character. Check position ${places(cannot)}.`,
        'Use another id for them, or clean it in your data with id.normalize("NFC").trim(). They are never changed for you.',
        { positions: cannot },
      )
    : new TinkazoError(
        "name-reserved",
        `Some ids cannot be sealed exactly as they are: they have a comma, a line break, a space at one end, fewer than 2 characters, nothing to see, an ending like (1/3), or the form of a code. Check position ${places(cannot)}.`,
        "With codes: true an id can have a comma, a single character, that ending or that form. If that is not it, use another id for them. They are never changed for you.",
        { positions: cannot },
      );
  tell(why, cannot);
}

/** Si tiene medio emoji: pasa cuando una base corta el texto en un largo fijo. No tiene bytes propios, así que no se puede sellar ni con un código. */
const isCut = (text: unknown): boolean => typeof text === "string" && tieneSustitutoSuelto(text);

const broken = (what: "name" | "id", positions: number[]): TinkazoError =>
  new TinkazoError("name-reserved", `${what === "id" ? "An id" : "A name"} has a broken character, half an emoji. Check position ${places(positions)}.`, "It was probably cut at a fixed length. Remove that character, or write it whole.", { positions });

/** En qué lugares hay alguien que es otra persona de la lista con un adorno. No se juntan solos: puede ser una "Ana" y otra "Ana" con apodo. */
function decorated(byKey: ReadonlyMap<string, { readonly at: number; readonly read?: PersonName }>): number[] {
  const found: number[] = [];
  for (const { at, read } of byKey.values()) {
    // Los identificadores no se leen como nombres.
    if (!read) continue;
    if (read.whole && read.readings.length === 1) continue;
    const others = read.whole ? read.readings.filter((r) => byKey.has(r)) : [...byKey.keys()].filter((k) => isDecorated(read, k));
    for (const k of others) if (k !== read.key) found.push(Math.max(at, byKey.get(k)?.at ?? 0));
  }
  return [...new Set(found)].sort((a, b) => a - b);
}

const tooBig = (n: number): TinkazoError =>
  new TinkazoError("list-too-big", `The list has ${n} lines and the most is ${MAX_LIST}, counting every entry.`, "Split it, or lower the entries.", { max: MAX_LIST });
