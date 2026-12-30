/**
 * Lectura de CSV, antes de la lista canónica.
 *
 * Importa: esto **no** toca `src/protocol/canonical.ts`. El paso 2 del
 * protocolo ("tomar el texto antes de la primera coma") es normativo y tiene
 * vectores compartidos con el contrato en Rust. Cambiarlo rompería el
 * determinismo entre las dos implementaciones.
 *
 * Lo que hace esta capa es traducir: toma el archivo que exportó Luma, Meetup,
 * Eventbrite o una hoja de cálculo, deja elegir qué columna tiene los nombres,
 * y entrega texto plano de un nombre por línea. Recién ahí entra el protocolo.
 *
 * Sin esto, un export real se rompía de dos formas: la primera columna suele
 * ser un identificador de orden, y un nombre como "Rojas, Mateo" se partía
 * en la coma.
 */

import { pareceNombre } from "../comas";
import { stripInvisibles, withoutInvisibles } from "../invisibles";

export interface Table {
  /** Nombres de las columnas, o `Columna 1`, `Columna 2`… si no hay cabecera. */
  columns: string[];
  /** Filas de datos, ya sin la cabecera. */
  rows: string[][];
  headerDetected: boolean;
  /** Índice de la columna que probablemente tenga los nombres. */
  suggested: number;
  /**
   * Las líneas del archivo (desde 1) con filas que no se pudieron leer: más
   * celdas que columnas y ninguna forma segura de arreglarlas. No entran, y
   * la ventana dice cuántas son y dónde están.
   */
  skipped: number[];
  /**
   * La columna que no está en el archivo y une el nombre y el apellido, si la
   * planilla los trae separados (`unirNombreYApellido`). Va al final; no es un
   * filtro ni cuenta como columna del archivo.
   */
  unida?: number;
  /** Las columnas que junta `unida` cuando el archivo no trae encabezado: la ventana dice cuáles son. */
  partes?: readonly number[];
  /** No vino de una planilla: es lo que se entendió de un chat o de un texto cualquiera (`lista-pegada.ts`). Una sola columna. */
  suelta?: "chat" | "texto";
  /** Las filas que no se dan por buenas y por qué: la ventana las muestra al final, sin marcar. */
  aparte?: ReadonlyMap<number, Motivo>;
  /** En cada fila, un equipo y su gente («Equipo rojo: Ana, Beto»): la ventana pregunta entre quiénes se sortea. */
  equipos?: boolean;
  /** La tabla de la que salió, si se eligió que cada celda es una persona: para poder volver. */
  columnas?: Table;
}

/** Por qué algo que se pegó queda aparte: no parece un nombre, es un teléfono o un correo, solo escribió en el chat, lo decía un mensaje, estaba en una copia anterior de la lista, o en otra lista, es el nombre de un equipo, no va, o es a quien se mandó el correo. */
export type Motivo = "frase" | "telefono" | "correo" | "autor" | "mensaje" | "anterior" | "otraLista" | "equipo" | "noVa" | "destinatario";

/** Separadores que usan las herramientas más comunes, en orden de probabilidad. */
const DELIMITERS = [",", ";", "\t"] as const;

/** Cabeceras que suelen contener el nombre de la persona, en varios idiomas. */
const NAME_HINTS = [
  "name", "full name", "attendee name", "guest name", "display name",
  "nombre", "nombre completo", "nombres", "participante", "asistente", "invitado",
  "first name", "nome", "nom",
];

/** Cabeceras que nunca son el nombre, aunque queden primeras. */
const NOT_NAME = ["id", "order", "ticket", "email", "correo", "mail", "phone", "teléfono", "telefono", "date", "fecha", "status", "estado", "amount", "monto", "url", "código", "codigo"];

