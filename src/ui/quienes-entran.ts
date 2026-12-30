import { stripInvisibles } from "../invisibles";
import { type Table, cleanName, nameKey } from "./csv";
import type { ImportState } from "./importer-estado";

/**
 * Qué filas entran al sorteo.
 *
 * Un export de Luma trae a todos los inscritos, y el sorteo suele ser entre
 * los que fueron. El filtro elige filas por una columna: las que tienen algo
 * escrito (la hora del check-in) o las que tienen un valor exacto ("approved",
 * "Checked In"). Todo pasa en el navegador, como el resto del archivo.
 */
export interface RowFilter {
  column: number;
  /** El valor que tiene que tener la celda, o `null` para "tiene algo escrito". */
  value: string | null;
}

/** Cabeceras que dicen si la persona fue: el check-in de Luma, la asistencia de otras. */
const PRESENT_HINTS = [
  "checked_in_at", "checked in", "checked_in", "check-in", "check in", "checkin",
  "attended", "attendance", "attendee status", "asistió", "asistio", "asistencia", "presente",
];
/** Valores de una columna de estado que quieren decir que sí fue. */
const PRESENT_VALUE = /^(yes|s[ií]|true|1|x|checked[ _-]?in|attended|presente|asisti[óo])$/i;

const cell = (row: string[], i: number): string => (row[i] ?? "").trim();

/**
 * Los valores de una columna de categorías, como el estado de la inscripción:
 * pocos y repetidos. Una columna de correos o de fechas tiene un valor por
 * fila, y ofrecer cada uno como filtro llenaba el selector de ruido.
 */
function categories(vals: string[]): string[] {
  const filled = vals.filter(Boolean);
  const distinct = [...new Set(filled)];
  return distinct.length >= 2 && distinct.length <= 6 && distinct.length < filled.length ? distinct : [];
}

export function rowPasses(row: string[], f: RowFilter): boolean {
  const v = cell(row, f.column);
  return f.value === null ? v !== "" : v === f.value;
}

/** La misma tabla, con las filas que pasan el filtro. Sin filtro, todas. La del total y la del título, que quedan aparte, no son de nadie: no van ni se cuentan. */
export function filterRows(table: Table, f: RowFilter | null): Table {
  const { aparte, ...t } = table;
  return { ...t, rows: table.rows.filter((r, i) => !aparte?.has(i) && (!f || rowPasses(r, f))) };
}

/**
 * El filtro que conviene proponer: el de asistencia, si la tabla tiene una
 * columna que lo diga y esa columna de verdad separa a unos de otros. Si todos
 * pasan no hace nada, y si no pasa nadie (el evento todavía no empezó, o nadie
 * usó el check-in) dejaría la lista vacía: en los dos casos, no se propone.
 */
export function suggestFilter(table: Table): RowFilter | null {
  if (!table.headerDetected) return null;
  const col = table.columns.findIndex((c) => PRESENT_HINTS.includes(c.trim().toLowerCase()));
  if (col < 0) return null;
  let f: RowFilter = { column: col, value: null };
  // Una columna de estado ("Attending", "Checked In") tiene pocos valores:
  // se elige el que dice que fue.
  const yes = categories(table.rows.map((r) => cell(r, col))).find((d) => PRESENT_VALUE.test(d));
  if (yes) f = { column: col, value: yes };
  const pass = filterRows(table, f).rows.length;
  return pass > 0 && pass < filterRows(table, null).rows.length ? f : null;
}

/**
 * Columnas que nunca sirven de filtro: los nombres, los datos de contacto, los
 * identificadores y el rastreo de campañas. Un export real de Luma trae 35
 * columnas y, sin esto, el selector ofrecía "con algo en first_name".
 */
const NOT_FILTER = /^(first|last|full|display|guest|attendee)?[ _]?name$|^nombres?( completo)?$|^apellidos?$|e-?mail|correo|phone|tel[eé]fono|_id$|^id$|url|click|utm_|amount|currency|coupon|address|survey|referred_by/i;

/**
 * Los filtros que tiene sentido ofrecer, fuera de la columna de nombres: "tiene
 * algo escrito" en las columnas que a veces están vacías, y cada valor en las
 * que tienen pocos distintos, como el estado de la inscripción.
 */
export function filterChoices(table: Table, except: number): RowFilter[] {
  const out: RowFilter[] = [];
  table.columns.forEach((name, c) => {
    if (c === except || c === table.unida || (except === table.unida && table.partes?.includes(c)) || (table.headerDetected && NOT_FILTER.test(name.trim()))) return;
    const vals = table.rows.filter((_, i) => !table.aparte?.has(i)).map((r) => cell(r, c));
    const empties = vals.filter((v) => v === "").length;
    if (empties > 0 && empties < vals.length) out.push({ column: c, value: null });
    for (const v of categories(vals)) out.push({ column: c, value: v });
  });
  return out;
}

