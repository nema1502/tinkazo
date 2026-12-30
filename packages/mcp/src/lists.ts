import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { basename, extname, isAbsolute, relative, resolve, sep } from "node:path";
import { cleanName, decodeText, dropListHeader, nameKey, parseTable, quitarNumeracion, type Table } from "../../../src/ui/csv";
import { comoEntra, leerLista } from "../../../src/ui/lista-pegada";
import { presets, statusColumn } from "../../../src/ui/quienes-entran";
import { textoDeExcel } from "../../../src/ui/excel";
import { canonicalList } from "../../../src/protocol/canonical";
import { TinkazoError, onlyKnownOptions } from "../../sdk/src/errors";
import { personKey } from "../../sdk/src/person";
import { brings, joinNames, numbersSignUps, roleOf, saysName, withHeaders } from "./columns";
import { badOption as cannot } from "./problems";
import { MAX_ENTRIES_PER_PERSON, MAX_NAME } from "../../sdk/src/people";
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

/**
 * Cómo empieza el archivo que `open()` deja para el sitio. No se vuelve a leer como lista: con otro archivo y otras filas, la misma
 * gente pasaba por gente nueva, y los nombres que escribió el asistente, por nombres que no sabe.
 */
export const FOR_THE_SITE = "list-for-tinkazo";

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

/** Los que encabezan una columna de nombres y no son el nombre de nadie. */
const NAME_HEADERS = new Set(
  ["nombre", "nombres", "nombre completo", "nombre y apellido", "nombre y apellidos", "nombres y apellidos", "apellidos y nombres", "apellido", "apellidos", "name", "names", "full name", "first name", "last name"].map(nameKey),
);

/** Cuántas columnas son del archivo. La que une nombre y apellido la suma el lector, al final. */
const ownColumns = (t: Table): number => t.unida ?? t.columns.length;

const columnName = (t: Table, i: number): string => {
  const c = t.columns[i] ?? "";
  if (i === t.unida && t.partes) return `columns ${t.partes.map((p) => p + 1).join(" and ")} together`;
  // La columna que une nombre y apellido la arma el lector, con los dos encabezados y un signo más.
  const sayable = t.headerDetected && c.split(" + ").every((p) => SAYABLE.has(nameKey(p)) || roleOf(p));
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

export const rows = (list: readonly number[]): string => (list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", "));

const linesOf = (text: string): string[] => text.split(/\r\n?|\n/);

