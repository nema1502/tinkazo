import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";

/**
 * Los números de drand inventados para las pruebas del envío. No viaja en el sitio. No carga nada del protocolo: es lo que las pruebas
 * ponen en lugar de `protocol/v3/firma`, y si lo cargara los dos se esperarían para siempre.
 */

const PUNTOS = Array.from({ length: 16 }, (_, i) => bls12_381.G1.Point.BASE.multiply(BigInt(i + 7))).map((p) => ({ comprimida: p.toHex(true), entera: p.toBytes(false) }));

/**
 * La firma inventada de una ronda. Es un punto de la curva, así se comprime y se descomprime de verdad, pero no es de drand: la prueba
 * reemplaza la revisión de la firma por `esLaFirma`.
 */
export function firmaDe(ronda: bigint): { comprimida: string; entera: Uint8Array; semilla: string } {
  const p = PUNTOS[Number(ronda % 16n)] as (typeof PUNTOS)[number];
  return { ...p, semilla: bytesToHex(sha256(hexToBytes(p.comprimida))) };
}
/** Lo que reemplaza a `checkSignature` del protocolo. */
export function esLaFirma(ronda: bigint, firma: Uint8Array): { status: "valid"; signature48: Uint8Array; randomness: Uint8Array } | { status: "wrong-signature" } {
  const f = firmaDe(ronda);
  return bytesToHex(firma) === bytesToHex(f.entera) ? { status: "valid", signature48: hexToBytes(f.comprimida), randomness: hexToBytes(f.semilla) } : { status: "wrong-signature" };
}