/** Una columna por su cabecera, sin importar mayúsculas. -1 si no está. */
export function findColumn(table: Table, hints: readonly string[]): number {
  if (!table.headerDetected) return -1;
  return table.columns.findIndex((c) => hints.includes(c.trim().toLowerCase()));
}

/** La columna que dice si la persona fue (el check-in de Luma). */
export const presentColumn = (t: Table): number => findColumn(t, PRESENT_HINTS);
/** El estado de la inscripción: aprobado, pendiente, invitado, rechazado. */
export const statusColumn = (t: Table): number =>
  findColumn(t, ["approval_status", "status", "estado", "registration status", "rsvp"]);
/** El correo: solo para distinguir dos personas con el mismo nombre. */
export const emailColumn = (t: Table): number =>
  findColumn(t, ["email", "e-mail", "email address", "correo", "correo electrónico", "mail"]);

/** De dónde parece venir el archivo, para decirlo en la ventana. */
export function detectSource(t: Table): "luma" | null {
  if (presentColumn(t) < 0 || findColumn(t, ["checked_in_at"]) < 0) return null;
  return findColumn(t, ["guest_id", "api_id", "approval_status", "qr_code_url"]) >= 0 ? "luma" : null;
}

/** Los valores del estado que quieren decir que la inscripción vale. */
const APPROVED_VALUE = /^(approved|aprobad[oa]|confirmed|confirmad[oa]|going|attending)$/i;

/** Los atajos de "¿quiénes entran?", con cuántas filas deja cada uno. */
export interface Preset {
  id: "came" | "approved" | "all";
  filter: RowFilter | null;
  count: number;
}

export function presets(t: Table): Preset[] {
  const out: Preset[] = [], todas = filterRows(t, null).rows.length;
  const came = suggestFilter(t);
  if (came) out.push({ id: "came", filter: came, count: filterRows(t, came).rows.length });
  const st = statusColumn(t);
  if (st >= 0) {
    const yes = categories(t.rows.map((r) => cell(r, st))).find((v) => APPROVED_VALUE.test(v));
    if (yes) {
      const f: RowFilter = { column: st, value: yes };
      const n = filterRows(t, f).rows.length;
      if (n > 0 && n < todas) out.push({ id: "approved", filter: f, count: n });
    }
  }
  out.push({ id: "all", filter: null, count: todas });
  return out;
}

/** Partículas que van en minúscula en medio de un nombre. */
const PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "das", "do", "dos", "van", "von", "di"]);

/**
 * Mayúsculas de nombre para lo que llegó todo en minúsculas o todo en
 * mayúsculas ("juan perez", "MARIA QUISPE"), que en la pantalla grande se ve
 * descuidado. Un nombre con mayúsculas mezcladas se deja como está: "McDonald"
 * o "de la Cruz" los escribió así la persona.
 */
export function fixCase(name: string): string {
  const letters = name.replace(/[^\p{L}]/gu, "");
  if (letters.length < 2) return name;
  const low = name.toLocaleLowerCase("es");
  if (name !== low && name !== name.toLocaleUpperCase("es")) return name;
  let first = true;
  return low
    .split(/(\s+|-)/)
    .map((w) => {
      if (!/\p{L}/u.test(w)) return w;
      const keep = !first && PARTICLES.has(w);
      first = false;
      return keep ? w : w.charAt(0).toLocaleUpperCase("es") + w.slice(1);
    })
    .join("");
}

/**
 * El nombre de una fila como queda. En lo que se entendió de un chat o de un texto la coma sigue ahí: no salió de una celda, y si
 * «Dani, Eva» es una persona o son dos lo pregunta el cuadro, como con cualquier lista pegada.
 */
export const nombreDeFila = (t: Table, crudo: string): string =>
  t.suelta ? stripInvisibles(crudo).replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim() : cleanName(crudo);

/**
 * Con qué se comparan dos filas para saber si es la misma persona dos veces. En lo que se entendió de un texto, igual que en el cuadro y
 * en la lista que se sella: «José Paz» y «Jose Paz» son dos.
 */
export const claveDeFila = (t: Table, nombre: string): string => (t.suelta === "texto" ? nombre : nameKey(nombre));

export interface Built {
  /** Los nombres que entran, uno por participante, en el orden del archivo. */
  names: string[];
  /** Por fila: el nombre con que entra, o "" si no entra. */
  final: string[];
  /** Grupos de filas marcadas que tienen el mismo nombre (por `nameKey`). */
  dupes: number[][];
  /** Cuántas filas cambiaron por las mayúsculas. */
  cased: number;
  /** De cuántas filas marcadas se sacaron caracteres que no se ven. */
  invisibles: number;
}

