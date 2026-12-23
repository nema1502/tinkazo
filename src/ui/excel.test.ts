// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ARCHIVOS_DE_LISTA, textoDelArchivo } from "./archivo-de-lista";
import { parseTable } from "./csv";
import { textoDeExcel } from "./excel";
import { enLinea, hoja, libro, libroDeExcel, zip } from "./excel-de-prueba";

const NOMBRES = `<row r="1">${enLinea("A1", "Ana Quispe")}</row><row r="2">${enLinea("A2", "Nora Gil")}</row>`;

describe("una lista de Excel", () => {
  it("una sola columna es una lista de nombres, con sus tildes y sin renglones vacíos", async () => {
    const filas = `<row r="2">${enLinea("B2", "María Peña")}</row><row r="4">${enLinea("B4", " ")}</row><row r="5">${enLinea("B5", "Mamani, Óscar")}</row>`;
    expect(await textoDeExcel(zip(libro([{ filas }])))).toBe("María Peña\nMamani, Óscar");
  });

  it("varias columnas son la misma tabla que da un CSV, con las celdas vacías en su lugar", async () => {
    const compartidos =
      "<si><t>Nombre</t></si><si><t>Correo</t></si><si><r><t>Ana </t></r><r><t>Quispe</t></r><rPh><t>no</t></rPh></si><si><t>Beto &quot;El Alto&quot;_x000D_\nPaz</t></si>";
    const filas =
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="str"><f>A1</f><v>Celular</v></c></row>' +
      `<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"/>${enLinea("C2", "ana@example.org")}<c r="D2"><v>5.9171234567E10</v></c></row>` +
      '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="e"><v>#N/A</v></c><c r="D3" t="b"><v>1</v></c></row>';
    const tabla = parseTable(await textoDeExcel(zip(libro([{ filas }], { compartidos }))));
    expect(tabla?.columns).toEqual(["Nombre", "Correo", "Celular"]);
    expect(tabla?.rows).toEqual([
      ["Ana Quispe", "ana@example.org", "59171234567"],
      ['Beto "El Alto" Paz', "", "TRUE"],
    ]);
    expect(tabla?.columns[tabla.suggested]).toBe("Nombre");
  });

  it("lee la hoja que estaba abierta, y si está vacía o escondida, la primera a la vista con algo", async () => {
    const otra = `<row>${enLinea("A1", "Otra")}</row>`;
    expect(await textoDeExcel(zip(libro([{ filas: otra }, { filas: NOMBRES }], { abierta: 1 })))).toBe("Ana Quispe\nNora Gil");
    expect(await textoDeExcel(zip(libro([{ filas: otra, estado: "hidden" }, { filas: "" }, { filas: NOMBRES }], { abierta: 1 })))).toBe("Ana Quispe\nNora Gil");
    expect(await textoDeExcel(zip(libro([{ filas: "" }])))).toBe("");
  });

  it("no se queda sin memoria con un archivo armado para eso", async () => {
    await expect(textoDeExcel(zip(libro([{ filas: NOMBRES.repeat(200) }])), 5000)).rejects.toThrow("demasiado grande");
    const conEntidades = { ...libro([{ filas: NOMBRES }]), "xl/worksheets/sheet1.xml": `<!DOCTYPE x [<!ENTITY a "b">]>${hoja(NOMBRES).slice(21)}` };
    await expect(textoDeExcel(zip(conEntidades))).rejects.toThrow("no tiene lo que guarda Excel");
  });
});

describe("el archivo con la lista, sea cual sea", () => {
  it("un CSV y uno de Excel dan su texto, también sin comprimir", async () => {
    expect(await textoDelArchivo(new TextEncoder().encode("Ana\nNora"))).toBe("Ana\nNora");
    expect(await textoDelArchivo(zip(libro([{ filas: NOMBRES }])))).toBe("Ana Quispe\nNora Gil");
    expect(await textoDelArchivo(zip(libro([{ filas: NOMBRES }]), true))).toBe("Ana Quispe\nNora Gil");
  });

  it("lo que no es una lista da null, sin tirar: un documento, un zip cortado, un Excel viejo o con clave, un PDF", async () => {
    const entero = zip(libro([{ filas: NOMBRES }]));
    const cortado = entero.slice(0, entero.length - 40);
    const viejo = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    for (const b of [zip({ "word/document.xml": "<a/>" }), cortado, viejo, new TextEncoder().encode("%PDF-1.7\n"), Uint8Array.from([0x50, 0x4b, 3, 4])]) {
      expect(await textoDelArchivo(b)).toBeNull();
    }
  });

  it("sin con qué abrirlo, como en un navegador viejo, da null", async () => {
    const antes = globalThis.DecompressionStream;
    // @ts-expect-error un navegador que no lo trae
    delete globalThis.DecompressionStream;
    try {
      expect(await textoDelArchivo(zip(libro([{ filas: NOMBRES }])))).toBeNull();
    } finally {
      globalThis.DecompressionStream = antes;
    }
  });

});

describe("Subir archivo en la pantalla del sorteo", () => {
  afterEach(() => void (document.body.innerHTML = ""));
  const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

  /** La herramienta con el markup de verdad, y un archivo elegido en Subir archivo. */
  async function subir(nombre: string, bytes: Uint8Array): Promise<void> {
    vi.resetModules();
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").body.innerHTML;
    (await import("./participants")).bindParticipants();
    const entrada = $("csv") as HTMLInputElement;
    expect(entrada.accept).toBe(ARCHIVOS_DE_LISTA);
    const archivo = new File(["x"], nombre);
    Object.defineProperty(archivo, "arrayBuffer", { value: async () => bytes.slice().buffer });
    Object.defineProperty(entrada, "files", { configurable: true, value: [archivo] });
    entrada.dispatchEvent(new Event("change", { bubbles: true }));
  }

  it("una lista de Excel entra al cuadro, sin el encabezado", async () => {
    await subir("curso.xlsx", libroDeExcel([["Nombre"], ["Ana Quispe"], ["María Peña"]]));
    await vi.waitFor(() => expect(($("ta") as HTMLTextAreaElement).value).toBe("Ana Quispe\nMaría Peña"));
  });

  it("lo que no se puede leer dice cómo seguir, y la lista queda como estaba", async () => {
    await subir("curso.xls", Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    await vi.waitFor(() => expect($("csv-aviso").textContent).toContain("No pudimos leer el archivo curso.xls. Copiá los nombres y tocá Pegar, o guardalo como CSV"));
    expect($("csv-aviso").textContent).toContain("La lista quedó como estaba.");
  });
});
