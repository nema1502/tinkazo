import { conSalida } from "../carga-con-salida";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import type { Table } from "./csv";
import type { Preset, RowFilter } from "./quienes-entran";

/**
 * Lo que la ventana de importar (`importer.ts`) recuerda, y cómo se la abre, sin la ventana: así la portada no la baja al abrirse. Cómo
 * empieza y qué filas entran está en `quienes-entran.ts`, que baja con ella y con Rearmar un comprobante.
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

/** Un archivo recién leído, o la ventana como quedó: la primera vez se completa al abrirla. */
export type PorElegir = Pick<ImportState, "table" | "fileName"> & Partial<ImportState>;

type Ventana = (s: PorElegir, onApply: (r: ImportResult) => void) => void;
let ventana: Ventana | null = null;
/** La ventana se anota sola cuando baja. */
export const ponerVentana = (v: Ventana): void => void (ventana = v);

/**
 * Abre la ventana de importar. Baja sola apenas se arma la página (`main.ts`), y si todavía no llegó se abre al llegar, si para entonces la
 * lista sigue abierta (`sigue`). Si no se pudo bajar, se avisa.
 */
export function abrirVentana(s: PorElegir, onApply: (r: ImportResult) => void, sigue: () => boolean): void {
  if (ventana) ventana(s, onApply);
  else void conSalida(import("./importer"), (m) => void (sigue() && m.openImporter(s, onApply)), () => avisarQueNoCargo());
}