/**
 * La lista que sale de la ventana. Dos filas marcadas con el mismo nombre son,
 * casi siempre, la misma persona inscrita dos veces: por defecto entra una. Si
 * quien organiza dice que son dos personas, se numeran ("Ana Quispe (2)"),
 * porque la lista canónica funde los duplicados exactos (protocolo §1).
 *
 * Se decide por nombre y no para toda la lista: en un mismo archivo puede
 * haber dos "Diego Rojas" que son dos personas y una "Ana Quispe" inscrita dos
 * veces. `numberDupes` dice cuáles se numeran: todos, ninguno, o los nombres
 * de ese conjunto (por `claveDeFila`).
 */
export function buildList(
  t: Table,
  nameCol: number,
  picked: readonly boolean[],
  opts: { fixCase: boolean; numberDupes: boolean | ReadonlySet<string> },
): Built {
  const final = t.rows.map(() => "");
  const groups = new Map<string, number[]>();
  let cased = 0;
  let invisibles = 0;
  t.rows.forEach((r, i) => {
    if (!picked[i]) return;
    const raw = cell(r, nameCol);
    if (stripInvisibles(raw) !== raw) invisibles++;
    let n = nombreDeFila(t, raw);
    if (opts.fixCase) {
      const f = fixCase(n);
      if (f !== n) cased++;
      n = f;
    }
    if (n.length < 2) return;
    final[i] = n;
    const k = claveDeFila(t, n);
    const g = groups.get(k);
    if (g) g.push(i);
    else groups.set(k, [i]);
  });
  const dupes: number[][] = [];
  for (const [k, g] of groups) {
    if (g.length < 2) continue;
    dupes.push(g);
    const split = opts.numberDupes === true || (opts.numberDupes !== false && opts.numberDupes.has(k));
    const base = final[g[0] as number] as string;
    g.slice(1).forEach((i, n) => {
      final[i] = split ? `${base} (${n + 2})` : "";
    });
  }
  return { names: final.filter(Boolean), final, dupes, cased, invisibles };
}

/** "ana@example.org" → "a•••@example.org": alcanza para distinguir a dos Anas. */
export function maskEmail(email: string): string {
  const [user, domain] = email.trim().split("@");
  if (!user || !domain) return "";
  return `${user.charAt(0)}•••@${domain}`;
}

/**
 * Dos personas con el mismo nombre suelen tener el mismo correo enmascarado:
 * "diego.rojas@example.com" y "drojas@example.com" quedan los dos en
 * "d•••@example.com", y en la ventana parecían la misma persona (QA, 16 de
 * octubre de 2026). Para cada fila repetida cuyo correo enmascarado es igual
 * al de la primera de su grupo, dice si el correo completo es el mismo o es
 * otro. Se compara en el navegador y del correo no se muestra nada más.
 *
 * No decide nada: una persona puede inscribirse con dos correos, y una
 * familia puede compartir uno. Lo decide quien organiza.
 */
export function mailNotes(t: Table, emailCol: number, dupes: readonly number[][]): Map<number, "same" | "other"> {
  const out = new Map<number, "same" | "other">();
  if (emailCol < 0) return out;
  const mail = (i: number): string => cell(t.rows[i] ?? [], emailCol).toLowerCase();
  for (const g of dupes) {
    const first = mail(g[0] as number);
    const mask = maskEmail(first);
    if (!mask) continue;
    for (const i of g.slice(1)) {
      if (maskEmail(mail(i)) === mask) out.set(i, mail(i) === first ? "same" : "other");
    }
  }
  return out;
}

/* ------------------------------------------------ cómo empieza la ventana */

/** Lo que `buildList` necesita saber de la ventana. Rearmar un comprobante (`rebuild.ts`) arma la lista igual. */
export const listOpts = (s: ImportState): { fixCase: boolean; numberDupes: ReadonlySet<string> } => ({
  fixCase: s.fixCase,
  numberDupes: new Set(s.distinct),
});

/**
 * El estado inicial de un archivo recién leído: entran los que fueron, si se sabe. Con `atajo`, los que deja ese atajo de
 * quiénes entran, como si se lo hubiera elegido: así Rearmar prueba cada uno.
 */
export function initialState(table: Table, fileName: string, atajo?: Preset): ImportState {
  const first = atajo ?? (presets(table)[0] as Preset);
  const entra = (r: string[], i: number): boolean => !table.aparte?.has(i) && (!first.filter || rowPasses(r, first.filter));
  return {
    table,
    fileName,
    nameCol: table.suggested,
    picked: table.rows.map(entra),
    mode: first.id,
    filter: first.filter,
    hand: 0,
    // Lo que se pegó como texto entra como se escribió, igual que en el cuadro. El arreglo se ofrece, apagado.
    fixCase: !table.suelta,
    distinct: [],
  };
}
