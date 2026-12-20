import { sha256 } from "@noble/hashes/sha2.js";

/**
 * La cuenta con gente afuera (docs/protocolo-v3.md §7) y el orden completo (§7.3).
 *
 * Se numera de nuevo solo a quienes pueden salir, como si los demás no estuvieran, y se elige con la cuenta de la v2
 * (docs/protocolo.md §5) sobre esa cantidad. Cada posición elegida vuelve a su línea de la lista. Sin nadie afuera es
 * exactamente la v2, y el costo no depende de cuántos están afuera: los reintentos solo pasan por repetidos de la misma
 * tanda.
 */

/**
 * El recorrido de la v2, sin el tope de 300: `h = SHA-256(semilla ‖ huella ‖ BE32(ctr))`, `p = BE64(h[0..8]) mod m`, y se
 * saltean los repetidos hasta tener `places` posiciones. Con `places = m` es el orden completo.
 */
export function walk(randomness: Uint8Array, commitment: Uint8Array, eligible: number, places: number): number[] {
  if (randomness.length !== 32 || commitment.length !== 32) throw new RangeError("la semilla y la huella tienen 32 bytes");
  if (!Number.isInteger(eligible) || eligible < 2 || eligible > 0xffff_ffff) throw new RangeError("quienes pueden salir son al menos 2");
  if (!Number.isInteger(places) || places < 1 || places > eligible) throw new RangeError("los lugares van de 1 a quienes pueden salir");
  const pre = new Uint8Array(68);
  pre.set(randomness, 0);
  pre.set(commitment, 32);
  const view = new DataView(pre.buffer);
  const m = BigInt(eligible);
  const seen = new Uint8Array(eligible);
  const out: number[] = [];
  let ctr = 0;
  while (out.length < places) {
    if (ctr > 0xffff_ffff) throw new RangeError("el contador pasó de 32 bits");
    view.setUint32(64, ctr);
    const h = sha256(pre);
    const p = Number(new DataView(h.buffer, h.byteOffset, 8).getBigUint64(0) % m);
    if (seen[p] === 0) {
      seen[p] = 1;
      out.push(p);
    }
    ctr++;
  }
  return out;
}

/** Ordena y revisa quiénes están afuera: enteros sin repetir y menores que la cantidad. */
export function sortedOut(count: number, out: Iterable<number>): number[] {
  const sorted = [...out].sort((a, b) => a - b);
  sorted.forEach((x, i) => {
    if (!Number.isInteger(x) || x < 0 || x >= count) throw new RangeError("una línea afuera que no está en la lista");
    if (i > 0 && sorted[i - 1] === x) throw new RangeError("una línea afuera repetida");
  });
  return sorted;
}

/**
 * La línea de la posición `p` entre quienes pueden salir: la `p`-ésima (desde 0) de las líneas que no están afuera, en
 * orden. `outSorted` va de menor a mayor. Es la cuenta que hace el contrato: `idx = p`, y por cada línea afuera, de menor a
 * mayor, si es menor o igual que `idx`, `idx` sube uno.
 */
export function lineOfPosition(position: number, outSorted: readonly number[]): number {
  let idx = position;
  for (const f of outSorted) {
    if (f <= idx) idx++;
    else break;
  }
  return idx;
}

export interface Selection {
  /** Cuántos pueden salir: `n − |afuera|`. */
  readonly eligible: number;
  /** Las posiciones entre quienes pueden salir, en el orden en que salieron. */
  readonly positions: number[];
  /** Las líneas de la lista: primero los premios, después los suplentes. */
  readonly selected: number[];
}

/** Elige `places` lugares de una lista de `count` líneas con las de `out` afuera. */
export function selectEligible(randomness: Uint8Array, commitment: Uint8Array, count: number, out: Iterable<number>, places: number): Selection {
  const outSorted = sortedOut(count, out);
  const eligible = count - outSorted.length;
  const positions = walk(randomness, commitment, eligible, places);
  return { eligible, positions, selected: positions.map((p) => lineOfPosition(p, outSorted)) };
}

/** El orden completo de quienes pueden salir, para listas de cualquier tamaño (también de más de 300). */
export function fullOrder(randomness: Uint8Array, commitment: Uint8Array, count: number, out: Iterable<number> = []): number[] {
  const outSorted = sortedOut(count, out);
  const eligible = count - outSorted.length;
  return walk(randomness, commitment, eligible, eligible).map((p) => lineOfPosition(p, outSorted));
}
