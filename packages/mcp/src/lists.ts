import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import { cleanName, decodeText, dropListHeader, nameKey, parseTable, presets, quitarNumeracion, statusColumn, type Table } from "../../../src/ui/csv";
import { textoDeExcel } from "../../../src/ui/excel";
import { TinkazoError, onlyKnownOptions } from "../../sdk/src/errors";
import { badOption as cannot } from "./problems";
import { MAX_ENTRIES_PER_PERSON } from "../../sdk/src/people";
import type { Person } from "../../sdk/src/types";

/**
 * Las listas que se leen de un archivo sin que los nombres lleguen al asistente.
 *
 * El programa recibe un número de lista, cuánta gente hay y cuántas participaciones suman. Los nombres quedan de este lado. Ningún
 * mensaje de este archivo repite lo que dice una celda: cuando algo está mal dice en qué fila, y de los encabezados solo nombra los
 * que son palabras de siempre, porque la primera fila de una planilla sin encabezado es una persona.
 *
 * Se leen solo listas (.csv, .tsv, .txt y .xlsx) de la carpeta que la persona abrió, y nada que empiece con un punto: si no, un
 * sorteo entre los renglones de un archivo de claves las mostraría de a una.
 */

const KINDS = [".csv", ".tsv", ".txt", ".xlsx"];
const MAX_BYTES = 4 * 1024 * 1024;

/** La ruta de verdad de un archivo de la carpeta permitida, o un error. No dice si existe algo afuera. */
export async function insideFolder(folder: string, file: unknown, kinds: readonly string[]): Promise<string> {
  const where = "Use the name of a file in the folder this server was opened in, such as guests.csv.";
  if (typeof file !== "string" || !file.trim() || file.length > 300) throw cannot("Say which file has the list.", where);
  const given = file.trim();
  const parts = given.split(/[\\/]+/);
  // Los dos puntos son una unidad, o un pedazo escondido de un archivo de Windows.
  if (isAbsolute(given) || /[\0:]/.test(given) || /^[\\/~]/.test(given) || parts.some((p) => p === "..")) throw cannot("Only files inside the folder this server was opened in can be read.", where);
  if (parts.some((p) => p.startsWith(".") && p !== ".")) throw cannot("Hidden files are not lists, so they are not read.", where);
  if (!kinds.includes(extname(given).toLowerCase())) throw cannot(`That kind of file is not read. It has to be one of: ${kinds.join(", ")}.`, "Save the list as .csv, or copy the names into a .txt with one per line.");
  const root = await realpath(folder);
  let real: string;
  try {
    real = await realpath(resolve(root, given));
  } catch {
    throw cannot("There is no file with that name in the folder.", "Check the name, with its ending. Folders inside this one go with a slash: lists/guests.csv.");
  }
  // Un enlace adentro de la carpeta puede apuntar afuera, o a un archivo que no es una lista: vale a dónde lleva.
  const inside = relative(root, real);
  if (!inside || inside.startsWith("..") || isAbsolute(inside) || inside.split(sep).some((p) => p.startsWith(".")) || !kinds.includes(extname(real).toLowerCase())) {
    throw cannot("Only files inside the folder this server was opened in can be read.", where);
  }
  if (!(await stat(real)).isFile()) throw cannot("That is not a file.", where);
  return real;
}

export async function readInside(folder: string, file: unknown, kinds: readonly string[], max = MAX_BYTES): Promise<{ path: string; bytes: Uint8Array }> {
  const path = await insideFolder(folder, file, kinds);
  const handle = await open(path, constants.O_RDONLY);
  try {
    const { size } = await handle.stat();
    if (size > max) throw cannot(`The file is bigger than ${Math.round(max / 1024 / 1024)} MB.`, "Leave only the columns the draw needs.");
    return { path, bytes: new Uint8Array(await handle.readFile()) };
  } finally {
    await handle.close();
  }
}

/** Encabezados que son palabras de siempre y se pueden decir. */
const SAYABLE = new Set(
  [
    "nombre", "nombres", "nombre completo", "nombre y apellido", "nombres y apellidos", "apellido", "apellidos", "participante", "participantes", "asistente", "invitado", "persona",
    "name", "full name", "first name", "first_name", "last name", "last_name", "participant", "attendee", "guest",
    "correo", "email", "e-mail", "telefono", "phone", "celular", "fecha", "date", "estado", "status", "approval_status", "checked_in_at", "ciudad", "city", "empresa", "company", "mesa", "table", "grupo", "group", "edad", "age", "id",
    "participaciones", "chances", "oportunidades", "veces", "entradas", "cantidad", "puntos", "entries", "count", "points",
  ].map(nameKey),
);
const CHANCES = new Set(["participaciones", "chances", "oportunidades", "veces", "entries"].map(nameKey));

