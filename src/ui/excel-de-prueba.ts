import { deflateRawSync } from "node:zlib";

/** Listas de Excel para las pruebas: un zip con lo mismo que guarda el programa, sin sus adornos. */

/** Un zip con esos archivos, como lo arma Excel: comprimidos, salvo con `suelto`. */
export function zip(archivos: Record<string, string>, suelto = false): Uint8Array {
  const partes: Buffer[] = [];
  const indice: Buffer[] = [];
  let en = 0;
  for (const [nombre, texto] of Object.entries(archivos)) {
    const datos = suelto ? Buffer.from(texto) : deflateRawSync(Buffer.from(texto));
    const n = Buffer.from(nombre);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(suelto ? 0 : 8, 8);
    local.writeUInt32LE(datos.length, 18);
    local.writeUInt32LE(texto.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(suelto ? 0 : 8, 10);
    central.writeUInt32LE(datos.length, 20);
    central.writeUInt32LE(texto.length, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(en, 42);
    partes.push(local, n, datos);
    indice.push(central, n);
    en += 30 + n.length + datos.length;
  }
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(Object.keys(archivos).length, 10);
  fin.writeUInt32LE(en, 16);
  return new Uint8Array(Buffer.concat([...partes, ...indice, fin]));
}

/** Los espacios de nombres de verdad cambian según el programa y la versión, y el lector no los mira. */
const NS = 'xmlns="urn:hoja" xmlns:r="urn:enlaces"';
export const hoja = (filas: string): string => `<?xml version="1.0"?><worksheet ${NS}><sheetData>${filas}</sheetData></worksheet>`;
export const enLinea = (r: string, texto: string): string => `<c r="${r}" t="inlineStr"><is><t>${texto}</t></is></c>`;

/** Un libro con esas hojas (el XML de sus filas), en orden. */
export function libro(hojas: Array<{ filas: string; estado?: string }>, o: { abierta?: number; compartidos?: string } = {}): Record<string, string> {
  return {
    "xl/workbook.xml":
      `<workbook ${NS}><bookViews><workbookView activeTab="${o.abierta ?? 0}"/></bookViews><sheets>` +
      hojas.map((h, i) => `<sheet name="H${i}" sheetId="${i + 7}"${h.estado ? ` state="${h.estado}"` : ""} r:id="rId${i + 1}"/>`).join("") +
      "</sheets></workbook>",
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="urn:paquete">' +
      hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Target="${i % 2 ? "/xl/" : ""}worksheets/sheet${i + 1}.xml"/>`).join("") +
      "</Relationships>",
    ...(o.compartidos ? { "xl/sharedStrings.xml": `<sst ${NS}>${o.compartidos}</sst>` } : {}),
    ...Object.fromEntries(hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hoja(h.filas)])),
  };
}

/** Un libro de una hoja con esas filas de texto. */
export function libroDeExcel(filas: readonly string[][]): Uint8Array {
  const letra = (i: number): string => String.fromCharCode(65 + i);
  return zip(libro([{ filas: filas.map((f, y) => `<row r="${y + 1}">${f.map((t, x) => enLinea(`${letra(x)}${y + 1}`, t)).join("")}</row>`).join("") }]));
}
