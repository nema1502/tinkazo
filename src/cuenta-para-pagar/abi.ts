/** Cómo se escriben los datos de una llamada en esa red: palabras de 32 bytes, y lo que no tiene largo fijo, atrás y con su largo. */
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

/** Con `0x`, en minúsculas. */
export const aHex = (b: Uint8Array): string => `0x${bytesToHex(b)}`;
/** Con y sin `0x`. Lanza si no es hexadecimal. */
export const deHex = (h: string): Uint8Array => hexToBytes(h.replace(/^0x/i, ""));
export const juntar = (...partes: Uint8Array[]): Uint8Array => concatBytes(...partes);
export const resumen = (x: Uint8Array | string): Uint8Array => keccak_256(typeof x === "string" ? utf8ToBytes(x) : x);

/** Un número, una dirección o 32 bytes, en una palabra. */
export function palabra(x: number | bigint | string): Uint8Array {
  const h = typeof x === "string" ? x.replace(/^0x/i, "") : BigInt(x).toString(16);
  if (h.length > 64) throw new Error("forma");
  return deHex(h.padStart(64, "0"));
}

/** Bytes de cualquier largo: el largo, los bytes y los ceros que faltan. */
export function bytes(b: Uint8Array): Uint8Array {
  return juntar(palabra(b.length), b, new Uint8Array((32 - (b.length % 32)) % 32));
}

/** Una lista de cosas sin largo fijo: cuántas son, dónde empieza cada una y las cosas. */
export function lista(cosas: readonly Uint8Array[]): Uint8Array {
  let donde = cosas.length * 32;
  const inicios = cosas.map((c) => {
    const x = palabra(donde);
    donde += c.length;
    return x;
  });
  return juntar(palabra(cosas.length), ...inicios, ...cosas);
}
