import { groupOf } from "./v3/participaciones";

/**
 * El orden de la lista (docs/lista-con-codigos.md §3), que es uno solo en todo el proyecto: con códigos, con nombres y en el libro
 * numerado. Está aparte para que quien solo ordena no cargue lo de los códigos.
 */

/**
 * Compara dos textos por sus bytes UTF-8. No es lo mismo que `<` en JavaScript, que compara mitades de UTF-16 y pone un emoji
 * antes que una letra como la "Ａ" ancha.
 */
export function compareUtf8(a: string, b: string): number {
  if (a === b) return 0;
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  const shared = Math.min(x.length, y.length);
  for (let i = 0; i < shared; i++) if (x[i] !== y[i]) return (x[i] as number) - (y[i] as number);
  return x.length - y.length;
}

/** Un renglón, separado en la persona y su participación. */
export interface Entry {
  readonly line: string;
  /** El código o el nombre, sin el "(k/m)". */
  readonly person: string;
  /** 0 si el renglón no lleva sufijo. */
  readonly k: number;
  readonly m: number;
}

/** El orden de siempre: la persona por los bytes UTF-8 de su código o su nombre, después k (primero quien va sin número) y después m. */
const inOrder = (a: Entry, b: Entry): number => compareUtf8(a.person, b.person) || a.k - b.k || a.m - b.m;

/** Los renglones de una persona (un código o un nombre), uno por chance: sin sufijo si es una sola. */
const entriesOf = (person: string, chances: number): Entry[] =>
  chances === 1 ? [{ line: person, person, k: 0, m: 0 }] : Array.from({ length: chances }, (_, i) => ({ line: `${person} (${i + 1}/${chances})`, person, k: i + 1, m: chances }));

/** La lista de esas personas, en el orden de siempre. Con dos nombres iguales no depende de cuál llegó antes. */
export const linesInOrder = (people: readonly { readonly person: string; readonly chances: number }[]): string[] =>
  people
    .flatMap((p) => entriesOf(p.person, p.chances))
    .sort(inOrder)
    .map((e) => e.line);

/** Un renglón leído con la regla de las participaciones (docs/protocolo-v3.md, 8.5). */
export function entryOf(line: string): Entry {
  const person = groupOf(line);
  if (person === null) return { line, person: line, k: 0, m: 0 };
  const [k, m] = line.slice(person.length + 2, -1).split("/").map(Number) as [number, number];
  return { line, person, k, m };
}

/** Los mismos renglones en el orden de siempre, cuando ya vienen escritos. */
export const orderLines = (lines: readonly string[]): string[] =>
  lines
    .map(entryOf)
    .sort(inOrder)
    .map((e) => e.line);
