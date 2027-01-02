/**
 * Las cuatro llamadas que firma una huella para mover los dólares de su cuenta, y ninguna otra:
 *
 *   probar     mandarse 0 a sí misma. No mueve nada: sirve para saber si esa huella abre la cuenta.
 *   mandar     los dólares a otra cuenta de Stellar.
 *   permitir   que el puente de Circle tome un monto exacto, por unos minutos. Sola no mueve nada, y vence sola.
 *   cruzar     mandarlos por el puente a una dirección de Base. Circle los entrega y descuenta su costo de ahí mismo.
 *
 * Todo se arma acá, sin preguntarle nada a la red: lo que firma la huella no trae nada que haya contestado un servidor. `revisar.ts` lee
 * lo mismo al revés, antes de pedir la huella y antes de mandar.
 *
 * Un monto va siempre en diezmillonésimas de dólar, que es la unidad de la red.
 */
import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk/base";
import { BASE_EN_EL_PUENTE, type RedDeDolares } from "./redes";

/** `cuenta` es siempre la de la huella: una cuenta de contrato (C…). */
export type Llamada =
  | { que: "probar"; cuenta: string }
  | { que: "mandar"; cuenta: string; a: string; monto: bigint }
  /** `hasta`: el último bloque en que vale el permiso. */
  | { que: "permitir"; cuenta: string; monto: bigint; hasta: number }
  /** `a`: la dirección de Base (0x…). `costo`: lo que se queda Circle, que lo cobra entero aunque entregar le salga menos. */
  | { que: "cruzar"; cuenta: string; a: string; monto: bigint; costo: bigint };

/** Lo que no se puede armar, con un código fijo. */
export type RazonDeNoArmar = "cuenta" | "destino" | "monto" | "hasta" | "costo" | "numero";

export class ErrorAlArmar extends Error {
  readonly razon: RazonDeNoArmar;
  constructor(razon: RazonDeNoArmar) {
    super(`dolares: no se puede armar (${razon})`);
    this.name = "ErrorAlArmar";
    this.razon = razon;
  }
}

/** Lo más que entra en un saldo de la red: un entero de 64 bits. */
const MONTO_MAXIMO = 9_223_372_036_854_775_807n;
const BLOQUE_MAXIMO = 0xffffffff;
/** El puente lleva seis decimales y la red guarda siete: el último no cruza, así que el monto y el costo van sin él. */
export const PASO_DEL_PUENTE = 10n;
/** Entrega común: Circle espera a que el envío no tenga vuelta atrás, y no cobra de más por apurarse. */
const ENTREGA_COMUN = 2000;
/** El pedido para que Circle también los entregue del otro lado: `cctp-forward` y ceros, en 32 bytes. */
const QUE_LOS_ENTREGUE = /* @__PURE__ */ Uint8Array.from("cctp-forward".padEnd(32, "\0"), (c) => c.charCodeAt(0));

function exigir(bien: boolean, razon: RazonDeNoArmar): asserts bien {
  if (!bien) throw new ErrorAlArmar(razon);
}

/** Si a esa dirección de Base no le puede llegar nada: la de ceros, la del propio dólar y las del puente. Lo que se manda ahí no vuelve. */
export const nuncaLlega = (red: RedDeDolares, a: string): boolean => /^0x0{40}$/.test(a) || red.nuncaEnBase.includes(a.toLowerCase());

/** Los 32 bytes con que el puente nombra una dirección de Base: doce ceros y sus veinte bytes. */
function direccionParaElPuente(red: RedDeDolares, a: string): Uint8Array {
  exigir(/^0x[0-9a-fA-F]{40}$/.test(a) && !nuncaLlega(red, a), "destino");
  const salida = new Uint8Array(32);
  for (let i = 0; i < 20; i++) salida[12 + i] = parseInt(a.slice(2 + i * 2, 4 + i * 2), 16);
  return salida;
}

const direccion = (a: string): xdr.ScVal => Address.fromString(a).toScVal();
const entero = (n: bigint): xdr.ScVal => nativeToScVal(n, { type: "i128" });
const bytes = (b: Uint8Array): xdr.ScVal => xdr.ScVal.scvBytes(b);

