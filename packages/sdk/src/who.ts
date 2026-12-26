import { nombreDePersona } from "../../../src/participaciones";
import { listHash } from "../../../src/protocol/canonical";
import { CodeError, codeOf, codedList, givesCode, linesInOrder, newSalt, openLines, openedInReceipt, sameNameKey, type CodedPerson, type OpenedLine, type ReceiptLine } from "../../../src/protocol/codigos";
import type { Proof } from "../../../src/protocol/proof";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { TinkazoError } from "./errors";
import type { Ticket, Winner } from "./types";

/**
 * Quién es cada renglón de una lista.
 *
 * Lo que se sella puede no ser un nombre: un identificador de la app de quien integra, o un código (docs/lista-con-codigos.md). Acá se
 * guarda de quién es, para devolver a quienes salen como los escribió quien integra, y para abrir en el comprobante solo a ellos.
 */

export interface Someone {
  readonly id?: string;
  /** Lo que se muestra. */
  readonly name: string;
  /** El código, si se selló con uno. */
  readonly code?: string;
  /** Lo que hace falta para abrirlo. Falta si nadie dio su sal. */
  readonly opens?: CodedPerson;
}

/** Por lo que está sellado, sin el "(k/m)". Quien no está es su propio nombre. */
export type Who = ReadonlyMap<string, Someone>;

/** Una persona ya revisada, con el texto que la nombra en la lista. */
export interface Entrant {
  /** El identificador si lo tiene, o el nombre. */
  readonly text: string;
  readonly id?: string;
  readonly name?: string;
  readonly entries: number;
  /** En qué lugar de lo que se pasó está, desde 1. */
  readonly at: number;
}

export interface CodedLines {
  readonly lines: string[];
  readonly hash: Uint8Array;
  readonly hashHex: string;
  readonly who: Who;
  readonly tickets: readonly Ticket[];
}

const identity = (p: { readonly id?: string | undefined; readonly name?: string | undefined }): { id?: string; name: string } => ({ ...(p.id === undefined ? {} : { id: p.id }), name: p.name ?? p.id ?? "" });

const whoHolds = (tickets: readonly Ticket[], coded: (t: Ticket) => CodedPerson): Who =>
  new Map(tickets.map((t) => [t.code, { ...identity(t), code: t.code, opens: coded(t) }]));

/** Con identificadores, dos iguales ya se miraron letra por letra. Con nombres, el protocolo compara otra vez a su manera. */
export function withCodes(people: readonly Entrant[], byId: boolean): CodedLines {
  const salts = people.map(() => newSalt());
  try {
    // La sal se pone acá, y no adentro, para saber después de quién es cada código: la lista vuelve en otro orden.
    const list = codedList(people.map((p, i) => ({ name: p.text, chances: p.entries, salt: salts[i] as string })), { correcting: true, sameName: byId ? "two-people" : "error" });
    const bySalt = new Map(list.people.map((p) => [p.salt, p]));
    const coded = (salt: string): CodedPerson => bySalt.get(salt) as CodedPerson;
    const tickets = people.map((p, i): Ticket => {
      const { code, salt } = coded(salts[i] as string);
      return Object.freeze({ ...identity(byId ? p : { name: p.text }), entries: p.entries, code, salt });
    });
    return { lines: list.lines, hash: list.hash, hashHex: list.hashHex, tickets, who: whoHolds(tickets, (t) => coded(t.salt)) };
  } catch (e) {
    if (!(e instanceof CodeError)) throw e;
    // Todos los que chocan, también el primero: quien lo lee tiene que ver cuáles son.
    const keys = people.map((p) => sameNameKey(p.text));
    const again = new Set(e.at.map((i) => keys[i]));
    const positions = people.flatMap((p, i) => (again.has(keys[i]) ? [p.at] : [])).sort((a, b) => a - b);
    throw new TinkazoError(
      "name-repeated",
      `With codes, some names count as the same one: signs do not make a difference, not even in an email. Check position ${positions.slice(0, 8).join(", ")}${positions.length > 8 ? ` and ${positions.length - 8} more` : ""}.`,
      "If it is the same person, leave one of the two: repeated does not put these together. If they are two people, give everyone an id: { id, name }.",
      { positions },
    );
  }
}

/** Si es lo que se guardó de una lista con códigos, y no una lista de personas: una persona no lleva código ni sal. */
export const areTickets = (list: unknown): list is readonly Ticket[] =>
  Array.isArray(list) && list.length > 0 && (list as unknown[]).every((t) => !!t && typeof t === "object" && "code" in t && "salt" in t);

