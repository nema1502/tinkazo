/**
 * Leer entero lo que se va a firmar, y lo que se va a mandar, contra la lista cerrada de `armar.ts`.
 *
 * No hay una lista de cosas prohibidas que se pueda quedar corta. De los bytes se sacan los pocos datos que cambian (la cuenta, a dónde, cuánto
 * y el costo), se arma de nuevo la llamada con esos datos y se comparan las dos byte a byte. Un argumento de más, otro contrato o una llamada
 * colgada debajo dan otros bytes, y no pasan.
 *
 * Se usa en tres momentos: antes de pedir la huella, con lo que la persona está viendo; antes de mandar lo ya firmado, también si lo firmó otra
 * persona; y antes de que otra billetera firme el sobre que paga el envío.
 */
import { Address, Transaction, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { autorizacionDe, funcionDe, type Llamada } from "./armar";
import type { RedDeDolares } from "./redes";

const iguales = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

const direccionDe = (v: xdr.ScVal | undefined): string | null =>
  v?.type === "scvAddress" && (v.address.type === "scAddressTypeContract" || v.address.type === "scAddressTypeAccount") ? Address.fromScAddress(v.address).toString() : null;
const enteroDe = (v: xdr.ScVal | undefined): bigint | null => (v?.type === "scvI128" ? (BigInt(v.i128.hi) << 64n) | BigInt(v.i128.lo) : null);
const bloqueDe = (v: xdr.ScVal | undefined): number | null => (v?.type === "scvU32" ? v.u32 : null);
const bytesDe = (v: xdr.ScVal | undefined): Uint8Array | null => (v?.type === "scvBytes" ? v.bytes.toBytes() : null);

/** Lo que una invocación dice ser, sin creerle todavía. */
function loQueDice(red: RedDeDolares, i: xdr.InvokeContractArgs): Llamada | null {
  const contrato = Address.fromScAddress(i.contractAddress).toString();
  const funcion = String(i.functionName);
  const [a, b, c, d, , , g] = i.args;
  const cuenta = direccionDe(a);
  if (!cuenta) return null;
  if (contrato === red.dolar && funcion === "transfer") {
    const destino = direccionDe(b), monto = enteroDe(c);
    if (!destino || monto === null) return null;
    return destino === cuenta && monto === 0n ? { que: "probar", cuenta } : { que: "mandar", cuenta, a: destino, monto };
  }
  if (contrato === red.dolar && funcion === "approve") {
    const monto = enteroDe(c), hasta = bloqueDe(d);
    return monto === null || hasta === null ? null : { que: "permitir", cuenta, monto, hasta };
  }
  if (contrato === red.puente && funcion === "deposit_for_burn_with_hook") {
    const monto = enteroDe(b), destino = bytesDe(d), costo = enteroDe(g);
    if (monto === null || destino?.length !== 32 || costo === null) return null;
    return { que: "cruzar", cuenta, a: `0x${Array.from(destino.subarray(12), (n) => n.toString(16).padStart(2, "0")).join("")}`, monto, costo };
  }
  return null;
}

/** Qué llamada es, o null si no es exactamente una de las cuatro. */
export function leerLlamada(red: RedDeDolares, f: xdr.HostFunction): Llamada | null {
  try {
    if (f.type !== "hostFunctionTypeInvokeContract") return null;
    const dice = loQueDice(red, f.invokeContract);
    return dice && iguales(funcionDe(red, dice).toXdr(), f.toXdr()) ? dice : null;
  } catch {
    return null;
  }
}

/** Dos llamadas son la misma si se escriben igual. La dirección de Base se puede escribir con mayúsculas o sin ellas. */
export function esLaMisma(red: RedDeDolares, a: Llamada, b: Llamada): boolean {
  try {
    return iguales(funcionDe(red, a).toXdr(), funcionDe(red, b).toXdr());
  } catch {
    return false;
  }
}

/** Una autorización leída: qué llamada permite, con qué número de un solo uso, hasta qué bloque vale y si ya está firmada. */
export interface Autorizacion {
  llamada: Llamada;
  numero: bigint;
  hasta: number;
  firmada: boolean;
}

/** La autorización de una de las cuatro llamadas, de la misma cuenta que la firma y sin nada colgado debajo. Cualquier otra, null. */
export function leerAutorizacion(red: RedDeDolares, entrada: xdr.SorobanAuthorizationEntry): Autorizacion | null {
  try {
    const c = entrada.credentials;
    if (c.type !== "sorobanCredentialsAddress") return null;
    const { address, nonce, signatureExpirationLedger, signature } = c.address;
    const raiz = entrada.rootInvocation;
    if (raiz.subInvocations.length !== 0 || raiz.function.type !== "sorobanAuthorizedFunctionTypeContractFn") return null;
    const llamada = leerLlamada(red, xdr.HostFunction.hostFunctionTypeInvokeContract(raiz.function.contractFn));
    if (!llamada || Address.fromScAddress(address).toString() !== llamada.cuenta) return null;
    return { llamada, numero: BigInt(nonce), hasta: signatureExpirationLedger, firmada: signature.type !== "scvVoid" };
  } catch {
    return null;
  }
}

/** Lo mismo, desde su texto en base64, con la entrada para mandarla. */
export function leerAutorizacionDe(red: RedDeDolares, b64: string): { autorizacion: Autorizacion; entrada: xdr.SorobanAuthorizationEntry } | null {
  try {
    const entrada = xdr.SorobanAuthorizationEntry.fromXdr(b64, "base64");
    const autorizacion = leerAutorizacion(red, entrada);
    return autorizacion && { autorizacion, entrada };
  } catch {
    return null;
  }
}

/**
 * Lo último que se mira antes de pedir la huella: que lo que se va a firmar sea, byte a byte, lo que la persona está viendo, y que todavía no
 * esté firmado. `null` si está bien, o el motivo.
 */
export function revisarAntesDeFirmar(red: RedDeDolares, entrada: xdr.SorobanAuthorizationEntry, seVe: Llamada, numero: bigint): null | "no-se-lee" | "otra-cosa" | "ya-firmada" {
  const dice = leerAutorizacion(red, entrada);
  if (!dice) return "no-se-lee";
  if (dice.firmada || dice.hasta !== 0) return "ya-firmada";
  try {
    return iguales(entrada.toXdr(), autorizacionDe(red, seVe, numero).toXdr()) ? null : "otra-cosa";
  } catch {
    return "otra-cosa";
  }
}

/** Lo que se espera ver en el sobre que firma quien paga el envío. */
export interface SobreEsperado {
  /** Quién lo empieza y lo paga (G…). */
  paga: string;
  /** La autorización que firmó la huella, tal cual va adentro. */
  autorizacion: xdr.SorobanAuthorizationEntry;
  /** Lo más que puede costar, en stroops. */
  tope: bigint;
  /** La hora, en segundos. */
  ahoraS: number;
}

/** Cuánto puede valer como mucho un sobre de estos, en segundos. */
export const SOBRE_VALE_S = 300;

/**
 * El sobre entero que va a firmar otra billetera para pagar el envío: una sola operación, que es la llamada de la autorización y nada más, sin
 * nota, con hora límite y con su costo adentro del tope. Así quien ayuda sabe que de su cuenta sale solo el costo. `null` si está bien.
 */
export function revisarSobre(red: RedDeDolares, sobre: string, e: SobreEsperado): null | "no-se-lee" | "quien-paga" | "operacion" | "llamada" | "autorizacion" | "condiciones" | "costo" {
  const dice = leerAutorizacion(red, e.autorizacion);
  if (!dice?.firmada) return "autorizacion";
  let t: unknown;
  try {
    t = TransactionBuilder.fromXDR(sobre, red.passphrase);
  } catch {
    return "no-se-lee";
  }
  if (!(t instanceof Transaction)) return "no-se-lee";
  // La cuenta de la huella no es de las que empiezan un sobre, pero si fuera la misma, la huella pagaría y autorizaría a la vez.
  if (t.source !== e.paga || e.paga === dice.llamada.cuenta) return "quien-paga";
  const [op, ...otras] = t.operations;
  if (op?.type !== "invokeHostFunction" || otras.length > 0 || (op.source !== undefined && op.source !== e.paga)) return "operacion";
  if (!iguales(op.func.toXdr(), funcionDe(red, dice.llamada).toXdr())) return "llamada";
  // Una autorización de más podría ser la de quien paga, para otra cosa.
  const [auth, ...deMas] = op.auth ?? [];
  if (!auth || deMas.length > 0 || !iguales(auth.toXdr(), e.autorizacion.toXdr())) return "autorizacion";
  const vence = Number(t.timeBounds?.maxTime ?? 0);
  if (t.memo.type !== "none" || vence <= e.ahoraS || vence > e.ahoraS + SOBRE_VALE_S || t.extraSigners?.length) return "condiciones";
  return BigInt(t.fee) > e.tope ? "costo" : null;
}