const columnName = (t: Table, i: number): string => {
  const c = t.columns[i] ?? "";
  // La columna que une nombre y apellido la arma el lector, con los dos encabezados y un signo más.
  const sayable = t.headerDetected && c.split(" + ").every((p) => SAYABLE.has(nameKey(p)));
  return sayable ? c.trim() : `column ${i + 1}`;
};

const describe = (t: Table): string => t.columns.map((_, i) => `${i + 1} ${columnName(t, i)}`).join(", ");

function findColumn(t: Table, wanted: unknown, option: string): number {
  if (typeof wanted === "number" && Number.isInteger(wanted) && wanted >= 1 && wanted <= t.columns.length) return wanted - 1;
  if (typeof wanted === "string" && t.headerDetected) {
    const i = t.columns.findIndex((c) => nameKey(c) === nameKey(wanted));
    if (i >= 0) return i;
  }
  throw cannot(`There is no column like that for ${option}. The file has: ${describe(t)}.`, "Use the name of the column, or its number starting at 1.");
}

const rows = (list: readonly number[]): string => (list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", "));

export interface ReadList {
  readonly people: Person[];
  /** De qué fila del archivo salió cada persona, en el mismo orden. */
  readonly rows: number[];
  readonly column: string;
  /** Lo que conviene decirle a la persona antes de sellar. */
  readonly note: string | undefined;
}

export const LIST_OPTIONS = ["column", "entries", "only", "chances", "without"] as const;

export async function readList(folder: string, file: unknown, options: Record<string, unknown> = {}): Promise<ReadList & { path: string }> {
  onlyKnownOptions(options, LIST_OPTIONS, "list()");
  const { path, bytes } = await readInside(folder, file, KINDS);
  let text = decodeText(bytes);
  if (text === null && extname(path).toLowerCase() === ".xlsx") text = await textoDeExcel(bytes).catch(() => null);
  if (text === null) throw cannot("The file could not be read as a list.", "Save it again as .csv, or copy the names into a .txt with one per line.");
  let table = parseTable(text);
  if (!table) throw new TinkazoError("list-empty", "The file is empty.", "Add at least two people.");
  if (table.skipped.length) {
    throw cannot(`Some rows have more columns than the rest, so it is not clear who they are. Check line ${rows(table.skipped)}.`, "A name with a comma needs quotes around it. Fix those lines and try again.");
  }
  if (table.columns.length === 1) {
    // Una lista suelta: sin su encabezado y sin la numeración de un grupo de mensajes.
    const names = quitarNumeracion(dropListHeader(text).text).text.split("\n").map((n) => n.replace(/^\s*"(.*)"\s*$/, "$1"));
    table = { columns: ["1"], rows: names.filter((n) => n.trim()).map((n) => [n]), headerDetected: false, suggested: 0, skipped: [] };
  }

  const notes: string[] = [];
  const column = options.column === undefined ? table.suggested : findColumn(table, options.column, "column");
  const chancesColumn = options.entries === undefined ? -1 : findColumn(table, options.entries, "entries");
  if (chancesColumn < 0 && table.headerDetected) {
    const looks = table.columns.findIndex((c) => CHANCES.has(nameKey(c)));
    if (looks >= 0) notes.push(`The file has a column called ${columnName(table, looks)}. If it says how many chances each person has, pass entries: "${columnName(table, looks)}".`);
  }
  const kept = keepOnly(table, options.only, notes);

  const people: Person[] = [];
  const from: number[] = [];
  const rowOf = new Map(table.rows.map((r, i) => [r, i]));
  const wrong: number[] = [];
  let blank = 0;
  kept.rows.forEach((r, i) => {
    const name = cleanName(r[column] ?? "");
    if (!name) {
      if (r.some((c) => c.trim())) blank++;
      return;
    }
    from.push(rowOf.get(r) ?? -1);
    if (chancesColumn < 0) people.push({ name });
    else {
      const raw = (r[chancesColumn] ?? "").trim();
      const n = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
      if (n < 1 || n > MAX_ENTRIES_PER_PERSON) wrong.push(i + 1);
      people.push({ name, entries: n });
    }
  });
  if (wrong.length) {
    throw new TinkazoError(
      "entries-invalid",
      `How many entries each person has goes from 1 to ${MAX_ENTRIES_PER_PERSON}. Check person ${rows(wrong)} of the list.`,
      "Fix those cells. Someone with no entries is simply not on the list.",
      { positions: wrong },
    );
  }
  if (blank) notes.push(`${blank} rows have no name in that column and were left out.`);
  if (!people.length) throw new TinkazoError("list-empty", "That column has no names.", `The file has: ${describe(table)}. Pass column with the right one.`);
  return { path, people, rows: from, column: table.columns.length === 1 ? "names" : columnName(table, column), note: notes.length ? notes.join(" ") : undefined };
}

