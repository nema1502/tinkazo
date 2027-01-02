/**
 * Lo que dice Circle y lo que dejó escrito la quema, leídos byte por byte y comparados con lo pedido. El formato es el de
 * CCTP V2: https://developers.circle.com/cctp/references/technical-guide ("Message format").
 *
 * La respuesta del servicio de Circle trae también una versión ya traducida, pero en Stellar viene con las cuentas vacías.
 * Acá se lee solo el mensaje crudo, que es lo que firma Circle y lo que usa el contrato.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import { deHex, esHex } from "./octetos";
import type { RedDeLlegada, RedDeOrigen } from "./redes";

/** DepositForBurn(address,uint256,address,bytes32,uint32,bytes32,bytes32,uint256,uint32,bytes) */
const QUEMA = "0x0c8c1cbdc5190613ebd485511d4e2812cfa45eecb79d845893331fedad5130a5";
const CABECERA = 148;
const CUERPO = 228;

/** El pase que se pidió, contra el que se compara todo. */
export interface PasePedido {
  red: RedDeOrigen;
  llegada: RedDeLlegada;
  cuenta: string;
  destino: string;
  monto: bigint;
}

export interface Registro {
  address: string;
  topics: string[];
  data: string;
}

const entero = (b: Uint8Array): bigint => BigInt(`0x${bytesToHex(b) || "0"}`);
const esDireccion = (b: Uint8Array, direccion: string): boolean => bytesToHex(b) === direccion.slice(2).padStart(64, "0");
const esContrato = (b: Uint8Array, contrato: string): boolean => b.length === 32 && StrKey.encodeContract(b as never) === contrato;

/** La cuenta que nombra el aviso, o null si no tiene exactamente la forma que lee el reenviador. */
export function cuentaDelAviso(aviso: Uint8Array): string | null {
  if (aviso.length < 32 || aviso.slice(0, 28).some((x) => x !== 0)) return null;
  const largo = Number(entero(aviso.slice(28, 32)));
  return aviso.length === 32 + largo ? String.fromCharCode(...aviso.slice(32)) : null;
}

/** El número que Circle le puso al mensaje: con él, Stellar sabe si ya se usó. Con `0x`. */
export const nonceDelMensaje = (mensaje: string): string => `0x${mensaje.slice(2 + 24, 2 + 88).toLowerCase()}`;

/** Null si el mensaje de Circle dice exactamente lo que se pidió. Si no, la palabra de lo primero que no cuadra. */
export function revisarMensaje(mensaje: string, p: PasePedido): string | null {
  if (!esHex(mensaje)) return "ilegible";
  const b = deHex(mensaje);
  if (b.length < CABECERA + CUERPO) return "corto";
  const t = (desde: number, largo: number) => b.slice(desde, desde + largo);
  const c = (desde: number, largo: number) => t(CABECERA + desde, largo);
  if (entero(t(0, 4)) !== 1n || entero(c(0, 4)) !== 1n) return "version";
  if (entero(t(4, 4)) !== BigInt(p.red.dominio)) return "origen";
  if (entero(t(8, 4)) !== BigInt(p.llegada.dominio)) return "dominio";
  if (entero(t(12, 32)) === 0n) return "nonce";
  if (!esDireccion(t(44, 32), p.red.mensajero)) return "mensajero";
  if (!esContrato(t(76, 32), p.llegada.acunador)) return "atiende";
  if (!esContrato(t(108, 32), p.llegada.reenviador)) return "llama";
  if (entero(t(140, 4)) !== 2000n || entero(t(144, 4)) < 2000n) return "firmeza";
  if (!esDireccion(c(4, 32), p.red.dolar)) return "moneda";
  if (!esContrato(c(36, 32), p.llegada.reenviador)) return "recibe";
  if (entero(c(68, 32)) !== p.monto) return "monto";
  if (!esDireccion(c(100, 32), p.cuenta)) return "cuenta";
  if (entero(c(132, 32)) !== 0n || entero(c(164, 32)) !== 0n) return "comision-de-circle";
  if (cuentaDelAviso(b.slice(CABECERA + CUERPO)) !== p.destino) return "destino";
  // Va último, así quiere decir que todo lo demás es lo pedido: no se perdió nada y hay que pedir otro comprobante.
  return entero(c(196, 32)) === 0n ? null : "vence";
}

/** El comprobante son una o más firmas de 65 bytes. Si son las de Circle lo comprueba el contrato de Stellar. */
export const esComprobante = (x: unknown): x is string => esHex(x) && x.length > 2 && (x.length - 2) % 130 === 0;

/** Null si entre los registros de la transacción está la quema pedida, y una sola. */
export function revisarQuema(registros: readonly Registro[], p: PasePedido): string | null {
  const quemas = registros.filter((r) => r.address.toLowerCase() === p.red.mensajero && r.topics[0]?.toLowerCase() === QUEMA);
  const q = quemas[0];
  if (!q || quemas.length !== 1) return "sin-quema";
  const [, moneda, quien, firmeza] = q.topics;
  if (!esHex(q.data) || q.topics.length !== 4 || ![moneda, quien, firmeza].every((x) => esHex(x) && x.length === 66)) return "ilegible";
  if (!esDireccion(deHex(moneda as string), p.red.dolar)) return "moneda";
  if (!esDireccion(deHex(quien as string), p.cuenta)) return "cuenta";
  if (entero(deHex(firmeza as string)) !== 2000n) return "firmeza";
  const d = deHex(q.data);
  const w = (i: number) => d.slice(32 * i, 32 * i + 32);
  if (d.length < 32 * 8) return "corto";
  if (entero(w(0)) !== p.monto) return "monto";
  if (!esContrato(w(1), p.llegada.reenviador)) return "recibe";
  if (entero(w(2)) !== BigInt(p.llegada.dominio)) return "dominio";
  if (!esContrato(w(3), p.llegada.acunador)) return "atiende";
  if (!esContrato(w(4), p.llegada.reenviador)) return "llama";
  if (entero(w(5)) !== 0n) return "comision-de-circle";
  if (entero(w(6)) !== 224n) return "ilegible";
  const largo = entero(w(7));
  if (largo > 1024n) return "ilegible";
  return cuentaDelAviso(d.slice(256, 256 + Number(largo))) === p.destino ? null : "destino";
}