/** Una celda de encabezado, para comparar: sin tildes, mayúsculas, comillas ni dos puntos. */
const headerKey = (s: string): string => nameKey(s.replace(/\uFEFF/g, "")).replace(/^["'\s]+|["'\s:*]+$/g, "");

/**
 * Lo que dice una primera fila que es encabezado y no una persona: las pistas
 * de arriba y otras formas que se ven en planillas hechas a mano. Sin esto,
 * "Participantes" o "Nombres y apellidos" entraban al sorteo como una persona
 * más. Van solo palabras que nunca son el dato de una celda: "Guest" o
 * "Attendee" pueden ser el tipo de entrada de alguien, y no están.
 */
const HEADERS = new Set(
  [
    ...NAME_HINTS, ...NOT_NAME,
    "names", "nombre y apellido", "nombre y apellidos", "nombres y apellidos", "apellidos y nombres",
    "apellido", "apellidos", "last name", "surname", "participantes", "asistentes", "invitados", "invitadas",
    "participants", "attendees", "guests", "e-mail", "email address", "correo electrónico",
  ].map(headerKey),
);

/** Palabras que, en la primera línea de una lista suelta, dicen que es el encabezado. */
const HEADER_WORDS = new Set([
  "nombre", "nombres", "name", "names", "apellido", "apellidos",
  "participante", "participantes", "participant", "participants",
  "asistente", "asistentes", "attendee", "attendees",
]);

/** Los que también se escriben al lado de un nombre («Ana, estudiante»): son el encabezado solo si van enteros, encima de dos nombres o más. */
const ENCIMA = new Set(["nome completo", "alumno", "alumna", "estudiante", "student", "persona"]);

/** ¿Es, entero, el nombre de una columna conocida? */
export const isHeaderCell = (c: string): boolean => HEADERS.has(headerKey(c));

/**
 * ¿Este texto es una tabla y no una lista de nombres?
 *
 * Con una sola columna no hay nada que elegir, así que se trata como lista
 * suelta y el flujo de siempre alcanza.
 */
export function looksTabular(text: string): boolean {
  const table = parseTable(text);
  return table !== null && table.columns.length > 1;
}

/**
 * Lee el texto como tabla. Devuelve `null` si no hay nada escrito.
 *
 * Una fila con otro ancho ya no descarta la tabla entera: hasta el QA del 16
 * de octubre de 2026, una sola coma sin comillas ("Rojas, Mateo" escrito a
 * mano) hacía que el archivo entrara como texto suelto, con el encabezado de
 * participante y los nombres cortados en la coma. Ahora el ancho lo da el
 * encabezado (o el de la mayoría de las filas), una fila corta se completa con
 * celdas vacías, que es lo que hace cualquier planilla, y una larga se arregla
 * si hay una sola forma segura de hacerlo. Si no, se salta y queda anotada.
 */
export function parseTable(text: string): Table | null {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!clean.trim()) return null;

  const delimiter = pickDelimiter(clean);
  const grid = parseRows(clean, delimiter).filter(filled);
  const first = grid[0];
  if (!first) return null;

  const width = expectedWidth(grid);
  const headerDetected = first.cells.length === width && looksLikeHeader(first.cells, grid.slice(1).map((r) => r.cells));
  const data = headerDetected ? grid.slice(1) : grid;
  const kinds = columnKinds(data, width, headerDetected ? nameHintColumn(first.cells) : -1);

  const rows: string[][] = [];
  const skipped: number[] = [];
  for (const r of data) {
    if (r.cells.length === width) rows.push(r.cells);
    // La que no escribió las celdas vacías del final.
    else if (r.cells.length < width) rows.push([...r.cells, ...new Array<string>(width - r.cells.length).fill("")]);
    else {
      const mended = mend(r.cells, width, kinds, delimiter);
      if (mended) rows.push(mended);
      else skipped.push(r.line);
    }
  }

  const columns = Array.from({ length: width }, (_, i) =>
    (headerDetected ? first.cells[i]?.trim() : "") || `Columna ${i + 1}`);
  const table: Table = { columns, rows, headerDetected, suggested: suggestColumn(columns, rows, headerDetected), skipped };
  return headerDetected ? unirNombreYApellido(table) : unirDosDeNombres(table);
}

/** Encabezados del nombre de pila, del apellido y del nombre completo, como los compara `headerKey`. */
const FIRST_NAME = new Set(["nombre", "nombres", "primer nombre", "first name", "first_name", "firstname", "given name"].map(headerKey));
const LAST_NAME = new Set(
  ["apellido", "apellidos", "apellido paterno", "apellido materno", "primer apellido", "segundo apellido", "last name", "last_name", "lastname", "surname", "family name"].map(headerKey),
);
const FULL_NAME = new Set(
  ["name", "full name", "full_name", "nombre completo", "nombre y apellido", "nombre y apellidos", "nombres y apellidos", "apellidos y nombres", "display name", "attendee name", "guest name"].map(headerKey),
);

/**
 * Una planilla con "Nombre" y "Apellido" en columnas separadas (la de Google
 * Forms de una clase o un taller) entraba solo con el nombre: el importador
 * elegía "Nombre" y no había forma de juntarlas, y en una clase con tres Anas
 * el cartel decía "Ana" (buscador de detalles, D10). Se agrega al final una
 * columna que las une con un espacio ("Ana Quispe"), también con el apellido
 * paterno y el materno, y se la propone primero. Se llama como las del archivo,
 * unidas con "+" ("Nombre + Apellido"): se entiende en cualquier idioma.
 *
 * Solo si no hay una columna de nombre completo (Luma trae "name" además de
 * first_name y last_name, y lo de Luma no cambia) y si al menos una fila
 * tiene las dos partes. La lista canónica no se toca: esto arma el texto de un
 * nombre por línea, como cualquier otra columna.
 */
export function unirNombreYApellido(table: Table): Table {
  const keys = table.columns.map(headerKey);
  if (keys.some((k) => FULL_NAME.has(k))) return table;
  const nombre = keys.findIndex((k) => FIRST_NAME.has(k));
  const apellidos = keys.flatMap((k, i) => (LAST_NAME.has(k) ? [i] : []));
  if (nombre < 0 || !apellidos.length) return table;
  const partes = [nombre, ...apellidos];
  const unir = (r: readonly string[]): string => partes.map((c) => (r[c] ?? "").trim()).filter(Boolean).join(" ");
  const completas = table.rows.some((r) => (r[nombre] ?? "").trim() && apellidos.some((c) => (r[c] ?? "").trim()));
  if (!completas) return table;
  const unida = table.columns.length;
  return {
    ...table,
    columns: [...table.columns, partes.map((c) => table.columns[c]).join(" + ")],
    rows: table.rows.map((r) => [...r, unir(r)]),
    suggested: unida,
    unida,
  };
}

/** «de la Cruz», «del Carmen», «van Dyck»: en una columna de apellidos también son apellidos. «La Paz» y «El Alto», no. */
const CON_PARTICULA = /^(?:de la|de las|de los|del|de|van der|van|von)\s+(?=\p{L})/iu;

/**
 * Un padrón sin encabezado, con el apellido en una columna y el nombre en la otra: la ventana proponía una sola y se
 * perdía la otra mitad. Si hay exactamente dos columnas que se leen como nombres (`pareceNombre`), se agrega al final una
 * que las une en el orden del archivo. La segunda también puede ser un estado o un grupo, y eso no se adivina: la ventana
 * pregunta si van juntas (`importer.ts`). Con tres columnas así no se ofrece.
 */
function unirDosDeNombres(table: Table): Table {
  const deNombres = table.columns.flatMap((_, c) => {
    const valores = table.rows.map((r) => stripInvisibles(r[c] ?? "").trim()).filter(Boolean);
    const nombres = valores.filter((v) => pareceNombre(v) || pareceNombre(v.replace(CON_PARTICULA, ""))).length;
    return valores.length && valores.length * 2 >= table.rows.length && nombres >= valores.length * 0.8 ? [c] : [];
  });
  const [a, b] = deNombres;
  if (table.rows.length < 2 || deNombres.length !== 2 || a === undefined || b === undefined) return table;
  const unida = table.columns.length;
  return {
    ...table,
    columns: [...table.columns, `${table.columns[a]} + ${table.columns[b]}`],
    rows: table.rows.map((r) => [...r, [r[a], r[b]].map((v) => (v ?? "").trim()).filter(Boolean).join(" ")]),
    unida,
    partes: [a, b],
  };
}

/** Una columna, como texto de una entrada por línea, listo para el protocolo. */
export function columnToText(table: Table, index: number): string {
  return table.rows
    .map((r) => (r[index] ?? "").trim())
    // Las comas dentro de un nombre se cambian por un espacio: el protocolo
    // corta en la primera coma, así que dejarlas perdería medio nombre.
    .map((v) => v.replace(/,/g, " ").replace(/\s+/g, " ").trim())
    .filter((v) => v !== "")
    .join("\n");
}

/**
 * Una celda de nombre, limpia: sin los caracteres que no se ven, sin comas
 * (el protocolo corta ahí) ni espacios de más.
 */
export function cleanName(raw: string): string {
  return stripInvisibles(raw).replace(/,/g, " ").replace(/\s+/g, " ").trim();
}

/** Para comparar nombres: sin invisibles, sin tildes, sin mayúsculas, sin espacios de más. */
export function nameKey(name: string): string {
  return withoutInvisibles(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------ el archivo, antes de la tabla */

/** Firmas de archivos que no son texto: zip (xlsx, ods), Office viejo (xls) y PDF. */
const BINARY = [
  [0x50, 0x4b, 0x03, 0x04],
  [0xd0, 0xcf, 0x11, 0xe0],
  [0x25, 0x50, 0x44, 0x46],
];

/**
 * El texto de un archivo, en la codificación que traiga.
 *
 * Excel en Windows guarda el CSV en ANSI (Windows-1252) salvo que se elija
 * "CSV UTF-8", y leerlo como UTF-8 dejaba "Mar�a" en vez de "María" (QA, 16
 * de octubre de 2026). Con la marca del principio (BOM) no hay que adivinar:
 * UTF-8, o UTF-16, que es lo que guarda Excel como "Texto Unicode". Sin marca,
 * UTF-16 se reconoce por los ceros. Si no, es UTF-8 solo si es UTF-8 válido,
 * y si no, Windows-1252, que para el castellano tiene las mismas tildes y
 * eñes que Latin-1. Los finales de línea quedan en `\n`: Excel en Mac
 * separaba las filas con un retorno de carro solo.
 *
 * Devuelve `null` si no es texto: una planilla de Excel o un PDF soltados
 * sobre la sección llenaban la lista de basura.
 */
export function decodeText(bytes: Uint8Array): string | null {
  const b = bytes;
  const decode = (encoding: string, from = 0): string => new TextDecoder(encoding).decode(b.subarray(from));
  let text: string;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) text = decode("utf-8", 3);
  else if (b[0] === 0xff && b[1] === 0xfe) text = decode("utf-16le", 2);
  else if (b[0] === 0xfe && b[1] === 0xff) text = decode("utf-16be", 2);
  else if (BINARY.some((sig) => sig.every((x, i) => b[i] === x))) return null;
  else {
    const wide = utf16Order(b);
    if (wide) text = decode(wide);
    // Un cero que no es de UTF-16 es de un archivo binario.
    else if (b.includes(0)) return null;
    else {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(b);
      } catch {
        text = windows1252(b);
      }
    }
  }
  return text.replace(/\r\n?/g, "\n");
}

/**
 * Windows-1252 se parece a Latin-1 salvo de 0x80 a 0x9F, donde trae el euro,
 * las comillas tipográficas y la raya que pone Excel. Va a mano porque
 * `TextDecoder("windows-1252")` en Node lo lee como Latin-1, y las pruebas
 * tienen que decodificar lo mismo que el navegador.
 */
const CP1252 = [
  0x20ac, 0x81, 0x201a, 0x192, 0x201e, 0x2026, 0x2020, 0x2021, 0x2c6, 0x2030, 0x160, 0x2039, 0x152, 0x8d, 0x17d, 0x8f,
  0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x2dc, 0x2122, 0x161, 0x203a, 0x153, 0x9d, 0x17e, 0x178,
];

function windows1252(b: Uint8Array): string {
  const codes = Array.from(b, (x) => (x >= 0x80 && x < 0xa0 ? (CP1252[x - 0x80] as number) : x));
  let s = "";
  for (let i = 0; i < codes.length; i += 8192) s += String.fromCharCode(...codes.slice(i, i + 8192));
  return s;
}

/** UTF-16 sin BOM: en texto latino, uno de cada dos bytes es cero. */
function utf16Order(b: Uint8Array): "utf-16le" | "utf-16be" | null {
  const n = Math.min(b.length, 4096) & ~1;
  if (n < 4) return null;
  let even = 0;
  let odd = 0;
  for (let i = 0; i < n; i += 2) {
    if (b[i] === 0) even++;
    if (b[i + 1] === 0) odd++;
  }
  const pairs = n / 2;
  if (odd > pairs * 0.6 && even < pairs * 0.1) return "utf-16le";
  if (even > pairs * 0.6 && odd < pairs * 0.1) return "utf-16be";
  return null;
}

/**
 * Una lista suelta, de un nombre por línea, que trae arriba el encabezado de
 * su columna: "Nombre", "Participantes", "Nombres y apellidos". Sin esto el
 * encabezado entraba al sorteo como una persona más (QA, 16 de octubre de
 * 2026). Devuelve la lista sin esa línea y lo que decía, o la lista como
 * estaba y `null` si la primera línea es un nombre.
 */
export function dropListHeader(text: string): { text: string; header: string | null } {
  const lines = text.split(/\r\n?|\n/);
  const at = lines.findIndex((l) => l.trim() !== "");
  const first = lines[at];
  if (first === undefined || !(esEncabezado(first) || (ENCIMA.has(headerKey(first)) && lines.slice(at + 1).filter((l) => pareceNombre(l)).length > 1))) return { text, header: null };
  const header = first.replace(/\uFEFF/g, "").trim().replace(/^"(.*)"$/, "$1").trim();
  return { text: lines.slice(at + 1).join("\n"), header };
}

/** Las filas que son de alguien: sin la del total ni el título. */
const deAlguien = (t: Table): string[][] => t.rows.filter((_, i) => !t.aparte?.has(i));

/**
 * ¿Esta tabla es una de nombre y cuántas veces, plausible? Dos columnas, nada que se haya tenido que saltear y en la segunda
 * solo enteros de 1 en adelante. Puede ser cuántas participaciones tiene cada persona (o la edad, o la mesa: por eso
 * entra al cuadro como Nombre, n y la pregunta de debajo del cuadro decide).
 */
function tablaDeParticipaciones(t: Table): boolean {
  const filas = deAlguien(t);
  if (t.columns.length !== 2 || t.skipped.length > 0 || filas.length < 2) return false;
  return filas.every((r) => {
    const cuantas = (r[1] ?? "").trim();
    const n = Number(cuantas);
    return (r[0] ?? "").trim().length >= 2 && /^\d+$/.test(cuantas) && n >= 1;
  });
}

/**
 * El texto con que una tabla de nombre y cuántas veces entra al cuadro sin pasar por la ventana de importar (Ana, 3), o `null`
 * si la tabla no es de esas. Lo usan la carga de un archivo (`loadFile`) y Rearmar un comprobante (`rebuild.ts`), que
 * tiene que volver a armar la lista por el mismo camino.
 */
export function textoDeParticipaciones(t: Table): string | null {
  if (!tablaDeParticipaciones(t)) return null;
  return deAlguien(t).map((r) => `${cleanName(r[0] ?? "")}, ${(r[1] ?? "").trim()}`).join("\n");
}

/**
 * El número o la viñeta con que empieza una línea de una lista para anotarse:
 * "1. ", "1.-", "1)", "(1)", "1º", "1 ", "1️⃣", "🔟", "• ", "- ". Un guion o
 * un asterisco cuentan solo con un espacio después: "*Ana*" es negrita de
 * WhatsApp, no una viñeta. Una hora tampoco es un número de lista: "10:30".
 */
const MARCA = /^\s*(?![([]?\d{1,2}:\d{2}(?!\d))(?:[([]?\d{1,3}\s*[.)\]:\-–—º°]{1,2}\s*|\d{1,3}\s+|(?:\d️?⃣)+\s*|\u{1F51F}\s*|[•·▪◦‣⁃●■►▸➤]\s*|[-*–—]\s+)/u;

/** Cómo se reconocía hasta el 25 de diciembre de 2026: «10:30 - Ana» quedaba en «30 - Ana». La usa Rearmar, para los sorteos de entonces. */
export const MARCA_DE_ANTES = /^\s*(?:[([]?\d{1,3}\s*[.)\]:\-–—º°]{1,2}\s*|\d{1,3}\s+|(?:\d️?⃣)+\s*|\u{1F51F}\s*|[•·▪◦‣⁃●■►▸➤]\s*|[-*–—]\s+)/u;

/** ¿Empieza con un número de lista o una viñeta? */
export const empiezaNumerada = (renglon: string): boolean => MARCA.test(renglon);

/**
 * Una lista copiada de un grupo de WhatsApp suele venir numerada ("1. Ana
 * Quispe", "2. Luis Mamani"), y el número entraba al nombre: salía en el
 * estadio y en el cartel, y escondía los repetidos, porque "1. Ana Quispe" y
 * "9. Ana Quispe" son dos nombres distintos para la lista canónica: la misma
 * persona con dos chances (buscador de detalles, D09).
 *
 * Saca el número o la viñeta del principio de cada línea, pero solo si la
 * mayoría de las líneas con algo escrito lo traen (y al menos dos): un nombre
 * que de verdad empieza con un número no se toca en una lista que no está
 * numerada. Una línea que era solo el número (un lugar libre de la lista,
 * "5.") queda vacía y no entra. Devuelve el texto, en cuántas líneas se sacó
 * algo, la primera con nombre antes y después (para el aviso) y las líneas sin
 * número, que en una lista numerada suelen ser el título ("*Sorteo del
 * meetup* 🎁").
 *
 * Como `dropListHeader`, pasa antes de que el texto llegue al cuadro: la lista
 * canónica y el sello no cambian (docs/protocolo.md §1).
 */
export function quitarNumeracion(text: string, marca: RegExp = MARCA): { text: string; lineas: number; antes: string; despues: string; sueltas: string[] } {
  const lines = text.split(/\r\n?|\n/);
  const llenas = lines.filter((l) => l.trim() !== "");
  const marcadas = llenas.filter((l) => marca.test(l));
  // Solo números, del 1 al 100 por ejemplo, con un espacio al final: no es la numeración de nadie, son los participantes.
  if (llenas.every((l) => /^\s*\d+\s*$/.test(l))) return { text, lineas: 0, antes: "", despues: "", sueltas: [] };
  if (marcadas.length < 2 || marcadas.length * 2 <= llenas.length) return { text, lineas: 0, antes: "", despues: "", sueltas: [] };
  const sin = (l: string): string => l.replace(marca, "").trim();
  const primera = marcadas.find((l) => sin(l) !== "") ?? "";
  return {
    text: lines.map((l) => (marca.test(l) ? sin(l) : l)).join("\n"),
    lineas: marcadas.length,
    antes: primera.trim(),
    despues: sin(primera),
    sueltas: llenas.filter((l) => !marca.test(l)).map((l) => l.trim()),
  };
}

/**
 * Cuántas líneas repiten, escrito exactamente igual, un nombre que ya estaba
 * más arriba. La lista canónica las deja entrar una sola vez sin decir nada
 * (docs/protocolo.md §1: lo de antes de la primera coma, sin espacios en las
 * puntas, de dos caracteres o más); esto cuenta cuántas fueron, para decirlo.
 */
export function igualesQuitados(text: string): number {
  const vistos = new Set<string>();
  let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    const name = (raw.split(",")[0] ?? "").trim();
    if (name.length < 2) continue;
    if (vistos.has(name)) n++;
    else vistos.add(name);
  }
  return n;
}

/**
 * ¿Esta línea es el encabezado de una columna de nombres? Lo es si dice
 * exactamente uno de los encabezados conocidos o, en pocas palabras y sin
 * números, nombra la columna ("Nombre del participante"). Con un número no:
 * "Participante 1" es un nombre de prueba, no un encabezado.
 */
export function esEncabezado(line: string): boolean {
  const k = headerKey(line);
  if (!k || /\d/.test(k)) return false;
  if (HEADERS.has(k)) return true;
  const words = k.split(/[^\p{L}]+/u).filter(Boolean);
  return words.length <= 6 && words.some((w) => HEADER_WORDS.has(w));
}

/**
 * El separador que mejor parte el texto en columnas: el que deja más filas
 * del mismo ancho y, entre esos, el que da más columnas. Que una fila tenga
 * otro ancho ya no lo descarta. Sin separador que dé más de una columna,
 * sigue siendo una lista de nombres, y la coma es tan buena como cualquiera.
 */
function pickDelimiter(text: string): string {
  let best: { d: string; width: number; fit: number } | null = null;
  for (const d of DELIMITERS) {
    const rows = parseRows(text, d).filter(filled);
    const width = expectedWidth(rows);
    if (width < 2) continue;
    const fit = rows.filter((r) => r.cells.length === width).length / rows.length;
    if (!best || fit > best.fit || (fit === best.fit && width > best.width)) best = { d, width, fit };
  }
  return best?.d ?? ",";
}

/** Una fila del archivo, con la línea donde empieza (desde 1) para poder decir cuál falló. */
interface Row {
  cells: string[];
  line: number;
}

const filled = (r: Row): boolean => r.cells.some((c) => c.trim() !== "");

/**
 * Parser de CSV según RFC 4180: campos entre comillas pueden tener el
 * separador adentro, y `""` es una comilla literal.
 *
 * Una comilla que abre y nunca cierra se tragaba el resto del archivo en una
 * sola celda: se vuelve a leer tomándola como una comilla suelta.
 */
function parseRows(text: string, delimiter: string): Row[] {
  const rows: Row[] = [];
  let cells: string[] = [];
  let field = "";
  let quoted = false;
  let quoteAt = -1;
  let line = 1;
  let start = 1;

  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (c === "\n") line++;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (c === '"' && field.trim() === "") {
      quoted = true;
      quoteAt = i;
      field = "";
    } else if (c === delimiter) {
      cells.push(field);
      field = "";
    } else if (c === "\n") {
      cells.push(field);
      rows.push({ cells, line: start });
      cells = [];
      field = "";
      start = line;
    } else if (c !== "\r") {
      field += c;
    }
  }
  if (quoted) return parseRows(text.slice(0, quoteAt) + text.slice(quoteAt + 1), delimiter);
  cells.push(field);
  rows.push({ cells, line: start });
  return rows;
}

/**
 * Cuántas columnas tiene la tabla: las del encabezado, si la primera fila lo
 * es, y si no, el ancho de la mayoría de las filas. Con empate, el menor: ante
 * la duda, menos columnas, que se parece más a una lista de nombres.
 */
function expectedWidth(rows: readonly Row[]): number {
  const first = rows[0]?.cells ?? [];
  if (first.length > 1 && first.some(isHeaderCell)) return first.length;
  const seen = new Map<number, number>();
  for (const r of rows) seen.set(r.cells.length, (seen.get(r.cells.length) ?? 0) + 1);
  let width = 0;
  let most = 0;
  for (const [w, n] of seen) {
    if (n > most || (n === most && w < width)) {
      width = w;
      most = n;
    }
  }
  return width;
}

/**
 * Lo que suele tener cada columna, mirando las filas sanas: nada, correos,
 * palabras sueltas sin espacios (códigos, fechas, estados) o texto libre.
 */
type Kind = "empty" | "email" | "token" | "free";
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const TOKEN = /^[^\s,;]+$/;

function kindOf(values: readonly string[]): Kind {
  const vals = values.map((v) => v.trim()).filter(Boolean);
  if (vals.length === 0) return "empty";
  if (vals.every((v) => EMAIL.test(v))) return "email";
  if (vals.every((v) => TOKEN.test(v))) return "token";
  return "free";
}

/** ¿Este valor puede ir en una columna de esa clase? Vacío puede ir en cualquiera. */
function fits(kind: Kind, value: string): boolean {
  const v = value.trim();
  if (kind === "free" || v === "") return true;
  if (kind === "empty") return false;
  return (kind === "email" ? EMAIL : TOKEN).test(v);
}

/**
 * La clase de cada columna. La de nombres, si el encabezado la nombra, es
 * siempre texto libre aunque las filas sanas tengan nombres de una palabra:
 * es justo donde suele estar la coma sin comillas ("Rojas, Mateo").
 */
function columnKinds(rows: readonly Row[], width: number, names: number): Kind[] {
  const sane = rows.filter((r) => r.cells.length === width);
  return Array.from({ length: width }, (_, c) => (c === names ? "free" : kindOf(sane.map((r) => r.cells[c] ?? ""))));
}

/** La columna que el encabezado llama nombre, sin adivinar por forma. -1 si ninguna. */
function nameHintColumn(header: readonly string[]): number {
  const keys = header.map(headerKey);
  for (const hint of NAME_HINTS) {
    const at = keys.indexOf(headerKey(hint));
    if (at >= 0) return at;
  }
  return -1;
}

/**
 * Una fila con más celdas que columnas casi siempre es una coma sin comillas
 * dentro de un campo. Se prueba juntar las celdas de más en cada columna de
 * texto libre, y se acepta solo si una única forma deja cada columna con lo
 * que suele tener: correos donde hay correos, códigos donde hay códigos. Si
 * hay dos formas posibles (el nombre y la dirección, los dos texto libre), no
 * se adivina: la fila se salta y la ventana lo avisa.
 */
function mend(cells: readonly string[], width: number, kinds: readonly Kind[], delimiter: string): string[] | null {
  const extra = cells.length - width;
  let found: string[] | null = null;
  for (let c = 0; c < width; c++) {
    if (kinds[c] !== "free") continue;
    const row = [...cells.slice(0, c), cells.slice(c, c + extra + 1).join(delimiter), ...cells.slice(c + extra + 1)];
    if (!row.every((v, i) => fits(kinds[i] ?? "free", v))) continue;
    if (found) return null;
    found = row;
  }
  return found;
}

/**
 * La primera fila es cabecera si nombra columnas en vez de contener datos.
 * Un archivo que solo trae el encabezado también: es una tabla sin filas, no
 * una fila con "Nombre" como participante.
 */
function looksLikeHeader(first: string[], rest: string[][]): boolean {
  if (first.some(isHeaderCell)) return true;
  if (rest.length === 0) return false;
  // Si la primera fila no tiene números y las siguientes sí, es cabecera.
  const hasDigits = (r: string[]): boolean => r.some((c) => /\d/.test(c));
  return !hasDigits(first) && rest.slice(0, 3).some(hasDigits);
}

/** Qué columna tiene los nombres: primero por cabecera, si no por forma. */
function suggestColumn(columns: string[], rows: string[][], headerDetected: boolean): number {
  if (headerDetected) {
    const lower = columns.map((c) => c.trim().toLowerCase());
    for (const hint of NAME_HINTS) {
      const exact = lower.indexOf(hint);
      if (exact >= 0) return exact;
    }
    const partial = lower.findIndex(
      (c) => NAME_HINTS.some((h) => c.includes(h)) && !NOT_NAME.some((n) => c === n),
    );
    if (partial >= 0) return partial;
  }
  // Sin pistas: la columna con más texto de aspecto humano y menos repetidos.
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < columns.length; i++) {
    const values = rows.slice(0, 40).map((r) => (r[i] ?? "").trim()).filter(Boolean);
    if (values.length === 0) continue;
    const letters = values.filter((v) => /\p{L}{2,}/u.test(v) && !/@/.test(v)).length / values.length;
    const digits = values.filter((v) => /^\s*[\d.\-/]+\s*$/.test(v)).length / values.length;
    const unique = new Set(values).size / values.length;
    const score = letters * 2 + unique - digits * 3;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
