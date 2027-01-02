/**
 * Arma los bytes de las dos únicas transacciones del puente en la red de origen: el permiso y el pase. No firma nada y no
 * llama a nadie. Lo que se arma acá lo relee `lector.ts`, que no usa nada de este archivo.
 *
 * El formato de la transacción es el tipo 2 (https://eips.ethereum.org/EIPS/eip-1559) y el del aviso, el que pide el
 * reenviador de Circle (https://developers.circle.com/cctp/references/stellar, "Hook format").
 */
import { keccak_256 } from "@noble/hashes/sha3.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import { aHex, deHex, juntar } from "./octetos";
import type { RedDeLlegada, RedDeOrigen } from "./redes";

/** approve(address,uint256) */
const PERMISO = "095ea7b3";
/** depositForBurnWithHook(uint256,uint32,bytes32,address,bytes32,uint256,uint32,bytes) */
const PASE = "779b432d";
/** La firmeza de un pase normal: Circle firma recién con el bloque terminado, y el comprobante no vence. */
export const FIRMEZA = 2000;

/** Lo que se paga por una transacción y en qué lugar de la cuenta va. */
export interface Comision {
  nonce: number;
  /** Por unidad de gas. */
  propina: bigint;
  tope: bigint;
  gas: bigint;
}

/** El número de una transacción firmada, que se sabe antes de mandarla. */
export const numeroDe = (cruda: Uint8Array): string => aHex(keccak_256(cruda));

function minimo(n: bigint): Uint8Array {
  if (n === 0n) return new Uint8Array(0);
  const h = n.toString(16);
  return deHex(h.length % 2 ? `0${h}` : h);
}

function cabeza(largo: number, base: number): Uint8Array {
  if (largo < 56) return Uint8Array.of(base + largo);
  const n = minimo(BigInt(largo));
  return juntar(Uint8Array.of(base + 55 + n.length), n);
}

type Campo = bigint | Uint8Array | Campo[];

function rlp(x: Campo): Uint8Array {
  if (Array.isArray(x)) {
    const dentro = juntar(...x.map(rlp));
    return juntar(cabeza(dentro.length, 0xc0), dentro);
  }
  const b = typeof x === "bigint" ? minimo(x) : x;
  return b.length === 1 && (b[0] as number) < 0x80 ? b : juntar(cabeza(b.length, 0x80), b);
}

const palabra = (n: bigint | number): Uint8Array => deHex(BigInt(n).toString(16).padStart(64, "0"));
const palabraDe = (direccion: string): Uint8Array => deHex(direccion.slice(2).padStart(64, "0"));

/** Deja que el mensajero de Circle tome hasta `monto` de la cuenta que firma. */
export function datosDelPermiso(red: RedDeOrigen, monto: bigint): Uint8Array {
  return juntar(deHex(PERMISO), palabraDe(red.mensajero), palabra(monto));
}

/** Lo que lee el reenviador en Stellar: 24 ceros, la versión 0, el largo y la cuenta escrita tal cual. */
export function avisoPara(cuenta: string): Uint8Array {
  const texto = new TextEncoder().encode(cuenta);
  return juntar(new Uint8Array(24), new Uint8Array(4), palabra(texto.length).slice(28), texto);
}

/** El pase: quema `monto` en la red de origen y deja dicho a qué cuenta de Stellar va. Sin comisión para Circle. */
export function datosDelPase(red: RedDeOrigen, llegada: RedDeLlegada, destino: string, monto: bigint): Uint8Array {
  const reenviador = Uint8Array.from(StrKey.decodeContract(llegada.reenviador));
  const aviso = avisoPara(destino);
  const relleno = new Uint8Array((32 - (aviso.length % 32)) % 32);
  return juntar(
    deHex(PASE),
    palabra(monto),
    palabra(llegada.dominio),
    reenviador,
    palabraDe(red.dolar),
    reenviador,
    palabra(0),
    palabra(FIRMEZA),
    palabra(256),
    palabra(aviso.length),
    aviso,
    relleno,
  );
}

const camposDe = (cadena: number, c: Comision, a: string, datos: Uint8Array): Campo[] => [BigInt(cadena), BigInt(c.nonce), c.propina, c.tope, c.gas, deHex(a), 0n, datos, []];

/** Lo que se firma: la transacción sin su firma. */
export function sobreSinFirma(cadena: number, c: Comision, a: string, datos: Uint8Array): Uint8Array {
  return juntar(Uint8Array.of(2), rlp(camposDe(cadena, c, a, datos)));
}

/** La transacción entera, lista para mandar. */
export function sobreConFirma(cadena: number, c: Comision, a: string, datos: Uint8Array, firma: { paridad: number; r: bigint; s: bigint }): Uint8Array {
  return juntar(Uint8Array.of(2), rlp([...camposDe(cadena, c, a, datos), BigInt(firma.paridad), firma.r, firma.s]));
}
