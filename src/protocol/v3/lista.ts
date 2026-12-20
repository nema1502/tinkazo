import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes } from "@noble/hashes/utils.js";
import { listHash } from "../canonical";
import { MAX_META_BYTES, TAG_ADD } from "./constantes";

/**
 * La lista que solo crece y su huella encadenada (docs/protocolo-v3.md §6), el texto corto en bytes (§11) y la huella del
 * programa (§8.4).
 */

const be32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
};

/**
 * La huella de la tanda `i` a partir de la anterior: `SHA-256("tinkazo-v3/suma" ‖ C_{i−1} ‖ huella de lo sumado ‖ BE32(n_i))`.
 * La de la primera tanda es la huella de la v2, y si una tanda no suma a nadie la huella no cambia: esos dos casos no
 * pasan por acá.
 */
export function chainCommitment(previous: Uint8Array, addHash: Uint8Array, count: number): Uint8Array {
  if (previous.length !== 32 || addHash.length !== 32) throw new RangeError("las huellas tienen 32 bytes");
  if (!Number.isInteger(count) || count < 0 || count > 0xffff_ffff) throw new RangeError("la cantidad es un entero de 32 bits");
  return sha256(concatBytes(new TextEncoder().encode(TAG_ADD), previous, addHash, be32(count)));
}

/** Las huellas de cada tanda de una lista final, dadas las cantidades de cada una (que nunca bajan). */
export function commitmentsOf(finalList: readonly string[], counts: readonly number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  let previousCount = 0;
  let previous: Uint8Array | null = null;
  for (const count of counts) {
    if (count < previousCount || count > finalList.length) throw new RangeError("las cantidades no bajan y no pasan de la lista final");
    let commitment: Uint8Array;
    if (previous === null) commitment = listHash(finalList.slice(0, count));
    else if (count === previousCount) commitment = previous;
    else commitment = chainCommitment(previous, listHash(finalList.slice(previousCount, count)), count);
    out.push(commitment);
    previous = commitment;
    previousCount = count;
  }
  return out;
}

/** Largo del texto corto en bytes de UTF-8. */
export const metaBytes = (meta: string): number => new TextEncoder().encode(meta).length;

/** ¿El texto corto entra? El tope es de 160 bytes, no de 160 caracteres. */
export const metaFits = (meta: string): boolean => metaBytes(meta) <= MAX_META_BYTES;

/** Huella del programa: los premios de la tanda, uno por lugar, con la codificación de la lista. Sin programa, ceros. */
export function programHash(labels: readonly string[]): Uint8Array {
  return labels.length === 0 ? new Uint8Array(32) : listHash([...labels]);
}