/** A dónde no se manda nunca: a sí misma, a quien emite el dólar (se pierde) ni a los contratos del dólar y del puente. */
const esDeNadie = (red: RedDeDolares, cuenta: string, a: string): boolean => [cuenta, red.emisor, red.dolar, red.puente].includes(a);

/** Lo que se llama: qué contrato, qué función y con qué. Lanza `ErrorAlArmar` si algún dato no sirve. */
export function invocacionDe(red: RedDeDolares, l: Llamada): xdr.InvokeContractArgs {
  exigir(StrKey.isValidContract(l.cuenta), "cuenta");
  const llamar = (contrato: string, funcion: string, args: xdr.ScVal[]): xdr.InvokeContractArgs =>
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(contrato).toScAddress(), functionName: funcion, args });
  if (l.que === "probar") return llamar(red.dolar, "transfer", [direccion(l.cuenta), direccion(l.cuenta), entero(0n)]);
  exigir(typeof l.monto === "bigint" && l.monto > 0n && l.monto <= MONTO_MAXIMO, "monto");
  switch (l.que) {
    case "mandar":
      exigir((StrKey.isValidEd25519PublicKey(l.a) || StrKey.isValidContract(l.a)) && !esDeNadie(red, l.cuenta, l.a), "destino");
      return llamar(red.dolar, "transfer", [direccion(l.cuenta), direccion(l.a), entero(l.monto)]);
    case "permitir":
      exigir(Number.isSafeInteger(l.hasta) && l.hasta > 0 && l.hasta <= BLOQUE_MAXIMO, "hasta");
      return llamar(red.dolar, "approve", [direccion(l.cuenta), direccion(red.puente), entero(l.monto), xdr.ScVal.scvU32(l.hasta)]);
    case "cruzar":
      exigir(l.monto % PASO_DEL_PUENTE === 0n, "monto");
      exigir(typeof l.costo === "bigint" && l.costo >= 0n && l.costo < l.monto && l.costo % PASO_DEL_PUENTE === 0n, "costo");
      return llamar(red.puente, "deposit_for_burn_with_hook", [
        direccion(l.cuenta),
        entero(l.monto),
        xdr.ScVal.scvU32(BASE_EN_EL_PUENTE),
        bytes(direccionParaElPuente(red, l.a)),
        direccion(red.dolar),
        // Quién puede terminar la entrega: en cero, cualquiera. Si Circle se demora, no depende de nadie.
        bytes(new Uint8Array(32)),
        entero(l.costo),
        xdr.ScVal.scvU32(ENTREGA_COMUN),
        bytes(QUE_LOS_ENTREGUE),
      ]);
  }
}

/** Lo que va en la transacción que la manda, la empiece quien la empiece. */
export const funcionDe = (red: RedDeDolares, l: Llamada): xdr.HostFunction => xdr.HostFunction.hostFunctionTypeInvokeContract(invocacionDe(red, l));

const MITAD = 1n << 63n;

/**
 * La autorización de una llamada, todavía sin firmar: es lo único que firma la huella. `numero` es de un solo uso: la red acepta una sola
 * vez cada número de una cuenta, así que lo firmado se puede mandar dos veces sin que salga dos veces.
 */
export function autorizacionDe(red: RedDeDolares, l: Llamada, numero: bigint): xdr.SorobanAuthorizationEntry {
  exigir(typeof numero === "bigint" && numero >= -MITAD && numero < MITAD, "numero");
  // Primero la llamada: ahí se comprueba todo, también la cuenta.
  const llamada = invocacionDe(red, l);
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: Address.fromString(l.cuenta).toScAddress(), nonce: numero, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(llamada), subInvocations: [] }),
  });
}

/** Un número de un solo uso, al azar. */
export function numeroAlAzar(azar: (b: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => crypto.getRandomValues(b)): bigint {
  let n = 0n;
  for (const b of azar(new Uint8Array(8))) n = (n << 8n) | BigInt(b);
  return BigInt.asIntN(64, n);
}
