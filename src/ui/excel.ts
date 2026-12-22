/**
 * Una lista guardada en Excel (`.xlsx`, también la que bajan Hojas de cálculo de Google y LibreOffice), como el texto que
 * leería la herramienta si la persona la hubiera guardado como CSV. Así nadie tiene que saber qué es un CSV para traer su lista.
 *
 * Un `.xlsx` es un zip con archivos XML adentro. Se abre con lo que ya trae el navegador (`DecompressionStream` y `DOMParser`),
 * sin sumar una librería, y nada sale del aparato. Este archivo se baja recién cuando alguien elige uno
 * (`archivo-de-lista.ts`).
 *
 * Se lee la hoja que estaba abierta al guardar, que es la que la persona vio, y si está vacía, la primera visible con algo
 * escrito. Una fecha sale como el número con que Excel la guarda: para armar una lista de personas no cambia nada.
 *
 * Lo que no se puede leer (con clave, de una versión vieja, dañado) tira un error, y quien llama ofrece otra salida.
 */

/** Lo más que se abre de cada parte. Una lista de 100.000 personas ocupa unos 15 MB: más que esto no es una lista. */
const TOPE = 40 * 1024 * 1024;

interface Entrada {
  metodo: number;
  largo: number;
  desde: number;
}

/** El índice del zip, que está al final: nombre de cada archivo y dónde empieza. */
function indiceDelZip(b: Uint8Array): Map<string, Entrada> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let fin = b.length - 22;
  // Después del índice puede venir un comentario de hasta 65.535 bytes.
  const tope = Math.max(0, fin - 0xffff);
  while (fin >= tope && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < tope) throw new Error("no es un zip que se pueda abrir");
  const cuantos = v.getUint16(fin + 10, true);
  let en = v.getUint32(fin + 16, true);
  const indice = new Map<string, Entrada>();
  for (let i = 0; i < cuantos; i++) {
    if (v.getUint32(en, true) !== 0x02014b50) throw new Error("no es un zip que se pueda abrir");
    const nombre = v.getUint16(en + 28, true);
    indice.set(new TextDecoder().decode(b.subarray(en + 46, en + 46 + nombre)), {
      metodo: v.getUint16(en + 10, true),
      largo: v.getUint32(en + 20, true),
      desde: v.getUint32(en + 42, true),
    });
    en += 46 + nombre + v.getUint16(en + 30, true) + v.getUint16(en + 32, true);
  }
  return indice;
}

/** Descomprime sin pasar de `tope`: un archivo chico armado a propósito puede abrirse en gigas. */
async function descomprimir(b: Uint8Array, tope: number): Promise<Uint8Array> {
  const d = new DecompressionStream("deflate-raw");
  const w = d.writable.getWriter();
  // Si está dañado, el error sale al leer.
  void w.write(b.slice()).catch(() => undefined);
  void w.close().catch(() => undefined);
  const r = d.readable.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    total += value.length;
    if (total > tope) {
      void r.cancel().catch(() => undefined);
      throw new Error("es demasiado grande para ser una lista");
    }
    partes.push(value);
  }
  const todo = new Uint8Array(total);
  let en = 0;
  for (const p of partes) {
    todo.set(p, en);
    en += p.length;
  }
  return todo;
}

/** Los elementos con ese nombre, sin mirar el prefijo: cada programa escribe el suyo. */
const todos = (en: Document | Element, nombre: string): Element[] => Array.from(en.getElementsByTagNameNS("*", nombre));

/** Los hijos directos con ese nombre: en una lista larga se pregunta por cada celda, y buscar más adentro la hace esperar. */
const hijos = (de: Element, nombre: string): Element[] => {
  const salida: Element[] = [];
  for (let e = de.firstElementChild; e; e = e.nextElementSibling) if (e.localName === nombre) salida.push(e);
  return salida;
};

/** El texto de una celda o de un texto compartido, sin la guía de pronunciación del japonés. */
const textoDe = (el: Element): string =>
  todos(el, "t")
    .filter((t) => t.parentElement?.localName !== "rPh")
    .map((t) => t.textContent ?? "")
    .join("")
    // Los caracteres que un XML no puede llevar van escritos así.
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

/** Un teléfono largo se puede guardar como 5.9171234567E10. */
function numero(v: string): string {
  const n = Number(v);
  return /e/i.test(v) && Number.isSafeInteger(n) ? String(n) : v;
}