/** En qué renglón del archivo empieza cada fila de una tabla, contando desde 1, o nada si no se puede saber con seguridad. */
function linesOfRows(text: string, t: Table): number[] | undefined {
  const wanted = t.rows.length + (t.headerDetected ? 1 : 0);
  // Una celda entre comillas puede seguir en el renglón de abajo. Si así no da la cuenta, las comillas eran sueltas.
  for (const quotes of [true, false]) {
    const starts: number[] = [];
    let row = "";
    let start = 1;
    linesOf(text).forEach((line, i) => {
      if (!row) start = i + 1;
      row += `${line}\n`;
      if (quotes && (row.match(/"/g)?.length ?? 0) % 2) return;
      if (/[^\s,;"]/.test(row)) starts.push(start);
      row = "";
    });
    if (starts.length === wanted) return t.headerDetected ? starts.slice(1) : starts;
  }
  return undefined;
}

/**
 * Una lista suelta: sin su encabezado y sin la numeración de un grupo de mensajes. Lo que en la página se ve en pantalla antes de
 * sellar, acá no lo ve nadie: un título que entraría como una persona, o dos personas en un renglón, se dicen y no se sella.
 * `cells` es una columna de Excel: ahí cada celda es una persona, también con una coma.
 */
function looseList(text: string, cells: boolean): { table: Table; lines: number[]; note: string | undefined } {
  const { text: rest } = dropListHeader(text);
  const above = linesOf(text).length - linesOf(rest).length;
  const numbered = quitarNumeracion(rest);
  const before = linesOf(rest);
  const names = linesOf(numbered.text).map((n) => n.trim());
  const at = (odd: (name: string, i: number) => boolean): number[] => names.flatMap((n, i) => (n && odd(n, i) ? [i + 1 + above] : []));

  // Un encabezado que no quedó primero, como "Participantes" debajo del nombre del taller: lo de arriba tampoco es una persona.
  const top = names.flatMap((n, i) => (n ? [i] : [])).slice(0, TOP);
  const header = top.filter((i) => isHeader(names[i] as string)).at(-1) ?? -1;
  const titles = at((n, i) => i <= header || (numbered.lineas > 0 && before[i]?.trim() === n) || n.endsWith(":") || NAME_HEADERS.has(nameKey(n)));
  if (titles.length) {
    throw cannot(
      `Not everything in the file looks like a person: a title would be in the draw as one. Check line ${rows(titles)}.`,
      "Delete that line if it is a title. If it is a person, write it like the others, with its number if they have one.",
    );
  }
  const several = cells ? [] : at((n) => /[,;\t]/.test(n.replace(/^"(?:[^"]|"")*"$/, "").replace(/[,;\s]+$/, "")));
  if (several.length) {
    throw cannot(`Some lines have a comma, so it is not clear if they are one person or more. Check line ${rows(several)}.`, "Put one person per line. If it is one person with a comma in the name, put quotes around it.");
  }
  const strange = at(notAName);
  // Si son la mitad o más de los renglones, la lista es de eso: gente anotada por su correo o por un número.
  const total = names.filter(Boolean).length;
  if (strange.length && strange.length * 2 < total) {
    throw cannot(
      `Not everything in the file looks like a person: there are lines with a phone, an email or a link, or without any letters. Check line ${rows(strange)}.`,
      "Delete those lines, or leave only the name of the person in them.",
    );
  }
  const title = titleAbove(names);
  const doubtful = at((n, i) => i === title || soundsLikeChat(n) || (strange.length < total && notAName(n)));
  const note = doubtful.length ? `Some lines may not be a person, and they would be in the draw as one. Ask the person to look at line ${rows(doubtful)} of the file before sealing.` : undefined;
  const table = { columns: ["1"], rows: names.filter(Boolean).map((n) => [n.replace(/^"(.*)"$/, "$1")]), headerDetected: false, suggested: 0, skipped: [] };
  return { table, lines: at(() => true), note };
}

/** Lo que se cuela al pegar un chat y no es el nombre de nadie: un teléfono, un correo, un enlace o un renglón sin letras. */
const notAName = (n: string): boolean => !/\p{L}/u.test(n) || n.replace(/\D/g, "").length >= 7 || /\S@\S/.test(n) || n.includes("://");

/** Lo que puede ser un saludo, una frase, o un renglón con la viñeta o el número que los demás no tienen. Puede ser una persona: se avisa. */
const soundsLikeChat = (n: string): boolean =>
  /^(?:[-*]\s|[\u2013\u2014\u2022\u25aa\u25cf\u25b8\u27a4]|\d{1,3}[.)]\s)/.test(n) || /^[\u00a1\u00bf]|[!?]$/.test(n) || /^(?:hola|buen[oa]s|gracias|muchas gracias|saludos|hello|hi|thanks|thank you)(?:\s|$)/i.test(n) || n.split(/\s+/).length > 9;

/** Las palabras de un título, que casi nunca están en un nombre. */
const TITLE_WORDS =
  /\b(?:sorteos?|rifas?|listas?|listado|inscri(?:p?t)[oa]s|anotad[oa]s|registrad[oa]s|confirmad[oa]s|participantes|asistentes|invitad[oa]s|ganador(?:es|as)|concurso|evento|taller|premios?|raffle|draw|giveaway|list|registered|participants|attendees|guests|winners|contest|event|workshop|prizes?)\b/;

/**
 * El primer renglón, si parece un título: una de esas palabras, un número, un adorno, o el único renglón vacío del archivo justo debajo.
 * Vale solo lo que los demás no tienen. Puede ser una persona, y hay títulos que no se distinguen de un nombre: por eso se avisa y nada más.
 */
function titleAbove(names: readonly string[]): number | undefined {
  const [first, ...rest] = names.flatMap((n, i) => (n ? [i] : []));
  if (first === undefined || rest.length < 2) return undefined;
  const onlyHere = (odd: (n: string) => boolean): boolean => odd(names[first] as string) && !rest.some((i) => odd(names[i] as string));
  const apart = rest.filter((i) => !names[i - 1]);
  const looks =
    (apart.length === 1 && apart[0] === rest[0]) ||
    onlyHere((n) => TITLE_WORDS.test(nameKey(n))) ||
    onlyHere((n) => /\d/.test(n) && !notAName(n)) ||
    onlyHere((n) => /^[*_=~#>]|[*_=~#]$|\p{Extended_Pictographic}/u.test(n));
  return looks ? first : undefined;
}

/** Entre cuántas de las primeras filas se busca un encabezado que quedó debajo de un título. */
const TOP = 3;
const isHeader = (cell: string): boolean => NAME_HEADERS.has(nameKey(cell)) || dropListHeader(cell).header !== null;
const known = (header: string): boolean => SAYABLE.has(nameKey(header)) || !!roleOf(header) || dropListHeader(header).header !== null;

/** Un título arriba del encabezado: el lector lo toma por el encabezado o por una persona, y el encabezado de verdad entra al sorteo. */
function hasTitle(t: Table, used: readonly number[]): boolean {
  const own = (r: readonly string[]): string[] => r.slice(0, ownColumns(t)).filter((c) => c.trim());
  const top = t.headerDetected ? own(t.columns).filter((c) => !/^Columna \d+$/.test(c)) : own(t.rows[0] ?? []);
  if (used.length > 1 && top.length === 1 && !known(top[0] as string)) return true;
  if (t.rows.some((r) => own(r).some((c) => NAME_HEADERS.has(nameKey(c))))) return true;
  // Una fila entera de encabezados. Las palabras sueltas no alcanzan: "Participante" e "Invitado" también son lo que dice una columna
  // de tipo o de estado, al lado del nombre de alguien y en varias filas.
  const again = (r: readonly string[], i: number): boolean => t.rows.some((o) => o !== r && nameKey(o[i] ?? "") === nameKey(r[i] ?? ""));
  return t.rows.slice(0, TOP).some((r) => own(r).length > 1 && own(r).every(known) && !r.some((c, i) => i < ownColumns(t) && c.trim() && again(r, i)));
}

const TITLE = ["There seems to be a title above the headers of the file, and it would be in the draw as a person.", "Delete the rows above the headers, so the file starts with them. If the first row is a person, add a row of headers above it."] as const;

export interface ReadList {
  readonly people: Person[];
  /** Lo que el archivo dice de cada persona y de nadie más, en el mismo orden (`onlyTheirs`): así es la misma se la sortee por el nombre o por el correo. */
  readonly rows: string[][];
  /** De esas celdas, los números de inscripción (`serialCells`): en otro archivo son de otra persona. */
  readonly serial: ReadonlySet<string>;
  readonly where: Where | undefined;
  readonly column: string;
  /** Lo que conviene decirle a la persona antes de sellar. */
  readonly note: string | undefined;
}

/** En qué renglón del archivo está cada persona, en el mismo orden: es lo único que le sirve a quien lo tiene que corregir. */
export interface Where {
  readonly lines: readonly number[];
  /** De Excel las filas vacías no llegan, así que no se cuentan. */
  readonly excel: boolean;
}

/** Dónde están en el archivo las personas de esos lugares de la lista, contando desde 1. */
export const inTheFile = (where: Where, positions: readonly number[]): string =>
  `line ${rows(positions.map((p) => where.lines[p - 1] ?? 0))} of the file${where.excel ? ", without counting empty rows" : ""}`;

/**
 * Las personas que sella el sitio cuando se le sube una lista suelta (`loadFile`, en src/ui/participants.ts), o nada si la toma por una
 * tabla y pregunta por la columna. Va por las mismas funciones que él: saca la numeración, el encabezado, los dibujos y lo que no se ve. Si
 * muestra la ventana con algo aparte (un saludo, un enlace), son los que deja marcados.
 */
export function asTheSiteReads(text: string): string[] | undefined {
  const { texto, tabla } = leerLista(text);
  if (tabla?.suelta) return canonicalList(tabla.rows.filter((_, i) => !tabla.aparte?.has(i)).map((r) => r[0] ?? "").join("\n"));
  if (tabla || (parseTable(texto)?.columns.length ?? 0) > 1) return undefined;
  return canonicalList(comoEntra(texto).van);
}

/** Una fecha, una hora o un enlace: en dos planillas pueden ser iguales y ser de dos personas. */
const NOT_SOMEONE = /:|^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b/;

/**
 * Las celdas de cada fila que son de una sola persona, leídas como nombres: su nombre, su correo, su teléfono. Una columna de más no
 * cambia quién es nadie, y lo que comparten varios, como la ciudad o el estado, no dice quién es. Se cuentan personas, por la columna que
 * se sortea, y no filas: quien está en dos filas, una por cada compra, tiene su nombre y su correo dos veces y son suyos igual.
 */
function onlyTheirs(table: readonly (readonly string[])[], column: number): (row: readonly string[]) => string[] {
  const read = new Map<string, string>();
  const keyOf = (cell: string): string => {
    const key = read.get(cell) ?? personKey(cell);
    read.set(cell, key);
    return key;
  };
  const cellsOf = (row: readonly string[]): string[] => [...new Set(row.map((c) => c.trim()).filter((c) => c && c.length <= MAX_NAME && !NOT_SOMEONE.test(c)).map(keyOf))];
  /** De quién es cada celda, o nada si es de varios. */
  const owner = new Map<string, string | undefined>();
  for (const row of table) {
    const name = cleanName(row[column] ?? "");
    if (!name) continue;
    const who = keyOf(name);
    for (const cell of cellsOf(row)) owner.set(cell, !owner.has(cell) || owner.get(cell) === who ? who : undefined);
  }
  return (row) => cellsOf(row).filter((cell) => owner.get(cell) !== undefined);
}

/** Con cuánto de diferencia dos números de una columna van uno detrás del otro. Hay quienes se dieron de baja en el medio. */
const NEXT_TO = 10;

/**
 * Los números de inscripción: los de una columna que lo dice en su encabezado (`numbersSignUps`) y donde la mayoría va uno detrás del
 * otro. Se ven como un teléfono o un documento, y cada evento vuelve a empezar por el mismo.
 */
function serialCells(table: readonly (readonly string[])[], headers: readonly string[]): Set<string> {
  const serial = new Set<string>();
  for (const [i, header] of headers.entries()) {
    if (!numbersSignUps(header)) continue;
    const cells = [...new Set(table.map((r) => (r[i] ?? "").trim()))].filter((c) => !c.includes("@") && /\d{6}/.test(c.replaceAll(" ", "")));
    const numbers = [...new Set(cells.map((c) => Number(c.replace(/\D/g, ""))))].sort((a, b) => a - b);
    const close = numbers.filter((n, at) => at > 0 && n - (numbers[at - 1] as number) <= NEXT_TO).length;
    if (numbers.length > 2 && close * 2 > numbers.length - 1) for (const cell of cells) serial.add(personKey(cell));
  }
  return serial;
}

export const LIST_OPTIONS = ["column", "entries", "only", "chances", "without"] as const;

export async function readList(folder: string, file: unknown, options: Record<string, unknown> = {}): Promise<ReadList & { path: string }> {
  onlyKnownOptions(options, LIST_OPTIONS, "list()");
  const { path, bytes } = await readInside(folder, file, KINDS);
  if (basename(path).toLowerCase().startsWith(FOR_THE_SITE)) {
    throw cannot("That file was left there for the person to upload to the site. It is not read back as a list.", "Read the file it came from.");
  }
  let text = decodeText(bytes);
  const excel = text === null;
  if (text === null && extname(path).toLowerCase() === ".xlsx") text = await textoDeExcel(bytes).catch(() => null);
  if (text === null) throw cannot("The file could not be read as a list.", "Save it again as .csv, or copy the names into a .txt with one per line.");
  const cells = excel && !text.includes("\t");
  const loose = cells && text.trim() ? looseList(text, true) : undefined;
  let table = loose?.table ?? parseTable(text);
  let lines: number[] | undefined;
  if (!table) throw new TinkazoError("list-empty", "The file is empty.", "Add at least two people.");
  if (table.skipped.length) {
    throw cannot(`Some rows have more columns than the rest, so it is not clear who they are. Check line ${rows(table.skipped)}.`, "A name with a comma needs quotes around it. Fix those lines and try again.");
  }
  const read = loose ?? (table.columns.length === 1 ? looseList(text, false) : undefined);
  if (read) ({ table, lines } = read);
  else table = withHeaders(table);
  const names = joinNames(table);
  table = names.table;
  lines ??= linesOfRows(text, table);

  const notes: string[] = read?.note ? [read.note] : [];
  const everyRow = table.rows;
  const used = Array.from({ length: ownColumns(table) }, (_, i) => i).filter((i) => everyRow.some((r) => (r[i] ?? "").trim()));
  if (table.columns.length > 1 && hasTitle(table, used)) {
    throw cannot(...TITLE);
  }
  const chancesColumn = options.entries === undefined ? -1 : findColumn(table, options.entries, "entries");
  const clear = table.headerDetected && table.columns.some(known);
  const numbers = used.filter((i) => everyRow.every((r) => /^0*[1-9]\d*$/.test((r[i] ?? "").trim())));
  const others = used.filter((i) => i !== chancesColumn);
  let column: number;
  if (options.column !== undefined) column = findColumn(table, options.column, "column");
  else if (clear) column = table.suggested;
  // Queda una sola: no hay nada que elegir.
  else if (others.length === 1 && !table.headerDetected) column = others[0] as number;
  else throw unclear(table, used.length, numbers);
  const inFile = (which: readonly number[]): string => (lines ? inTheFile({ lines: which.map((i) => lines?.[i] ?? 0), excel }, which.map((_, i) => i + 1)) : `row ${rows(which.map((i) => i + 1))}`);
  if (names.ask && options.column === undefined) {
    throw cannot(
      `The surname is in another column, and in some rows ${columnName(table, column)} has it and in others not. Check ${inFile(names.unsure)}. Nothing was read.`,
      `Ask the person which one to use, and pass column: ${column + 1} for ${columnName(table, column)} alone, or column: ${(table.unida ?? 0) + 1} for ${columnName(table, table.unida ?? 0)} together.`,
    );
  }
  // El título quedó de encabezado, y el encabezado de verdad está donde van los nombres. Uno solo: con varios así, la lista es de
  // gente anotada como "Participante A" y "Participante B".
  const headers = table.columns.length > 1 ? everyRow.filter((r) => isHeader(r[column] ?? "")) : [];
  if (headers.length === 1 && everyRow.indexOf(headers[0] as string[]) < TOP) throw cannot(...TITLE);

  if (clear) {
    const together = column === table.unida;
    const inName = together ? (table.partes ?? []) : [column];
    // Lo que el archivo dice del nombre y no entra en el sorteo, con los renglones donde pasa.
    const isName = (i: number): boolean => saysName(table.columns[i] ?? "");
    const apart = together || isName(column) ? others.filter((i) => !inName.includes(i) && isName(i)) : [];
    const missing = apart.flatMap((i) => {
      const filled = everyRow.flatMap((r, n) => ((r[column] ?? "").trim() && (r[i] ?? "").trim() ? [n] : []));
      const at = filled.filter((n) => !brings(everyRow[n]?.[column] ?? "", everyRow[n]?.[i] ?? ""));
      return at.length ? [`${columnName(table, i)}${at.length < filled.length ? ` in ${inFile(at)}` : ""}`] : [];
    });
    if (missing.length) {
      const all = !together && table.unida !== undefined ? `Pass column: ${table.unida + 1} to use ${columnName(table, table.unida)} together.` : "If that is part of the name, ask the person to put the whole name in one column.";
      notes.push(`The name is only what is in ${columnName(table, column)}. Left out: ${missing.join(", ")}. ${all}`);
    } else if (!together && roleOf(table.columns[column] ?? "") === "last") {
      notes.push(`The name is only what is in ${columnName(table, column)}. If those are only surnames, ask the person to add the first names to the file.`);
    } else if (!together) {
      // Un encabezado que no se reconoce puede ser el del apellido, si los nombres son de una sola palabra.
      const oneWord = (i: number): boolean => everyRow.filter((r) => /^\p{L}+$/u.test((r[i] ?? "").trim())).length * 2 > everyRow.length;
      const maybe = others.filter((i) => i !== column && !known(table.columns[i] ?? "") && oneWord(i));
      if (maybe.length && oneWord(column)) notes.push(`Most names are a single word. Left out: ${maybe.map((i) => columnName(table, i)).join(", ")}. If the surname is there, ask the person to call that column "Surname".`);
    }
    const looks = chancesColumn < 0 ? table.columns.findIndex((c) => CHANCES.has(nameKey(c))) : -1;
    if (looks >= 0) notes.push(`The file has a column called ${columnName(table, looks)}. If it says how many chances each person has, pass entries: "${columnName(table, looks)}".`);
  } else {
    if (table.headerDetected) notes.push("The first row was taken as the headers, so it is not in the draw.");
    const inName = column === table.unida ? (table.partes ?? []) : [column];
    const left = others.filter((i) => !inName.includes(i));
    if (left.length) notes.push(`The name is only what is in ${columnName(table, column)}. Left out: ${left.map((i) => `column ${i + 1}`).join(", ")}.`);
    const maybe = chancesColumn < 0 ? left.find((i) => numbers.includes(i)) : undefined;
    if (maybe !== undefined) notes.push(`Column ${maybe + 1} is all numbers. If it says how many chances each person has, pass entries: ${maybe + 1}.`);
  }
  const kept = keepOnly(table, options.only, notes);

  const people: Person[] = [];
  const from: number[] = [];
  const theirs: string[][] = [];
  const theirsIn = onlyTheirs(everyRow, column);
  const rowOf = new Map(table.rows.map((r, i) => [r, i]));
  const wrong: number[] = [];
  const blank: number[] = [];
  kept.rows.forEach((r) => {
    const name = cleanName(r[column] ?? "");
    if (!name) {
      if (r.some((c) => c.trim())) blank.push(rowOf.get(r) ?? -1);
      return;
    }
    from.push(rowOf.get(r) ?? -1);
    theirs.push(theirsIn(r));
    if (chancesColumn < 0) people.push({ name });
    else {
      const raw = (r[chancesColumn] ?? "").trim();
      const n = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
      if (n < 1 || n > MAX_ENTRIES_PER_PERSON) wrong.push(from.length);
      people.push({ name, entries: n });
    }
  });
  const where = lines && { lines: from.map((i) => lines[i] ?? 0), excel };
  if (wrong.length) {
    throw new TinkazoError(
      "entries-invalid",
      `How many entries each person has goes from 1 to ${MAX_ENTRIES_PER_PERSON}. Check ${where ? inTheFile(where, wrong) : `person ${rows(wrong)} of the list`}.`,
      "Fix those cells. Someone with no entries is simply not on the list.",
      { positions: wrong },
    );
  }
  if (blank.length) {
    const at = lines && { lines: blank.map((i) => lines[i] ?? 0), excel };
    notes.push(`${blank.length} rows have no name in that column and were left out${at ? `: ${inTheFile(at, blank.map((_, i) => i + 1))}` : ""}.`);
  }
  if (!people.length) throw new TinkazoError("list-empty", "That column has no names.", `The file has: ${describe(table)}. Pass column with the right one.`);
  return { path, people, rows: theirs, serial: serialCells(everyRow, table.headerDetected ? table.columns.slice(0, ownColumns(table)) : []), where, column: table.columns.length === 1 ? "names" : columnName(table, column), note: notes.length ? notes.join(" ") : undefined };
}

/** Más de una columna y ningún encabezado: elegir una sería sellar solo los apellidos, o a la primera persona de cada renglón. */
function unclear(t: Table, columns: number, numbers: readonly number[]): TinkazoError {
  const ways = [
    "If each line has several people, write one per line.",
    'If the comma is part of the name, as in "Surname, Name", put quotes around each name' + (t.unida === undefined ? "." : `, or pass column: ${t.unida + 1}, which is ${columnName(t, t.unida)}.`),
    ...numbers.slice(0, 1).map((i) => `If column ${i + 1} says how many chances each person has, pass entries: ${i + 1}${columns > 2 ? " and column with the number of the names" : ""}.`),
    `Otherwise pass column with the number of the names, from 1 to ${ownColumns(t)}, or add a row of headers.`,
  ];
  return cannot(`The file has ${columns} columns and no headers that say which one has the names. Nothing was read.`, `Ask the person if you are not sure. ${ways.join(" ")}`);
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

/** Si las primeras palabras de un nombre son ese: "Ana" de "Ana Quispe", y no de "Anabel". */
function startsWithName(name: string, key: string): boolean {
  const words = name.split(/\s+/);
  return words.some((_, i) => i > 0 && personKey(words.slice(0, i).join(" ")) === key);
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
    const key = personKey(who);
    if (key.length < 2) throw cannot("chances needs a name.", 'For example chances: { "Ana": 3 }.');
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > MAX_ENTRIES_PER_PERSON) {
      throw new TinkazoError("entries-invalid", `Chances go from 1 to ${MAX_ENTRIES_PER_PERSON}.`, "Use a whole number in that range.");
    }
    lookup(who);
    const exact = out.filter((p) => personKey(p.name) === key);
    const found = exact.length ? exact : out.filter((p) => startsWithName(p.name, key));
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
