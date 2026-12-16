/**
 * La entrada de autorización del sello, armada en el navegador y sin red (decisión 8 del diseño), y los tiempos del sello
 * con la llave (decisión 9). Pura: el reloj y el azar entran como argumentos.
 *
 *   entrada = credenciales de dirección V2 { la C, un nonce de 8 bytes al azar, vencimiento, firma vacía }
 *             raíz: `seal` del contrato oficial de la red con [C, huella, cantidad, ganadores, ronda, meta], sin subllamadas
 *   func    = la misma llamada como HostFunction: lo que el portero arma en su transacción
 *
 * La ronda, el nonce y el vencimiento se fijan en el toque, sin esperar nada: la ronda va dentro de lo que se firma, así que
 * otra ronda es otra firma y otro toque.
 */
import { Address, StrKey, xdr } from "@stellar/stellar-sdk/base";
import { roundTime } from "../protocol/quicknet-hora";
import { targetRound } from "../protocol/quicknet";
import type { RedDeLlave } from "./red-base";

/** El margen de la ronda con la llave: el portero, el desbloqueo y los 30 s que pide el contrato. */
export const MARGEN_CON_LLAVE_S = 90;
/** Lo que se suma si el último desbloqueo en este aparato tardó más de 20 s. */
export const MARGEN_LENTO_S = 45;
/** Lo que tiene que quedar hasta la ronda después del desbloqueo para mandar el sello (si no, fallo F6). */
export const MINIMO_PARA_MANDAR_S = 55;
/** Cuántos ledgers vive la firma, contados desde el último ledger estimado. */
export const VIDA_DE_LA_FIRMA_LEDGERS = 60;
/** Un ledger cada 6 s para estimar cuántos pasaron desde la última lectura: del lado corto. */
export const SEGUNDOS_POR_LEDGER = 6;
/** Cada cuánto se relee el ledger con la pantalla a la vista, y desde cuándo una lectura está vieja (el botón vuelve a Revisando). */
export const RELEER_LEDGER_MS = 20_000;
export const LECTURA_VIEJA_MS = 60_000;
/** Lo que mide la meta del sello como mucho: bytes de UTF-8, como la mide el contrato (`MAX_META_LEN` y `String::len`). */
export const MAX_META = 160;

/** El margen de la ronda en este aparato. */
export const margenDelSello = (lento: boolean): number => MARGEN_CON_LLAVE_S + (lento ? MARGEN_LENTO_S : 0);

/** El tiempo de espera del desbloqueo: el margen menos 60 s, en milisegundos. */
export const tiempoDelDesbloqueoMs = (margenS: number): number => Math.max(1, margenS - 60) * 1000;

/** La ronda del sello: la primera que nace al menos `margenS` segundos después de `ahoraMs`. */
export const rondaDelSello = (ahoraMs: number, margenS: number): number => targetRound(Math.floor(ahoraMs / 1000), margenS);

/** Si todavía se puede mandar el sello de esta ronda: le quedan al menos 55 s. */
export const quedaParaMandar = (ronda: number, ahoraMs: number): boolean => roundTime(ronda) - ahoraMs / 1000 >= MINIMO_PARA_MANDAR_S;

/** Una lectura del último ledger y el momento en que se hizo. */
export interface Lectura {
  ledger: number;
  leidoEn: number;
}

/** Si la lectura todavía sirve para firmar (tiene 60 s o menos). */
export const lecturaVigente = (l: Lectura, ahoraMs: number): boolean => ahoraMs - l.leidoEn >= 0 && ahoraMs - l.leidoEn <= LECTURA_VIEJA_MS;

/** El vencimiento de la firma: el último ledger leído, más los que pasaron estimados a uno cada 6 s, más 60. */
export function vencimientoDeLaFirma(l: Lectura, ahoraMs: number): number {
  const pasados = Math.max(0, Math.floor((ahoraMs - l.leidoEn) / (SEGUNDOS_POR_LEDGER * 1000)));
  return l.ledger + pasados + VIDA_DE_LA_FIRMA_LEDGERS;
}

/** Un nonce de 8 bytes al azar, como entero de 64 bits con signo (el tipo del nonce de la entrada). */
export function nonceAlAzar(azar: Pick<Crypto, "getRandomValues"> = globalThis.crypto): bigint {
  const b = azar.getRandomValues(new Uint8Array(8));
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  return BigInt.asIntN(64, n);
}

/** Lo que se sella: la lista ya cerrada. */
export interface DatosDelSello {
  /** La cuenta de sellar (C…): queda como organizadora. */
  cuenta: string;
  /** La huella de la lista: 32 bytes. */
  huella: Uint8Array;
  cantidad: number;
  ganadores: number;
  ronda: number;
  meta: string;
}

const esU32 = (n: number): boolean => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;

const codificador = new TextEncoder();

