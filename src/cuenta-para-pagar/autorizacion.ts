/**
 * Lo que firma la huella de quien compra, y cómo viaja esa firma. Son tres cuentas, una adentro de la otra:
 *
 *  1. Lo que se autoriza: mover ese monto de dólares de su cuenta a ese destino, con ese número y hasta ese día. El número hace que se cobre
 *     una sola vez.
 *  2. Eso mismo, atado a la cuenta de la persona. Es el desafío que firma la huella.
 *  3. El sobre: la firma con lo que la cuenta necesita para comprobarla.
 *
 * La constancia es lo mismo con un texto en lugar de un pago: prueba que la cuenta es suya y no mueve nada.
 */
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { aHex, bytes, deHex, juntar, palabra, resumen } from "./abi";
import { LLAMADAS } from "./red";
import { type ClaveDeRed, redDe } from "./redes";

/** Un pago autorizado. Los montos van en millonésimas de dólar y `hasta` en segundos. */
export interface Pago {
  cuenta: string;
  destino: string;
  monto: number;
  /** 32 bytes al azar, con `0x`. */
  numero: string;
  hasta: number;
  /** En qué red. Sin decirla, Polygon: es la única del QR. */
  red?: ClaveDeRed;
}

const DOMINIO = resumen("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
const PAGO = resumen("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)");
const DE_LA_CUENTA = resumen("CoinbaseSmartWalletMessage(bytes32 hash)");

const dominio = (red: number, nombre: string, version: string, contrato: string): Uint8Array => resumen(juntar(DOMINIO, resumen(nombre), resumen(version), palabra(red), palabra(contrato)));
const atado = (donde: Uint8Array, que: Uint8Array): Uint8Array => resumen(juntar(Uint8Array.of(0x19, 0x01), donde, que));

/** El resumen de un pago, como lo arma el contrato del dólar. */
export function resumenDelPago(p: Pago): Uint8Array {
  const red = redDe(p.red);
  return atado(dominio(red.numero, red.seLlama, "2", red.dolar), resumen(juntar(PAGO, palabra(p.cuenta), palabra(p.destino), palabra(p.monto), palabra(0), palabra(p.hasta), palabra(p.numero))));
}

/** El resumen de la constancia, con el prefijo de siempre. */
export function resumenDeLaConstancia(texto: string): Uint8Array {
  const b = utf8ToBytes(texto);
  return resumen(juntar(utf8ToBytes(`\x19Ethereum Signed Message:\n${b.length}`), b));
}

/** Lo que la huella firma: uno de los dos resúmenes de arriba, atado a la cuenta de la persona. Es el desafío de `navigator.credentials.get`. */
export const desafioPara = (cuenta: string, que: Uint8Array, red?: ClaveDeRed): Uint8Array => atado(dominio(redDe(red).numero, "Coinbase Smart Wallet", "1", cuenta), resumen(juntar(DE_LA_CUENTA, que)));

/** El texto de la constancia. Dice de quién es la cuenta sin decir quién es la persona. */
export const textoDeLaConstancia = (cuenta: string, numero: string): string => `Esta cuenta para pagar en Tinkazo es mía.\nCuenta: ${cuenta.toLowerCase()}\nNúmero: ${numero}`;

/** Una firma de la huella como la devuelve el navegador, con la firma ya en 64 bytes. */
export interface FirmaDeLaHuella {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  firma: Uint8Array;
}

/** La firma como la lee la cuenta. `lugar`: cuál de las dueñas firmó. Los lugares del texto se buscan: cada navegador lo escribe a su modo. */
export function sobre(f: FirmaDeLaHuella, lugar: number): string {
  const cliente = new TextDecoder().decode(f.clientDataJSON);
  const desafio = cliente.indexOf('"challenge"');
  const tipo = cliente.indexOf('"type"');
  // Con letras de más de un byte, el lugar en el texto no es el lugar en los bytes.
  if (f.firma.length !== 64 || desafio < 0 || tipo < 0 || cliente.length !== f.clientDataJSON.length) throw new Error("firma");
  const autenticador = bytes(f.authenticatorData);
  const deLaHuella = juntar(
    palabra(32),
    palabra(192),
    palabra(192 + autenticador.length),
    palabra(desafio),
    palabra(tipo),
    f.firma.slice(0, 32),
    f.firma.slice(32),
    autenticador,
    bytes(f.clientDataJSON),
  );
  return aHex(juntar(palabra(32), palabra(lugar), palabra(64), bytes(deLaHuella)));
}

/** La llamada que cobra un pago autorizado. La puede mandar cualquiera: el destino y el monto van firmados. */
export const llamadaDeCobrar = (p: Pago, firma: string): Uint8Array =>
  juntar(deHex(LLAMADAS.cobrar), palabra(p.cuenta), palabra(p.destino), palabra(p.monto), palabra(0), palabra(p.hasta), palabra(p.numero), palabra(224), bytes(deHex(firma)));

/** La pregunta a la cuenta: si esa firma vale para ese resumen. */
export const llamadaDeVale = (que: Uint8Array, firma: string): Uint8Array => juntar(deHex(LLAMADAS.vale), que, palabra(64), bytes(deHex(firma)));

/** La pregunta al dólar: si ese número ya se usó. */
export const llamadaDeUsado = (cuenta: string, numero: string): Uint8Array => juntar(deHex(LLAMADAS.usado), palabra(cuenta), palabra(numero));
