/** Lo que se muestra de una comprobación. Todo es texto: nada de esto se escribe nunca como HTML. */

/** `yes` sale solo de un resultado que lo confirma. `unknown` no es un error: es que no se puede decir. */
export type Mark = "looking" | "yes" | "no" | "unknown";

export interface Row {
  readonly mark: Mark;
  readonly text: string;
  readonly names?: readonly string[];
  readonly alternates?: readonly string[];
}

export interface View {
  /** Cómo se llama el sorteo. Lo escribió quien lo hizo. */
  readonly what?: string;
  readonly title: string;
  readonly text: string;
  /** La lista, el número, la cuenta y la red, en ese orden. Vacío si no hay nada que contar de cada uno. */
  readonly rows: readonly Row[];
  /** Si tiene sentido probar de nuevo. */
  readonly again: boolean;
  /** El mismo comprobante en el sitio, si se lo puede armar. */
  readonly open?: { readonly text: string; readonly href: string };
}

export const everyRow = (mark: Mark, text: string): Row[] => Array.from({ length: 4 }, () => ({ mark, text }));
