import { nameKey, type Table } from "../../../src/ui/csv";
import { personKey } from "../../sdk/src/person";

/**
 * Qué columnas de una planilla dicen el nombre, y cuáles el apellido.
 *
 * El lector del sitio junta "Nombre" y "Apellido", y lo que no reconoce se ve en pantalla antes de sellar. Acá no lo ve nadie: con
 * "Name" y "Surname" se sellaban los nombres de pila solos. Entonces se juntan, y si las filas no dejan claro cómo, se pregunta.
 */

type Role = "first" | "last" | "full";

const FIRST = new Set(["nombre", "nombres", "forename", "forenames", "firstname", "givenname", "first", "given"]);
const LAST = new Set(["apellido", "apellidos", "paterno", "materno", "surname", "surnames", "lastname", "familyname", "last", "family"]);
/** Lo que acompaña a esas palabras en un encabezado. Con cualquier otra no se reconoce: podría ser el nombre de alguien. */
const WITH_THEM = new Set([
  ..."name names full complete completo completos primer primero segundo 1er 2do ap s y e and o or de del la el los las your tu su pila 1st second 2nd participante participantes asistente asistentes invitado invitada persona alumno alumna estudiante participant attendee guest person student 1 2".split(" "),
]);

const wordsIn = (header: string): string[] =>
  nameKey(header.replace(/([a-z])([A-Z\d])/g, "$1 $2"))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join(" ")
    .replace(/\bsur name/g, "surname")
    .split(" ");

/** El nombre del medio: no es el nombre, y tampoco se lo puede dejar afuera sin decirlo. */
const MIDDLE = new Set("middle second segundo 2nd 2do other otro otros third tercer tercero 3rd 3er".split(" "));

/**
 * Si una columna dice una parte del nombre de la persona, también una que no se sabe juntar: "Middle Name", "Apellido de soltera". Una
 * de otra cosa, como "Nombre de la empresa" o "Last login", no.
 */
export function saysName(header: string): boolean {
  const words = wordsIn(header);
  if (words.some((w) => /^(?:apellido|surname|paterno|materno|lastname|familyname)/.test(w))) return true;
  return words.some((w) => FIRST.has(w) || LAST.has(w) || w === "name" || w === "names") && words.every((w) => FIRST.has(w) || LAST.has(w) || WITH_THEM.has(w) || MIDDLE.has(w));
}

/** Lo que numera a quien se anota en un evento, o a su compra. */
const SIGN_UP = new Set("folio folios ticket tickets boleto boletos entrada entradas inscripcion inscripciones orden order".split(" "));
const WITH_SIGN_UP = new Set("n o no nro num nr numero number id code codigo de del la el of the evento event compra purchase".split(" "));

/**
 * Si una columna es la del número de inscripción, que cada evento vuelve a empezar. El de socio, la matrícula o el celular también pueden ir
 * uno detrás del otro, y son de la persona en cualquier archivo. "Registro" no alcanza: en muchos lados es el número de un estudiante o de
 * un profesional. Ante la duda es de la persona, y se pregunta de más.
 */
export function numbersSignUps(header: string): boolean {
  const words = wordsIn(header);
  return words.some((w) => SIGN_UP.has(w)) && words.every((w) => SIGN_UP.has(w) || WITH_SIGN_UP.has(w));
}

/** Lo que dice un encabezado conocido, o nada. */
export function roleOf(header: string): Role | undefined {
  const words = wordsIn(header);
  if (!words.every((w) => FIRST.has(w) || LAST.has(w) || WITH_THEM.has(w))) return undefined;
  const last = words.some((w) => LAST.has(w));
  const first = words.some((w) => FIRST.has(w));
  const name = words.some((w) => w === "name" || w === "names");
  const whole = words.some((w) => w === "full" || w.startsWith("complet"));
  // "First surname" es el primero de dos apellidos, y "First and last name", el nombre entero.
  const given = words.some((w, i) => FIRST.has(w) && !/^surname/.test(words[i + 1] ?? ""));
  if (last && (given || (name && words.some((w) => w === "y" || w === "and")))) return "full";
  if (last) return "last";
  if (words.some((w) => MIDDLE.has(w))) return undefined;
  if (whole && (first || name)) return "full";
  return first ? "first" : name ? "full" : undefined;
}