function valorDe(celda: Element, compartidos: readonly string[]): string {
  const tipo = celda.getAttribute("t");
  if (tipo === "inlineStr") return textoDe(celda);
  const v = hijos(celda, "v")[0]?.textContent ?? "";
  if (tipo === "s") return compartidos[Number(v)] ?? "";
  if (tipo === "b") return v === "1" ? "TRUE" : "FALSE";
  if (tipo === "e") return "";
  return tipo === "str" ? v : numero(v);
}

/** Las filas de una hoja con algo escrito, cada una con sus celdas por número de columna. */
function filasDe(hoja: Document, compartidos: readonly string[]): Map<number, string>[] {
  const filas: Map<number, string>[] = [];
  for (const fila of todos(hoja, "sheetData").flatMap((s) => hijos(s, "row"))) {
    const celdas = new Map<number, string>();
    let columna = 0;
    for (const c of hijos(fila, "c")) {
      const letras = /^[A-Z]+/.exec(c.getAttribute("r") ?? "")?.[0];
      columna = letras ? [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) : columna + 1;
      // Un renglón adentro de una celda partiría a la persona en dos.
      const valor = valorDe(c, compartidos).replace(/\s+/g, " ").trim();
      if (valor) celdas.set(columna, valor);
    }
    if (celdas.size) filas.push(celdas);
  }
  return filas;
}

/** Las filas como texto: una columna sola es una lista de nombres, y varias, una tabla separada por tabulaciones. */
function comoTexto(filas: readonly Map<number, string>[]): string {
  const columnas = [...new Set(filas.flatMap((f) => [...f.keys()]))].sort((a, b) => a - b);
  const celda = (s: string): string => (columnas.length > 1 && s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s);
  return filas.map((f) => columnas.map((c) => celda(f.get(c) ?? "")).join("\t")).join("\n");
}

/** El texto de la lista de un `.xlsx`. Vacío si no tiene nada escrito. Tira si no se puede leer. */
export async function textoDeExcel(bytes: Uint8Array, tope = TOPE): Promise<string> {
  const indice = indiceDelZip(bytes);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const xml = async (nombre: string): Promise<Document | null> => {
    const e = indice.get(nombre);
    if (!e) return null;
    const desde = e.desde + 30 + v.getUint16(e.desde + 26, true) + v.getUint16(e.desde + 28, true);
    const crudo = bytes.subarray(desde, desde + e.largo);
    if (e.metodo !== 0 && e.metodo !== 8) throw new Error("no es un zip que se pueda abrir");
    const texto = new TextDecoder().decode(e.metodo === 8 ? await descomprimir(crudo, tope) : crudo);
    // Excel nunca escribe una de estas, y con ella un XML chico se puede volver enorme al leerlo.
    if (/<!(?:DOCTYPE|ENTITY)/i.test(texto)) throw new Error("adentro no tiene lo que guarda Excel");
    const doc = new DOMParser().parseFromString(texto, "application/xml");
    if (todos(doc, "parsererror").length) throw new Error("adentro no tiene lo que guarda Excel");
    return doc;
  };

  const libro = await xml("xl/workbook.xml");
  const enlaces = await xml("xl/_rels/workbook.xml.rels");
  if (!libro || !enlaces) throw new Error("no es una hoja de Excel");
  const destinos = new Map(todos(enlaces, "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const textos = (await xml("xl/sharedStrings.xml"))?.documentElement;
  const compartidos = textos ? hijos(textos, "si").map(textoDe) : [];

  const hojas = todos(libro, "sheet");
  const abierta = hojas[Number(todos(libro, "workbookView")[0]?.getAttribute("activeTab") ?? 0)];
  const visibles = hojas.filter((h) => !h.getAttribute("state") || h.getAttribute("state") === "visible");
  for (const hoja of new Set(abierta && visibles.includes(abierta) ? [abierta, ...visibles] : visibles)) {
    const id = Array.from(hoja.attributes).find((a) => a.localName === "id")?.value ?? null;
    const destino = destinos.get(id) ?? "";
    const doc = await xml(destino.startsWith("/") ? destino.slice(1) : `xl/${destino}`);
    const filas = doc ? filasDe(doc, compartidos) : [];
    if (filas.length) return comoTexto(filas);
  }
  return "";
}
