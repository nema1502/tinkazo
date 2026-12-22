import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { arrivalsHash, assertHash } from "../protocol/v3";
import type { EventoV3 } from "./estado";
import type { HuellaDeLosQueLlegan } from "./lineas";

/**
 * La sal de quienes llegan en una tanda (docs/protocolo-v3.md §6), sacada del secreto del evento. No se guarda: el sello y el recibo
 * la piden con esta misma función. Es otra en cada tanda, y con las sales de un recibo no se puede volver al secreto.
 */
export function salDeLaTanda(secreto: string, tanda: number): string {
  assertHash(secreto, "el secreto del evento");
  const numero = new Uint8Array(4);
  new DataView(numero.buffer).setUint32(0, tanda);
  return bytesToHex(hmac(sha256, hexToBytes(secreto), concatBytes(utf8ToBytes("tinkazo-v3/sal"), numero)));
}

/** La huella de quienes llegan, para el plan de una tanda de este evento. */
export const huellaDeLosQueLlegan =
  (e: Pick<EventoV3, "secreto">): HuellaDeLosQueLlegan =>
  (lineas, tanda) =>
    arrivalsHash(lineas, salDeLaTanda(e.secreto, tanda));