/** Lo que mide un texto en la cadena: sus bytes de UTF-8. Una tilde o una eñe son dos, un emoji cuatro. */
export const bytesDeLaMeta = (texto: string): number => codificador.encode(texto).length;

/** Si cada sustituto (la mitad de un carácter de dos unidades) tiene su pareja: uno suelto saldría en la cadena como otro carácter. */
export function metaBienFormada(texto: string): boolean {
  for (let i = 0; i < texto.length; i++) {
    const u = texto.charCodeAt(i);
    if (u >= 0xd800 && u <= 0xdbff) {
      const siguiente = texto.charCodeAt(i + 1);
      if (!(siguiente >= 0xdc00 && siguiente <= 0xdfff)) return false;
      i++;
    } else if (u >= 0xdc00 && u <= 0xdfff) return false;
  }
  return true;
}

/** Los caracteres de un texto como los ve una persona (una letra con su tilde, un emoji compuesto); sin el segmentador, cada punto de código. */
function caracteresDe(texto: string): Iterable<string> {
  const Segmentador = (Intl as { Segmenter?: new (l?: string, o?: { granularity: "grapheme" }) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
  if (typeof Segmentador !== "function") return texto;
  return Array.from(new Segmentador(undefined, { granularity: "grapheme" }).segment(texto), (s) => s.segment);
}

/**
 * La meta recortada a `max` bytes de UTF-8 sin partir un carácter: se corta antes del primero que no entra entero. Un
 * sustituto suelto pasa a U+FFFD, que es lo que escribiría la cadena, así que lo que se firma es lo que queda guardado.
 */
export function recortarMeta(texto: string, max = MAX_META): string {
  let salida = "";
  let bytes = 0;
  for (const caracter of caracteresDe(texto)) {
    const limpio = metaBienFormada(caracter) ? caracter : caracter.replace(/[\uD800-\uDFFF]/g, "\uFFFD");
    const largo = bytesDeLaMeta(limpio);
    if (bytes + largo > max) break;
    salida += limpio;
    bytes += largo;
  }
  return salida;
}

/** Lanza si los datos no se pueden sellar: no se arma nada a medias. */
export function revisarDatos(d: DatosDelSello): void {
  if (!StrKey.isValidContract(d.cuenta)) throw new Error("sello-cuenta");
  if (!(d.huella instanceof Uint8Array) || d.huella.length !== 32) throw new Error("sello-huella");
  if (!esU32(d.cantidad) || d.cantidad < 1) throw new Error("sello-cantidad");
  if (!esU32(d.ganadores) || d.ganadores < 1 || d.ganadores > d.cantidad) throw new Error("sello-ganadores");
  if (!Number.isSafeInteger(d.ronda) || d.ronda < 1) throw new Error("sello-ronda");
  if (typeof d.meta !== "string" || !metaBienFormada(d.meta) || bytesDeLaMeta(d.meta) > MAX_META) throw new Error("sello-meta");
}

/** Los argumentos de `seal`, con el orden y los tipos de `contracts/raffle/src/lib.rs`. */
export function argumentosDelSello(d: DatosDelSello): xdr.ScVal[] {
  revisarDatos(d);
  return [
    xdr.ScVal.scvAddress(Address.fromString(d.cuenta).toScAddress()),
    xdr.ScVal.scvBytes(d.huella),
    xdr.ScVal.scvU32(d.cantidad),
    xdr.ScVal.scvU32(d.ganadores),
    xdr.ScVal.scvU64(BigInt(d.ronda)),
    xdr.ScVal.scvString(d.meta),
  ];
}

export interface SelloArmado {
  /** La llamada, como la arma el portero en su transacción. */
  func: xdr.HostFunction;
  /** La entrada sin firmar: credenciales V2 de la C, el nonce, vencimiento 0 y firma vacía. */
  entrada: xdr.SorobanAuthorizationEntry;
  nonce: bigint;
}

/**
 * La llamada a `seal` y su entrada de autorización, para el contrato oficial de la red de `fila`. Sin red. La meta se recorta
 * a 160 bytes sin partir un carácter (`recortarMeta`), como recorta el resto del sitio, pero medida como la mide el contrato.
 */
export function armarSello(fila: Pick<RedDeLlave, "contrato">, d: DatosDelSello, nonce: bigint): SelloArmado {
  const args = argumentosDelSello({ ...d, meta: typeof d.meta === "string" ? recortarMeta(d.meta) : d.meta });
  if (BigInt.asIntN(64, nonce) !== nonce) throw new Error("sello-nonce");
  const llamada = new xdr.InvokeContractArgs({ contractAddress: Address.fromString(fila.contrato).toScAddress(), functionName: "seal", args });
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(llamada), subInvocations: [] });
  const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(d.cuenta).toScAddress(), nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
  return {
    func: xdr.HostFunction.hostFunctionTypeInvokeContract(llamada),
    entrada: new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales), rootInvocation: raiz }),
    nonce,
  };
}