/** La lista sellada, de los papeles que se guardaron al sellarla. */
export function fromTickets(given: unknown): CodedLines {
  const bad = (positions: number[]): TinkazoError =>
    new TinkazoError(
      "option-invalid",
      positions.length ? `Some tickets are not the ones of a sealed draw. Check position ${positions.slice(0, 8).join(", ")}.` : "tickets has to be the array that sealed.tickets gave.",
      "Pass sealed.tickets exactly as it was, with everyone in it.",
      { positions },
    );
  if (!Array.isArray(given) || given.length < 2) throw bad([]);
  const seen = new Set<string>();
  const wrong: number[] = [];
  const tickets: Ticket[] = [];
  (given as unknown[]).forEach((raw, i) => {
    const { id, name, entries, code, salt } = (raw ?? {}) as Partial<Record<keyof Ticket, unknown>>;
    const fits =
      typeof name === "string" &&
      (id === undefined || id === null || typeof id === "string") &&
      typeof code === "string" &&
      typeof salt === "string" &&
      typeof entries === "number" &&
      Number.isInteger(entries) &&
      entries >= 1 &&
      entries <= 10 &&
      givesCode(id ?? name, salt, code) &&
      !seen.has(code);
    if (!fits) {
      wrong.push(i + 1);
      return;
    }
    seen.add(code);
    // En una base, lo que no estaba vuelve como null.
    tickets.push(Object.freeze({ ...(typeof id === "string" ? { id } : {}), name, entries, code, salt }));
  });
  if (wrong.length) throw bad(wrong);
  const lines = linesInOrder(tickets.map((t) => ({ person: t.code, chances: t.entries })));
  const hash = listHash(lines);
  return { lines, hash, hashHex: bytesToHex(hash), tickets, who: whoHolds(tickets, (t) => ({ name: t.id ?? t.name, code: t.code, salt: t.salt, chances: t.entries })) };
}

/**
 * Si es una lista con códigos. Lo es solo si todos los renglones lo son: a una de nombres le alcanzaba con uno escrito como un código, o con
 * un identificador que se le parece, para que se la tomara por otra cosa.
 *
 * Hay bases que dan identificadores de 32 letras que caben en un código, y solo usan números y de la A a la F. En una lista con códigos de
 * verdad, que ninguno pase de la F ocurre una vez en más de un trillón: si no hay ninguna letra de ahí en adelante, son identificadores.
 */
const allCodes = (lines: readonly ReceiptLine[]): boolean => lines.length > 0 && lines.every((l) => l.state !== "name") && lines.some((l) => /[G-Z]/.test(l.line));

export const isCoded = (names: readonly string[]): boolean => allCodes(openedInReceipt({ names: [...names] }).lines);

/** Lo que un comprobante dice de cada código. Un nombre que no da el suyo no se cree: queda el código. */
export function whoIn(proof: Pick<Proof, "names" | "opened">): { who: Who; wrong: ReadonlySet<string> } {
  const { lines, problems } = openedInReceipt(proof);
  const salts = new Map((Array.isArray(proof.opened) ? proof.opened : []).map((o) => [o?.line, o?.salt]));
  const who = new Map<string, Someone>();
  const coded = allCodes(lines);
  for (const { line, state, name } of lines) {
    if (state === "name") continue;
    const code = nombreDePersona(line);
    const salt = salts.get(line);
    if (state === "open" && name !== null && typeof salt === "string" && codeOf(name, salt) === code) who.set(code, { name, code, opens: { name, code, salt, chances: 1 } });
    else if (coded && !who.has(code)) who.set(code, { name: code, code });
  }
  return { who, wrong: new Set(problems.map((p) => p.kind)) };
}

/** Los renglones que salieron, abiertos. Solo esos: la sal de los demás no sale de quien organiza. */
export function openedOf(who: Who, drawn: readonly string[]): OpenedLine[] {
  const known = drawn.filter((line) => who.get(nombreDePersona(line))?.opens);
  return openLines([...new Set(known.map((line) => who.get(nombreDePersona(line))?.opens as CodedPerson))], known);
}

export const nada = 0;
export const placed = (names: readonly string[], who: Who = new Map()): Winner[] =>
  names.map((name, i) => {
    const s = who.get(name);
    return { place: i + 1, name: s?.name ?? name, ...(s?.id === undefined ? {} : { id: s.id }), ...(s?.code === undefined ? {} : { code: s.code }) };
  });
