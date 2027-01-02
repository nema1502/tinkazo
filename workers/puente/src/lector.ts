/**
 * El lector independiente: abre una transacción ya firmada y la compara, campo por campo, con lo que se quiso hacer. No
 * usa nada de `sobre.ts`, que es el que la arma: si los dos se equivocaran, tendrían que equivocarse igual.
 *
 * Se corre antes de guardar lo firmado y otra vez antes de cada envío. Lo que no cuadra no sale.
 */
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import type { RedDeLlegada, RedDeOrigen } from "./redes";

/** Lo que tendría que decir la transacción. */
export interface LoPedido {
  red: RedDeOrigen;
  llegada: RedDeLlegada;
  /** La cuenta de paso, que es la que firma. */
  cuenta: string;
  /** La cuenta de Stellar que recibe. */
  destino: string;
  que: "permiso" | "pase";
  monto: bigint;
  nonce: number;
  topeDeComision: bigint;
}

export interface SobreLeido {
  cadena: bigint;
  nonce: bigint;
  propina: bigint;
  tope: bigint;
  gas: bigint;
  a: string;
  valor: bigint;
  datos: Uint8Array;
  accesos: number;
  firmante: string;
  numero: string;
}

type Nodo = Uint8Array | Nodo[];

const hex = (b: Uint8Array) => bytesToHex(b);
const entero = (b: Uint8Array): bigint => (b.length ? BigInt(`0x${hex(b)}`) : 0n);

/** Un nodo desde `i`, y dónde termina. Solo acepta la escritura más corta: la misma transacción no se puede escribir de dos formas. */
function nodo(b: Uint8Array, i: number): [Nodo, number] {
  const p = b[i];
  if (p === undefined) throw new Error("corto");
  if (p < 0x80) return [b.slice(i, i + 1), i + 1];
  const lista = p >= 0xc0;
  const base = lista ? 0xc0 : 0x80;
  let largo = p - base;
  let desde = i + 1;
  if (largo > 55) {
    const cuantos = largo - 55;
    const n = b.slice(desde, desde + cuantos);
    if (n.length !== cuantos || n[0] === 0 || cuantos > 4) throw new Error("largo");
    largo = Number(entero(n));
    if (largo < 56) throw new Error("largo");
    desde += cuantos;
  }
  const hasta = desde + largo;
  if (hasta > b.length) throw new Error("corto");
  if (!lista) {
    if (largo === 1 && (b[desde] as number) < 0x80) throw new Error("largo");
    return [b.slice(desde, hasta), hasta];
  }
  const hijos: Nodo[] = [];
  let k = desde;
  while (k < hasta) {
    const [h, fin] = nodo(b, k);
    hijos.push(h);
    k = fin;
  }
  if (k !== hasta) throw new Error("largo");
  return [hijos, hasta];
}

function sinLista(n: Nodo | undefined): Uint8Array {
  if (!(n instanceof Uint8Array)) throw new Error("forma");
  return n;
}
function numero(n: Nodo | undefined): bigint {
  const b = sinLista(n);
  if (b[0] === 0) throw new Error("cero-adelante");
  return entero(b);
}

/** La cabeza de una lista de `n` bytes, para volver a armar lo que se firmó con los bytes originales. */
function cabezaDeLista(n: number): number[] {
  if (n < 56) return [0xc0 + n];
  const largo: number[] = [];
  for (let x = n; x > 0; x = Math.floor(x / 256)) largo.unshift(x % 256);
  return [0xf7 + largo.length, ...largo];
}

/** Abre la transacción y averigua quién la firmó. Lanza si no tiene exactamente la forma de una de tipo 2. */
export function leerSobre(cruda: string): SobreLeido {
  if (!/^0x02(?:[0-9a-f]{2})+$/.test(cruda)) throw new Error("tipo");
  const b = Uint8Array.from((cruda.slice(2).match(/../g) ?? []).map((x) => Number.parseInt(x, 16)));
  const [raiz, fin] = nodo(b, 1);
  if (fin !== b.length || !Array.isArray(raiz) || raiz.length !== 12) throw new Error("forma");
  const accesos = raiz[8];
  if (!Array.isArray(accesos)) throw new Error("forma");
  // Lo que se firmó son los nueve primeros campos tal como están escritos.
  const paridad = numero(raiz[9]);
  const r = numero(raiz[10]);
  const s = numero(raiz[11]);
  if (paridad > 1n) throw new Error("paridad");
  const inicio = b.length - largoDeLaLista(b);
  let corte = inicio;
  for (let k = 0; k < 9; k++) corte = nodo(b, corte)[1];
  const campos = b.slice(inicio, corte);
  const firmado = Uint8Array.from([2, ...cabezaDeLista(campos.length), ...campos]);
  const firma = new secp256k1.Signature(r, s, Number(paridad));
  if (firma.hasHighS()) throw new Error("firma-alta");
  const publica = firma.recoverPublicKey(keccak_256(firmado)).toBytes(false);
  const a = sinLista(raiz[5]);
  if (a.length !== 20) throw new Error("destino");
  return {
    cadena: numero(raiz[0]),
    nonce: numero(raiz[1]),
    propina: numero(raiz[2]),
    tope: numero(raiz[3]),
    gas: numero(raiz[4]),
    a: `0x${hex(a)}`,
    valor: numero(raiz[6]),
    datos: sinLista(raiz[7]),
    accesos: accesos.length,
    firmante: `0x${hex(keccak_256(publica.slice(1)).slice(12))}`,
    numero: `0x${hex(keccak_256(b))}`,
  };
}

