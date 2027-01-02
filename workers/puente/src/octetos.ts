/** Bytes y su escritura en hexadecimal. */
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";

/** Con `0x`, en minúsculas. */
export const aHex = (b: Uint8Array): string => `0x${bytesToHex(b)}`;
/** Acepta con y sin `0x`. Lanza si no es hexadecimal. */
export const deHex = (h: string): Uint8Array => hexToBytes(h.replace(/^0x/i, ""));
export const juntar = (...partes: Uint8Array[]): Uint8Array => concatBytes(...partes);
/** Si es hexadecimal con `0x` y una cantidad entera de bytes. */
export const esHex = (x: unknown): x is string => typeof x === "string" && /^0x(?:[0-9a-fA-F]{2})*$/.test(x);
