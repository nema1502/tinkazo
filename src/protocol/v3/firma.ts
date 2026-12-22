import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { DST, QUICKNET } from "../quicknet";

/**
 * La firma de drand como la recibe el contrato v3: el punto G1 sin comprimir, 96 bytes `x ‖ y` (docs/protocolo-v3.md §10).
 *
 * Una firma se acepta o se rechaza, y nunca hay dos semillas válidas para una ronda. El rechazo tiene dos formas:
 * - `error-8`: lo que el contrato tiene que poder decir con su error 8 sin cortar la llamada. Banderas prendidas, `x` o `y`
 *   que no son menores que `p`, o un punto válido que no es la firma de esa ronda.
 * - `rejected`: un punto que no está en la curva o en el subgrupo. Al contrato le basta con no aceptarlo: puede dar el error
 *   8 o cortar la llamada, y en los dos casos no se graba nada.
 */

const G1 = bls12_381.G1.Point;
const G2 = bls12_381.G2.Point;
const P = bls12_381.fields.Fp.ORDER;
const HALF = (P - 1n) / 2n;

const toBig = (bytes: Uint8Array): bigint => {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  return n;
};

export type SignatureCheck =
  | { readonly status: "valid"; readonly signature48: Uint8Array; readonly randomness: Uint8Array }
  | { readonly status: "error-8"; readonly reason: "flags" | "not-reduced" | "not-the-signature" }
  | { readonly status: "rejected"; readonly reason: "length" | "not-on-curve" | "not-in-subgroup" };

/** Comprime un punto ya revisado como en docs/protocolo.md §6: `x` con la bandera de compresión y la de signo. */
export function compressG1(signature96: Uint8Array): Uint8Array {
  if (signature96.length !== 96) throw new RangeError("el punto sin comprimir tiene 96 bytes");
  const out = Uint8Array.from(signature96.subarray(0, 48));
  out[0] = ((out[0] as number) & 0x1f) | 0x80;
  if (toBig(signature96.subarray(48)) > HALF) out[0] = (out[0] as number) | 0x20;
  return out;
}

/** Lo contrario: el punto entero de una firma de 48 bytes, como viene en el recibo, o null si no es un punto. */
export function uncompressG1(signature48: Uint8Array): Uint8Array | null {
  if (signature48.length !== 48) return null;
  try {
    return G1.fromBytes(signature48).toBytes(false);
  } catch {
    return null;
  }
}

/** El mensaje que firma drand para una ronda u64: `SHA-256(BE64(ronda))`, sin perder precisión por encima de 2^53. */
function roundMessage64(round: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, round);
  return sha256(b);
}

/** Revisa la firma de `round`, en el orden que sigue el contrato: forma, cuerpo, curva y subgrupo, y la firma misma. */
export function checkSignature(round: bigint | number, signature96: Uint8Array): SignatureCheck {
  if (signature96.length !== 96) return { status: "rejected", reason: "length" };
  if (((signature96[0] as number) & 0xe0) !== 0) return { status: "error-8", reason: "flags" };
  const x = toBig(signature96.subarray(0, 48));
  const y = toBig(signature96.subarray(48));
  if (x >= P || y >= P) return { status: "error-8", reason: "not-reduced" };
  // (0, 0) no está en la curva (0 ≠ 4). La librería lo lee como el punto en el infinito: se descarta antes.
  if (!isOnCurve(x, y)) return { status: "rejected", reason: "not-on-curve" };
  const point = G1.fromAffine({ x, y });
  if (point.is0()) return { status: "rejected", reason: "not-on-curve" };
  if (!point.isTorsionFree()) return { status: "rejected", reason: "not-in-subgroup" };
  const h = bls12_381.shortSignatures.hash(roundMessage64(BigInt(round)), DST);
  if (!bls12_381.shortSignatures.verify(point, h, G2.fromHex(QUICKNET.publicKey))) return { status: "error-8", reason: "not-the-signature" };
  const signature48 = compressG1(signature96);
  return { status: "valid", signature48, randomness: sha256(signature48) };
}

/** `y² = x³ + 4` en el cuerpo de BLS12-381. */
function isOnCurve(x: bigint, y: bigint): boolean {
  const Fp = bls12_381.fields.Fp;
  return Fp.eql(Fp.sqr(y), Fp.add(Fp.mul(Fp.sqr(x), x), 4n));
}
