import { cleanName } from "../../../src/ui/csv";
import { sinSustitutosSueltos } from "../../../src/invisibles";
import { TOPE_POR_PERSONA, nombreDePersona } from "../../../src/participaciones";
import { canonicalList, listHash } from "../../../src/protocol/canonical";
import { compareUtf8, linesInOrder } from "../../../src/protocol/codigos";
import { bytesToHex } from "../../../src/protocol/quicknet";
import { TinkazoError } from "./errors";
import { isDecorated, readName, type PersonName } from "./person";
import type { People } from "./types";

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
 */

/** The most entries one person can have. */
export const MAX_ENTRIES_PER_PERSON = TOPE_POR_PERSONA;
/** The most lines a list can have, counting every entry. */
export const MAX_LIST = 5_000;
export const MAX_NAME = 120;

export interface PreparedPerson {
  readonly name: string;
  readonly entries: number;
}

export interface PreparedList {
  readonly people: readonly PreparedPerson[];
  /** Lo que se sella, ya canónico. */
  readonly lines: string[];
  readonly hash: Uint8Array;
  readonly hashHex: string;
  readonly repeatedRows: number[];
}

const places = (list: readonly number[]): string => (list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", "));

export function preparePeople(input: People, repeated: "error" | "once" | "add" = "error", onErrors?: (errors: TinkazoError[]) => void): PreparedList {
  if (!Array.isArray(input)) {
    throw new TinkazoError("option-invalid", "people has to be an array.", 'Pass names, or objects like { name: "Ana", entries: 3 }.');
  }
  // Un valor mal escrito valía como "once": alguien quedaba con menos participaciones, sellado en público y sin aviso.
  if (repeated !== "error" && repeated !== "once" && repeated !== "add") {
    throw new TinkazoError("option-invalid", 'repeated is "error", "once" or "add".', "Leave it out if every name is there once.");
  }
  if (input.length === 0) throw new TinkazoError("list-empty", "The list is empty.", "Add at least two people.");
  if (input.length > MAX_LIST) throw tooBig(input.length);

  const byKey = new Map<string, { name: string; entries: number; at: number; read: PersonName }>();
  const again: number[] = [];
  const short: number[] = [];
  const long: number[] = [];
  const reserved: number[] = [];
  const badEntries: number[] = [];
  // Quien escribe `chances: 3` en vez de `entries: 3` sellaba en público con una sola participación, sin enterarse.
  const rowErrors: TinkazoError[] = [];
  const odd = input.flatMap((raw: unknown, i) => (raw && typeof raw === "object" && Object.keys(raw).some((k) => k !== "name" && k !== "entries") ? [i + 1] : []));
  if (odd.length) {
    // Lo que sobra no se repite: podría ser el nombre de alguien.
    const error = new TinkazoError("option-unknown", `A person takes only name and entries. Check position ${places(odd)}.`, 'entries is how many chances they have: { name: "Ana", entries: 3 }. Leave everything else out.', { positions: odd });
    if (!onErrors) throw error;
    rowErrors.push(error);
  }
  input.forEach((raw: unknown, i) => {
    const at = i + 1;
    const person = typeof raw === "string" ? { name: raw } : raw && typeof raw === "object" ? (raw as { name?: unknown; entries?: unknown }) : {};
    const name = typeof person.name === "string" ? cleanName(sinSustitutosSueltos(person.name)).normalize("NFC") : "";
    const given = (person as { entries?: unknown }).entries;
    const entries = given === undefined ? 1 : given;
    const invalid = name.length < 2 ? short : name.length > MAX_NAME ? long : nombreDePersona(name) !== name ? reserved : null;
    invalid?.push(at);
    if (typeof entries !== "number" || !Number.isInteger(entries) || entries < 1 || entries > MAX_ENTRIES_PER_PERSON) {
      badEntries.push(at);
      return;
    }
    if (invalid) return;
    const read = readName(name);
    const before = byKey.get(read.key);
    if (!before) byKey.set(read.key, { name, entries, at, read });
    else {
      again.push(at);
      if (name < before.name) before.name = name;
      before.entries = repeated === "add" ? before.entries + entries : Math.min(before.entries, entries);
    }
  });

  if (short.length) {
    rowErrors.push(new TinkazoError("name-too-short", `Names need at least 2 characters. Check position ${places(short)}.`, "Write the full name, or leave that row out.", { positions: short }));
  }
  if (long.length) {
    rowErrors.push(new TinkazoError("name-too-long", `Names can have up to ${MAX_NAME} characters. Check position ${places(long)}.`, "Check that the right column was used.", { positions: long }));
  }
  if (reserved.length) {
    rowErrors.push(new TinkazoError(
      "name-reserved",
      `A name cannot end in something like (1/3), which is how several entries are written. Check position ${places(reserved)}.`,
      'To give someone more entries, pass { name: "Ana", entries: 3 }.',
      { positions: reserved },
    ));
  }
  if (badEntries.length) {
    rowErrors.push(new TinkazoError(
      "entries-invalid",
      `entries has to be a whole number from 1 to ${MAX_ENTRIES_PER_PERSON}. Check position ${places(badEntries)}.`,
      "Fix those numbers. Someone with no entries is simply not on the list.",
      { positions: badEntries, max: MAX_ENTRIES_PER_PERSON },
    ));
  }
  if (again.length && repeated === "error") {
    rowErrors.push(new TinkazoError(
      "name-repeated",
      `Some names are on the list more than once (capital letters, accents, spaces and signs do not count). Check position ${places(again)}.`,
      'If it is the same person signed up twice, pass repeated: "once". To add up their entries, repeated: "add". If they are two people, write the names so they differ.',
      { positions: again },
    ));
  }
  // seal y review siguen dando el primero. La revisión sin conexión puede mostrar todas las filas a corregir.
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
  const people: PreparedPerson[] = [...byKey.values()].map(({ name, entries }) => ({ name, entries })).sort((a, b) => compareUtf8(a.name, b.name));
  const over = [...byKey.values()].filter(p => p.entries > MAX_ENTRIES_PER_PERSON);
  if (over.length) {
    throw new TinkazoError(
      "entries-invalid",
      `Adding up the repeated names, someone goes over ${MAX_ENTRIES_PER_PERSON} entries.`,
      `The most is ${MAX_ENTRIES_PER_PERSON} per person. Lower those numbers.`,
      onErrors ? { max: MAX_ENTRIES_PER_PERSON, positions: over.map(p => p.at) } : { max: MAX_ENTRIES_PER_PERSON },
    );
  }
  if (people.length < 2) throw new TinkazoError("list-too-small", "There is only one person on the list.", "A draw needs at least two people.");

  const lines = linesInOrder(people.map((p) => ({ person: p.name, chances: p.entries })));
  if (lines.length > MAX_LIST) throw tooBig(lines.length);
  // Lo que se sella tiene que ser lo que lee el protocolo, letra por letra. Si no, el comprobante no cerraría nunca.
  const canonical = canonicalList(lines.join("\n"));
  if (canonical.length !== lines.length || canonical.some((n, i) => n !== lines[i])) {
    throw new TinkazoError("name-reserved", "Two people end up with the same line once the entries are written.", "Write the names so they differ.");
  }
  const hash = listHash(lines);
  return { people, lines, hash, hashHex: bytesToHex(hash), repeatedRows: again };
}

/** En qué lugares hay alguien que es otra persona de la lista con un adorno. No se juntan solos: puede ser una "Ana" y otra "Ana" con apodo. */
function decorated(byKey: ReadonlyMap<string, { readonly at: number; readonly read: PersonName }>): number[] {
  const found: number[] = [];
  for (const { at, read } of byKey.values()) {
    if (read.whole && read.readings.length === 1) continue;
    const others = read.whole ? read.readings.filter((r) => byKey.has(r)) : [...byKey.keys()].filter((k) => isDecorated(read, k));
    for (const k of others) if (k !== read.key) found.push(Math.max(at, byKey.get(k)?.at ?? 0));
  }
  return [...new Set(found)].sort((a, b) => a - b);
}

const tooBig = (n: number): TinkazoError =>
  new TinkazoError("list-too-big", `The list has ${n} lines and the most is ${MAX_LIST}, counting every entry.`, "Split it, or lower the entries.", { max: MAX_LIST });