/** Cuántos bytes ocupan los campos de la lista de afuera, que empieza en el segundo byte. */
function largoDeLaLista(b: Uint8Array): number {
  const p = b[1] as number;
  return p <= 0xf7 ? p - 0xc0 : Number(entero(b.slice(2, 2 + p - 0xf7)));
}

/** Las palabras de 32 bytes que siguen a los cuatro primeros de una llamada. */
const palabraEn = (d: Uint8Array, i: number): Uint8Array => d.slice(4 + 32 * i, 36 + 32 * i);
const esDireccion = (p: Uint8Array, direccion: string): boolean => hex(p) === direccion.slice(2).padStart(64, "0");
/** El contrato de Stellar que dicen esos 32 bytes, escrito como se escribe en Stellar. */
const contratoDe = (p: Uint8Array): string => StrKey.encodeContract(p as never);

function revisarPermiso(d: Uint8Array, p: LoPedido): string | null {
  if (d.length !== 68 || hex(d.slice(0, 4)) !== "095ea7b3") return "llamada";
  if (!esDireccion(palabraEn(d, 0), p.red.mensajero)) return "permitido";
  return entero(palabraEn(d, 1)) === p.monto ? null : "monto";
}

/** El aviso: 24 ceros, versión 0, el largo y la cuenta, sin nada más. */
function revisarAviso(aviso: Uint8Array, destino: string): boolean {
  if (aviso.length !== 32 + destino.length || aviso.slice(0, 28).some((x) => x !== 0)) return false;
  return entero(aviso.slice(28, 32)) === BigInt(destino.length) && String.fromCharCode(...aviso.slice(32)) === destino;
}

function revisarPase(d: Uint8Array, p: LoPedido): string | null {
  const largo = 32 + p.destino.length;
  if (hex(d.slice(0, 4)) !== "779b432d" || d.length !== 4 + 32 * 9 + Math.ceil(largo / 32) * 32) return "llamada";
  if (entero(palabraEn(d, 0)) !== p.monto) return "monto";
  if (entero(palabraEn(d, 1)) !== BigInt(p.llegada.dominio)) return "dominio";
  if (contratoDe(palabraEn(d, 2)) !== p.llegada.reenviador) return "recibe";
  if (!esDireccion(palabraEn(d, 3), p.red.dolar)) return "moneda";
  if (contratoDe(palabraEn(d, 4)) !== p.llegada.reenviador) return "llama";
  if (entero(palabraEn(d, 5)) !== 0n) return "comision-de-circle";
  if (entero(palabraEn(d, 6)) !== 2000n) return "firmeza";
  if (entero(palabraEn(d, 7)) !== 256n || entero(palabraEn(d, 8)) !== BigInt(largo)) return "aviso";
  const desde = 4 + 32 * 9;
  if (!revisarAviso(d.slice(desde, desde + largo), p.destino) || d.slice(desde + largo).some((x) => x !== 0)) return "aviso";
  return null;
}

/**
 * Lo más que se firma de gas, para cada cosa. Lo medido son unos 175.000 para un pase y 55.000 para un permiso. Con un número
 * absurdo la red no toma la transacción, y como los reemplazos llevan el mismo gas, tampoco tomaría ninguno.
 */
export const TECHO_DE_GAS: Readonly<Record<LoPedido["que"], bigint>> = Object.freeze({ permiso: 120_000n, pase: 400_000n });

/**
 * Lo más que se puede ofrecer por unidad de gas, diga lo que diga la configuración o el libro: 5.000 gwei. En Polygon lo normal son
 * unos 300.
 */
export const TECHO_DE_COMISION = 5_000n * 1_000_000_000n;

/** Null si la transacción hace exactamente lo pedido. Si no, la palabra de lo primero que no cuadra. */
export function revisarSobre(cruda: string, numeroEsperado: string, p: LoPedido): string | null {
  let t: SobreLeido;
  try {
    t = leerSobre(cruda);
  } catch {
    return "ilegible";
  }
  if (t.numero !== numeroEsperado) return "numero";
  if (t.cadena !== BigInt(p.red.cadena)) return "cadena";
  if (t.firmante !== p.cuenta) return "firmante";
  if (t.nonce !== BigInt(p.nonce)) return "nonce";
  if (t.valor !== 0n || t.accesos !== 0) return "valor";
  if (t.propina > t.tope || t.tope > p.topeDeComision || t.tope > TECHO_DE_COMISION) return "comision";
  if (t.gas <= 0n || t.gas > TECHO_DE_GAS[p.que]) return "gas";
  if (t.a !== (p.que === "permiso" ? p.red.dolar : p.red.mensajero)) return "contrato";
  return p.que === "permiso" ? revisarPermiso(t.datos, p) : revisarPase(t.datos, p);
}