/** Los encabezados que el lector no reconoció, como "first_name" y "last_name" solos, y quedaron de primera persona. */
export function withHeaders(t: Table): Table {
  const [top, ...rest] = t.rows;
  if (t.headerDetected || !top || !rest.length) return t;
  const cells = top.slice(0, t.unida ?? t.columns.length);
  const roles = cells.map(roleOf);
  if (!roles.includes("last") || !(roles.includes("first") || roles.includes("full"))) return t;
  return { columns: cells.map((c, i) => c.trim() || `Columna ${i + 1}`), rows: rest.map((r) => r.slice(0, cells.length)), headerDetected: true, suggested: Math.max(0, roles.findIndex((r) => r !== "last" && r !== undefined)), skipped: t.skipped };
}

const wordsOf = (text: string): string[] => text.split(/\s+/).map(personKey).filter(Boolean);

/** Si un nombre ya trae todas las palabras de esa celda. */
export function brings(name: string, cell: string): boolean {
  const words = wordsOf(name);
  return wordsOf(cell).every((w) => words.includes(w));
}

/** Si un nombre ya trae ese apellido, y no es solo el apellido. */
const hasSurname = (name: string, surname: string): boolean => wordsOf(name).length > wordsOf(surname).length && brings(name, surname);

export interface Joined {
  readonly table: Table;
  /** Las filas donde la columna del nombre no trae el apellido que está en la otra, cuando en las demás sí. */
  readonly unsure: readonly number[];
  /** Si no se puede elegir sin preguntar. */
  readonly ask: boolean;
}

/** La tabla con el nombre y el apellido juntos al final, si vienen separados. */
export function joinNames(given: Table): Joined {
  const none = { table: given, unsure: [], ask: false };
  if (!given.headerDetected) return none;
  const own = given.unida ?? given.columns.length;
  const t: Table = { columns: given.columns.slice(0, own), rows: given.rows.map((r) => r.slice(0, own)), headerDetected: true, suggested: given.suggested, skipped: given.skipped };
  const cell = (r: readonly string[], i: number): string => (r[i] ?? "").trim();
  // Una columna sin nada escrito no es la del nombre de nadie.
  const roles = t.columns.map((c, i) => (t.rows.some((r) => cell(r, i)) ? roleOf(c) : undefined));
  const last = roles.flatMap((r, i) => (r === "last" ? [i] : []));
  const first = roles.indexOf("first");
  const full = roles.indexOf("full");
  const at = full >= 0 ? full : first >= 0 ? first : t.suggested;
  if (!last.length || last.includes(at)) return full >= 0 && !given.unida ? { ...none, table: { ...given, suggested: full } } : none;
  const both = t.rows.flatMap((r, i) => (cell(r, at) && last.some((c) => cell(r, c)) ? [i] : []));
  const without = both.filter((i) => !last.some((c) => cell(t.rows[i] as string[], c) && hasSurname(cell(t.rows[i] as string[], at), cell(t.rows[i] as string[], c))));
  if (!both.length) return { ...none, table: { ...t, suggested: at } };
  // Con el encabezado del nombre de pila, que en unas pocas filas traiga el apellido es que se llaman parecido: "Rosa Cruz" y "Cruz".
  const apart = without.length === both.length || (at === first && without.length * 2 > both.length);
  const parts = [first >= 0 ? first : at, ...last];
  const joined: Table = {
    ...t,
    columns: [...t.columns, parts.map((c) => t.columns[c]).join(" + ")],
    rows: t.rows.map((r) => [...r, parts.map((c) => cell(r, c)).filter(Boolean).join(" ")]),
    unida: own,
    suggested: apart ? own : at,
  };
  // Con las tres columnas, como las de un evento, la del nombre entero es la que la persona escribió: alcanza con avisar.
  return { table: joined, unsure: apart ? [] : without, ask: !apart && without.length > 0 && !(full >= 0 && first >= 0 && without.length * 2 < both.length) };
}