/**
 * Cómo se escribe "en lista de espera" en las planillas conocidas. "Pending" no entra: suele ser alguien que nadie miró todavía, y
 * eso lo decide la persona.
 */
const WAITLIST = new Set(
  ["waitlist", "waitlisted", "on waitlist", "on the waitlist", "wait list", "waiting list", "on the waiting list", "waiting", "lista de espera", "en lista de espera", "en espera", "espera"].map((x) => nameKey(x)),
);
const statusKey = (value: string): string => nameKey(value.replace(/[_-]/g, " "));

/** Los estados que trae la planilla, con cuántas filas tiene cada uno. Los que tiene una sola persona no se dicen: podrían ser un nombre. */
function statuses(table: Table): { column: number; known: Map<string, number>; alone: number } {
  const column = statusColumn(table);
  const count = new Map<string, number>();
  if (column >= 0) for (const r of table.rows) if ((r[column] ?? "").trim()) count.set((r[column] ?? "").trim(), (count.get((r[column] ?? "").trim()) ?? 0) + 1);
  const known = new Map([...count].filter(([v, n]) => n > 1 && v.length <= 40).sort((a, b) => b[1] - a[1]).slice(0, 12));
  return { column, known, alone: [...count].filter(([v]) => !known.has(v)).reduce((sum, [, n]) => sum + n, 0) };
}

/** Las planillas de una inscripción traen también a quienes no fueron, o a quienes esperan un lugar. */
function keepOnly(table: Table, only: unknown, notes: string[]): Table {
  const choices = presets(table);
  const { column, known, alone } = statuses(table);
  const inStatus = (fits: (value: string) => boolean): string[][] => (column < 0 ? [] : table.rows.filter((r) => fits((r[column] ?? "").trim())));
  const waiting = inStatus((v) => WAITLIST.has(statusKey(v)));
  if (only === undefined) {
    const narrower = choices.filter((c) => c.id !== "all").map((c) => `only: "${c.id}" leaves ${c.count}`);
    if (waiting.length && waiting.length < table.rows.length) narrower.push(`only: "waitlist" leaves ${waiting.length}`);
    if (narrower.length) notes.push(`Everyone in the file is in. The file also has their status: ${narrower.join(", ")}.`);
    return table;
  }
  if (only === "waitlist" && waiting.length) return { ...table, rows: waiting };
  const chosen = choices.find((c) => c.id === only);
  if (chosen) {
    const filter = chosen.filter;
    return filter ? { ...table, rows: table.rows.filter((r) => (filter.value === null ? (r[filter.column] ?? "").trim() !== "" : (r[filter.column] ?? "").trim() === filter.value)) } : table;
  }
  if (typeof only === "string" && known.has(only.trim())) return { ...table, rows: inStatus((v) => v === only.trim()) };
  if (!known.size) throw cannot('only can be "waitlist", "approved" or "came", and the file has to say so. This one has no status that can be used.', "Leave only out to use everyone in the file.");
  throw cannot(
    `No status in the file is recognized as that. It has: ${[...known].map(([v, n]) => `"${v}" (${n})`).join(", ")}${alone ? ` and ${alone} more with another one` : ""}.`,
    "Ask the person which one it is, and pass only with that text exactly as it is written.",
  );
}

/**
 * Le da más chances a alguien que el asistente ya sabe que existe, porque se lo dijo la persona. Vale el nombre entero o el
 * principio, si es de una sola persona. Contestar si está o no está es decir algo de la lista: por eso cada nombre que se pregunta
 * cuenta (`lookups`), y son pocos.
 */
export function giveChances(people: readonly Person[], chances: unknown, lookup: (name: string) => void): Person[] {
  if (chances === undefined) return [...people];
  if (!chances || typeof chances !== "object" || Array.isArray(chances)) throw cannot("chances is an object with names and numbers.", 'For example chances: { "Ana": 3 }.');
  const out = people.map((p) => ({ ...p }));
  for (const [who, n] of Object.entries(chances)) {
    const key = nameKey(who);
    if (key.length < 2) throw cannot("chances needs a name.", 'For example chances: { "Ana": 3 }.');
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_ENTRIES_PER_PERSON) {
      throw new TinkazoError("entries-invalid", `Chances go from 1 to ${MAX_ENTRIES_PER_PERSON}.`, "Use a whole number in that range.");
    }
    lookup(key);
    const exact = out.filter((p) => nameKey(p.name) === key);
    const found = exact.length ? exact : out.filter((p) => nameKey(p.name).startsWith(`${key} `));
    if (found.length !== 1) {
      throw cannot(
        found.length ? `More than one person on the list matches "${who}".` : `Nobody on the list matches "${who}".`,
        "Ask the person for the full name, as it is written on the list.",
      );
    }
    (found[0] as Person).entries = n;
  }
  return out;
}
