import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";
import { TAG_DURABLE, TAG_EVENT, assertHash } from "./constantes";

/**
 * El número del evento (docs/protocolo-v3.md §5.1): `SHA-256(etiqueta ‖ XDR(organizadora) ‖ clave)`. La etiqueta es
 * `tinkazo-v3/durable` si se abre con la clave durable, y `tinkazo-v3/evento` si no.
 *
 * `XDR(organizadora)` es la dirección como valor de contrato (`ScVal` de tipo `Address`), que es lo que da
 * `Address::to_xdr` en el contrato: 4 bytes con el tipo de valor (18), 4 con el tipo de dirección (0 cuenta, 1 contrato) y,
 * para una cuenta, 4 bytes con el tipo de llave (0) y los 32 de la llave; para un contrato, los 32 bytes de su hash.
 *
 * Lee la dirección escrita (G… o C…) sin depender de la librería de Stellar: base32, la versión y la suma de control.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const VERSION_ACCOUNT = 6 << 3;
const VERSION_CONTRACT = 2 << 3;
const SCV_ADDRESS = 18;

export interface DecodedAddress {
  readonly kind: "account" | "contract";
  /** La llave pública de la cuenta o el hash del contrato: 32 bytes. */
  readonly raw: Uint8Array;
}

function crc16xmodem(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

function base32Decode(text: string): Uint8Array {
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of text) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new RangeError("la dirección tiene un carácter que no es de base32");
    value = ((value << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  // Lo que sobra tiene que ser relleno en cero: si no, la misma dirección tendría dos escrituras.
  if (bits >= 5 || (value & ((1 << bits) - 1)) !== 0) throw new RangeError("la dirección no termina donde debe");
  return Uint8Array.from(out);
}

/** Lee una dirección G… (cuenta) o C… (contrato). Cualquier otra cosa, o una suma de control mala, lanza. */
export function decodeAddress(address: string): DecodedAddress {
  if (address.length !== 56) throw new RangeError("una dirección tiene 56 caracteres");
  const bytes = base32Decode(address);
  if (bytes.length !== 35) throw new RangeError("una dirección tiene 35 bytes");
  const body = bytes.subarray(0, 33);
  const crc = crc16xmodem(body);
  if (bytes[33] !== (crc & 0xff) || bytes[34] !== crc >> 8) throw new RangeError("la suma de control de la dirección no da");
  const version = bytes[0];
  const raw = Uint8Array.from(bytes.subarray(1, 33));
  if (version === VERSION_ACCOUNT) return { kind: "account", raw };
  if (version === VERSION_CONTRACT) return { kind: "contract", raw };
  throw new RangeError("solo una cuenta (G) o un contrato (C) pueden organizar");
}

const be32 = (n: number): Uint8Array => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
};

/** La dirección como `ScVal` de tipo `Address`, en XDR. */
export function addressScValXdr(address: string): Uint8Array {
  const { kind, raw } = decodeAddress(address);
  if (kind === "account") return concatBytes(be32(SCV_ADDRESS), be32(0), be32(0), raw);
  return concatBytes(be32(SCV_ADDRESS), be32(1), raw);
}

/**
 * El número del evento, en hexadecimal. La clave son 32 bytes en hexadecimal, en minúsculas. `durable` dice si se abre con
 * `DURABLE_KEY`: al comprobar un recibo sale de las banderas del sobre de apertura, nunca de lo que diga el recibo.
 */
export function eventId(organizer: string, keyHex: string, durable: boolean): string {
  assertHash(keyHex, "la clave");
  return bytesToHex(sha256(concatBytes(new TextEncoder().encode(durable ? TAG_DURABLE : TAG_EVENT), addressScValXdr(organizer), hexToBytes(keyHex))));
}
