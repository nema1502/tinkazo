import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes } from "@noble/hashes/utils.js";
import { listHash } from "../canonical";
import { MAX_META_BYTES, TAG_ADD } from "./constantes";
import { arrivalsHash } from "./sal";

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

/**
 * Las huellas de cada tanda de una lista final, dadas las cantidades de cada una (que nunca bajan) y, por número de tanda, la
 * sal de quienes llegaron en ella (§6). Una tanda que suma sin sal usa la huella de la v2: así están hechos los casos que no
 * dicen otra cosa, porque el contrato no ve la diferencia. En un evento de verdad la sal va siempre.
 */
export function commitmentsOf(finalList: readonly string[], counts: readonly number[], salts: ReadonlyMap<number, string> = new Map()): Uint8Array[] {
  const out: Uint8Array[] = [];
  let previousCount = 0;
  let previous: Uint8Array | null = null;
  for (const count of counts) {
    if (count < previousCount || count > finalList.length) throw new RangeError("las cantidades no bajan y no pasan de la lista final");
    let commitment: Uint8Array;
    if (previous === null) commitment = listHash(finalList.slice(0, count));
    else if (count === previousCount) commitment = previous;
    else {
      const added = finalList.slice(previousCount, count);
      const salt = salts.get(out.length + 1);
      commitment = chainCommitment(previous, salt === undefined ? listHash(added) : arrivalsHash(added, salt), count);
    }
    out.push(commitment);
    previous = commitment;
    previousCount = count;
  }
  return out;
}

/**
 * Largo del texto corto: los bytes que vinieron en la red, o los de su UTF-8 si se tiene como texto. Pueden no ser lo mismo: un
 * byte que no se entiende se muestra con un carácter que ocupa tres (§11).
 */
export const metaBytes = (meta: string | Uint8Array): number => (typeof meta === "string" ? new TextEncoder().encode(meta) : meta).length;

/** ¿El texto corto entra? El tope es de 160 bytes, no de 160 caracteres. */
export const metaFits = (meta: string | Uint8Array): boolean => metaBytes(meta) <= MAX_META_BYTES;

/** Por qué no vale una etiqueta del programa. */
export class ProgramLabelError extends RangeError {
  constructor(readonly reason: "empty-label" | "line-break") {
    super(reason === "empty-label" ? "empty-label: una etiqueta del programa no puede quedar vacía" : "line-break: una etiqueta del programa no puede tener saltos de línea");
  }
}

/**
 * Una etiqueta del programa (§8.4). No puede tener saltos de línea (`\n` ni `\r`, en ningún lado), se recorta como una
 * línea de la lista canónica de la v2 (el mismo recorte de espacios, sin cambiar la forma Unicode: los bytes son los que
 * se escribieron) y no puede quedar vacía.
 */
export function programLabel(raw: string): string {
  if (raw.includes("\n") || raw.includes("\r")) throw new ProgramLabelError("line-break");
  const label = raw.trim();
  if (label.length === 0) throw new ProgramLabelError("empty-label");
  return label;
}

/**
 * Huella del programa: una etiqueta por premio, en el orden de los lugares (el 0 es el mayor), sin ordenar ni quitar
 * repetidos: `SHA-256(UTF-8(p_0 ‖ "\n" ‖ … ‖ p_{premios−1}))`. Los suplentes no llevan etiqueta. Sin ninguna
 * etiqueta da ceros, que el contrato no acepta: toda tanda lleva su programa.
 */
export function programHash(labels: readonly string[]): Uint8Array {
  return labels.length === 0 ? new Uint8Array(32) : listHash(labels.map(programLabel));
}
