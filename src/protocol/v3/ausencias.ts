/**
 * Suplentes y ausencias, en el orden en que se tocó No está (docs/protocolo-v3.md §8.2).
 *
 * Los `places = prizes + alternates` elegidos de una tanda son, por posición: de 0 a `prizes − 1` los premios, y de ahí en
 * adelante los suplentes en orden. La regla trabaja con posiciones, no con nombres, así que la aplica igual el contrato.
 */

export interface AbsenceResolution {
  /** Para cada premio, la posición de quien se lo lleva, o null si se acabaron los suplentes. */
  readonly owners: (number | null)[];
  /** Cuántos suplentes se llamaron: las posiciones de `prizes` a `prizes + consumed − 1`. */
  readonly consumed: number;
  /** Los premios que quedaron sin dueño. */
  readonly vacant: number[];
}

/**
 * Recorre las ausencias en orden. Cada ausencia es un premio que todavía tiene a su ganador, o un suplente que ya cubre un
 * premio, y ese premio pasa al siguiente suplente sin llamar. Cualquier otra cosa (un suplente que no se llamó, un lugar
 * repetido o que no existe) no vale y devuelve null.
 */
export function resolveAbsences(prizes: number, alternates: number, absent: readonly number[]): AbsenceResolution | null {
  if (!Number.isInteger(prizes) || prizes < 1 || !Number.isInteger(alternates) || alternates < 0) throw new RangeError("premios y suplentes");
  const places = prizes + alternates;
  const owners: (number | null)[] = Array.from({ length: prizes }, (_, p) => p);
  let next = prizes;
  const take = (): number | null => (next < places ? next++ : null);
  for (const a of absent) {
    if (!Number.isInteger(a) || a < 0) return null;
    if (a < prizes && owners[a] === a) {
      owners[a] = take();
      continue;
    }
    if (a >= prizes && a < next) {
      const p = owners.indexOf(a);
      if (p >= 0) {
        owners[p] = take();
        continue;
      }
    }
    return null;
  }
  const vacant: number[] = [];
  owners.forEach((o, i) => {
    if (o === null) vacant.push(i);
  });
  return { owners, consumed: next - prizes, vacant };
}
