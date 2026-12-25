import { groupOf } from "./v3/participaciones";

/**
 * El orden único de una lista (docs/libro-numerado.md §3): primero la persona, por los bytes de su nombre en UTF-8, y después sus
 * participaciones por `k`, como número. Con él, la misma gente da siempre la misma huella.
 *
 * No es el orden de JavaScript, que compara de a 16 bits y pone un emoji antes que «ﬁ». Tampoco el de los bytes del renglón entero,
 * que pone «Ana (10/10)» antes que «Ana (2/10)».
 *
 * No frena una lista falsa. Es para comparar listas, no para probar cuándo se cerraron.
 */

interface Place {
  readonly line: string;
  readonly person: Uint8Array;
  readonly k: number;
  readonly m: number;
}

function placeOf(line: string): Place {
  const person = groupOf(line);
  if (person === null) return { line, person: new TextEncoder().encode(line), k: 0, m: 0 };
  const [k, m] = line.slice(person.length + 2, -1).split("/").map(Number) as [number, number];
  return { line, person: new TextEncoder().encode(person), k, m };
}

/** Compara byte a byte, sin signo. Si uno es el principio del otro, va antes el más corto. */
function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/** Los mismos renglones, en el orden único. No saca, no suma y no cambia ninguno. */
export function inListOrder(lines: readonly string[]): string[] {
  return lines
    .map(placeOf)
    .sort((a, b) => compareBytes(a.person, b.person) || a.k - b.k || a.m - b.m)
    .map((p) => p.line);
}
