import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";
import { encodeList } from "../canonical";
import { TAG_ARRIVALS, assertHash } from "./constantes";

/**
 * La huella de quienes llegan, con sal (docs/protocolo-v3.md §6).
 *
 * Desde la tanda 2 el sello lleva la huella de lo sumado, que muchas veces es una sola persona. La huella de un solo nombre
 * se adivina: alcanza con una lista de nombres y probar uno por uno. Con 32 bytes al azar adentro, sin la sal no se puede
 * probar nada, y con la sal del recibo se comprueba igual que siempre.
 *
 * En la tanda 1 no va: su huella es la de la v2, la misma en cualquier evento, y así se puede buscar si la misma lista se
 * selló más de una vez (§13.3).
 */

/** Una sal nueva: 32 bytes al azar, en hexadecimal y en minúsculas. Una distinta por tanda, y va en el recibo. */
export function newSalt(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** `add_hash` desde la tanda 2: `SHA-256("tinkazo-v3/llegan" ‖ sal ‖ líneas sumadas unidas por "\n")`. */
export function arrivalsHash(lines: readonly string[], saltHex: string): Uint8Array {
  assertHash(saltHex, "la sal");
  if (lines.length === 0) throw new RangeError("sin nadie que sumar, add_hash va en ceros");
  return sha256(concatBytes(new TextEncoder().encode(TAG_ARRIVALS), hexToBytes(saltHex), encodeList([...lines])));
}
