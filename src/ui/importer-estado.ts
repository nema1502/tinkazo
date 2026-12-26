import "./importer.css";
import { conSalida } from "../carga-con-salida";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { type Preset, type RowFilter, type Table, presets, rowPasses } from "./csv";

/**
 * Lo que la ventana de importar (`importer.ts`) recuerda y cómo empieza, sin la ventana: así la portada no la baja entera al abrirse. Lo usan
 * el cuadro, que la abre, y Rearmar un comprobante, que arma la lista igual sin mostrarla.
 */

/** Lo que la ventana recuerda entre una apertura y la siguiente. */
export interface ImportState {
  table: Table;
  fileName: string;
  nameCol: number;
  picked: boolean[];
  /** El atajo elegido, o "other" con `filter`, o "hand" si se tocó a mano. */
  mode: Preset["id"] | "other";
  filter: RowFilter | null;
  hand: number;
  fixCase: boolean;
  /** Con dos columnas de nombres sin encabezado (`Table.partes`): ya dijo si van juntas. */
  juntasDicho?: boolean;
  /** Los nombres repetidos (por `claveDeFila`) que son personas distintas y se numeran. */
  distinct: string[];
}

export interface ImportResult {
  names: string[];
  picked: number;
  total: number;
  mode: ImportState["mode"];
  hand: number;
  source: "luma" | null;
  /** Se pegó, y no vino en un archivo. */
  pegado?: boolean;
  /** Cuántas filas del archivo no se pudieron leer. */
  skipped: number;
  /** De cuántos nombres se sacaron caracteres que no se ven. */
  invisibles: number;
}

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

type Ventana = (s: ImportState, onApply: (r: ImportResult) => void) => void;
let ventana: Ventana | null = null;
/** La ventana se anota sola cuando baja. */
export const ponerVentana = (v: Ventana): void => void (ventana = v);

/**
 * Abre la ventana de importar. Baja sola apenas se arma la página (`main.ts`), y si todavía no llegó se abre al llegar, si para entonces la
 * lista sigue abierta (`sigue`). Si no se pudo bajar, se avisa.
 */
export function abrirVentana(s: ImportState, onApply: (r: ImportResult) => void, sigue: () => boolean): void {
  if (ventana) ventana(s, onApply);
  else void conSalida(import("./importer"), (m) => void (sigue() && m.openImporter(s, onApply)), () => avisarQueNoCargo());
}
