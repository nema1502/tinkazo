import { conSalida, conSusEstilos } from "../carga-con-salida";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import type { Table } from "./csv";
import { textosDeListaPegada } from "./lista-pegada-textos";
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
  /** A cuántos le suma a la lista que ya hay. Cero si ya están todos, y null si no se suma: queda en su lugar. */
  suman?: (names: readonly string[]) => number | null;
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
export const ponerVentana = (v: Ventana | null): void => void (ventana = v);

/** Lo último que espera a la ventana, mientras baja. */
let espera: { s: PorElegir; onApply: (r: ImportResult) => void; sigue: () => boolean; alCambiar: () => void } | null = null;
let tope: ReturnType<typeof setTimeout> | undefined;
/** Lo que espera se pidió con otra lista distinta esperando, y esa no se va a abrir. Vale también con la ventana abierta y después de cerrarla. */
let piso = false;
/** Lo más que se espera a la ventana: mientras tanto Sellar no sigue. Si llega después, no abre una lista que ya se dio por perdida. */
export const TOPE_DE_LA_VENTANA_MS = 10_000;
/** Hay una lista que todavía no se mostró: no se sella sin ella (`pregunta-comas.ts`). */
export const esperaLaVentana = (): boolean => espera !== null;
/** La que se pegó antes ya no se abre: hay que decirlo (`participants.ts`), hasta que se pegue o se escriba otra cosa. */
export const quedoOtraAfuera = (): boolean => piso;
export const olvidarLaDeAntes = (): void => void (piso &&= espera !== null);

/** Se deja de esperar: `que` se hace con lo último que se pidió, si su lista sigue abierta. Si no se abrió, no entró ninguna de las dos. */
function listo(que: (de: NonNullable<typeof espera>) => void, abrio = false): void {
  clearTimeout(tope);
  const de = espera;
  espera = null;
  piso &&= abrio && !!de?.sigue();
  if (de?.sigue()) que(de);
  de?.alCambiar();
}
const noAbrio = (): void => listo(() => avisarQueNoCargo(undefined, textosDeListaPegada().noAbrioLista));

/**
 * Abre la ventana de importar. Baja sola apenas se arma la página (`main.ts`). Si todavía no llegó, se abre al llegar con lo último que se
 * pidió, si para entonces la lista sigue abierta (`sigue`). Mientras tanto `alCambiar` lo dice debajo del cuadro, y al cerrar la ventana,
 * si con eso la de antes quedó afuera. Si no se pudo bajar, o tarda demasiado, se avisa: cada lista espera el tiempo entero.
 */
export function abrirVentana(s: PorElegir, onApply: (r: ImportResult) => void, sigue: () => boolean, alCambiar: () => void = () => undefined): void {
  if (ventana) return ventana(s, onApply);
  const pedir = espera === null;
  // La misma lista pegada otra vez no deja a nadie afuera.
  piso ||= espera !== null && JSON.stringify(espera.s.table.rows) !== JSON.stringify(s.table.rows);
  espera = { s, onApply, sigue, alCambiar };
  clearTimeout(tope);
  tope = setTimeout(noAbrio, TOPE_DE_LA_VENTANA_MS);
  alCambiar();
  if (pedir) void conSalida(conSusEstilos(import("./importer")), (m) => listo((de) => m.openImporter(de.s, de.onApply), true), noAbrio);
}
