import { Address, StrKey, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import type { Transaction } from "@stellar/stellar-sdk";
import { RED_DE_PRUEBA } from "./red";
import { credencialDe, type OperacionDeContrato } from "./transacciones";

/** Ayudas para las pruebas: nada de esto se importa desde la página. */

export const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
export const aBase64 = (h: string): string => btoa(String.fromCharCode(...(h.match(/../g) ?? []).map((x) => parseInt(x, 16))));

/**
 * Una entrada de autorización con credenciales de dirección, escrita a mano en XDR: 1 (dirección), la dirección del
 * contrato (1 y sus 32 bytes), el nonce, el vencimiento, la firma vacía, y la raiz que invoca `seal` sin argumentos ni subllamadas.
 */
export function entradaDe(contrato: string, vence = 100): string {
  const quien = `00000001${hex(StrKey.decodeContract(contrato))}`;
  const raiz = `00000000${`00000001${hex(StrKey.decodeContract(RED_DE_PRUEBA.contrato))}`}00000004${hex(new TextEncoder().encode("seal"))}0000000000000000`;
  return aBase64(`00000001${quien}0000000000000000${vence.toString(16).padStart(8, "0")}00000001${raiz}`);
}

/**
 * Una entrada de autorización de la invocación dada, armada con los tipos de XDR del SDK. Con `origen` las credenciales son
 * las de la cuenta que manda la transacción. Con `direccion`, las de la dirección `cuenta`, con la firma vacía.
 * `subllamadas` suma esa cantidad de llamadas dentro de la raíz.
 */
export function entradaDeTransferencia(cuenta: string, operacion: OperacionDeContrato, credencial: "origen" | "direccion", subllamadas = 0): string {
  const llamada = (): xdr.SorobanAuthorizedInvocation =>
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(operacion.contract).toScAddress(), functionName: operacion.function, args: operacion.args }),
      ),
      subInvocations: [],
    });
  const raiz = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(operacion.contract).toScAddress(), functionName: operacion.function, args: operacion.args }),
    ),
    subInvocations: Array.from({ length: subllamadas }, llamada),
  });
  const credenciales =
    credencial === "origen"
      ? xdr.SorobanCredentials.sorobanCredentialsSourceAccount()
      : xdr.SorobanCredentials.sorobanCredentialsAddress(
          new xdr.SorobanAddressCredentials({ address: new Address(cuenta).toScAddress(), nonce: 0n, signatureExpirationLedger: 100, signature: xdr.ScVal.scvVoid() }),
        );
  return new xdr.SorobanAuthorizationEntry({ credentials: credenciales, rootInvocation: raiz }).toXDR("base64");
}

/**
 * La misma entrada como la devuelve la llave al firmarla: la misma raíz, el mismo dueño, el vencimiento pedido y una firma
 * puesta. Sirve para imitar al kit, que solo cambia las credenciales.
 */
export function comoFirmada(entradaB64: string, vence: number): string {
  const entrada = xdr.SorobanAuthorizationEntry.fromXDR(entradaB64, "base64");
  const credencial = credencialDe(entradaB64);
  if (credencial.tipo !== "direccion") throw new Error("entrada-sin-direccion");
  const credenciales = xdr.SorobanCredentials.sorobanCredentialsAddress(
    new xdr.SorobanAddressCredentials({ address: new Address(credencial.direccion).toScAddress(), nonce: 7n, signatureExpirationLedger: vence, signature: xdr.ScVal.scvVec([]) }),
  );
  return new xdr.SorobanAuthorizationEntry({ credentials: credenciales, rootInvocation: entrada.rootInvocation }).toXDR("base64");
}

/** La invocación que lleva un sobre armado, para imitar una simulación que devuelve la entrada de esa misma llamada. */
export function operacionDelSobre(txXdr: string): OperacionDeContrato {
  const tx = TransactionBuilder.fromXDR(txXdr, RED_DE_PRUEBA.passphrase) as Transaction;
  const op = tx.operations[0];
  if (!op || op.type !== "invokeHostFunction") throw new Error("sin-invocacion");
  const llamada = (op.func as unknown as { invokeContract?: xdr.InvokeContractArgs }).invokeContract;
  if (!llamada) throw new Error("sin-invocacion");
  return { contract: Address.fromScAddress(llamada.contractAddress).toString(), function: llamada.functionName.toString(), args: llamada.args };
}

/** El resultado de una invocación que devolvió `valor`, en base64, como lo trae la transacción leída de la red. */
export function metaConRetorno(valor: xdr.ScVal): string {
  const v4 = new xdr.TransactionMetaV4({
    ext: xdr.ExtensionPoint.v0(),
    txChangesBefore: [],
    operations: [],
    txChangesAfter: [],
    sorobanMeta: new xdr.SorobanTransactionMetaV2({ ext: xdr.SorobanTransactionMetaExt.v0(), returnValue: valor }),
    events: [],
    diagnosticEvents: [],
  });
  return xdr.TransactionMeta.v4(v4).toXDR("base64");
}

/**
 * El evento de contrato que deja una transferencia de monedas, en base64, tal como lo devuelve la red. Con `nota`, el dato
 * es el mapa con el monto y el número de nota; sin ella, solo el monto.
 */
export function eventoDeTransferencia(o: { contrato: string; desde: string; hacia: string; monto: bigint; nota: bigint | null }): string {
  const temas = [nativeToScVal("transfer", { type: "symbol" }), new Address(o.desde).toScVal(), new Address(o.hacia).toScVal(), nativeToScVal("native", { type: "string" })];
  const dato =
    o.nota === null
      ? nativeToScVal(o.monto, { type: "i128" })
      : nativeToScVal({ amount: o.monto, to_muxed_id: o.nota }, { type: { amount: ["symbol", "i128"], to_muxed_id: ["symbol", "u64"] } });
  return new xdr.ContractEvent({
    ext: xdr.ExtensionPoint.v0(),
    contractId: new xdr.ContractId(StrKey.decodeContract(o.contrato)),
    type: xdr.ContractEventType.contract,
    body: xdr.ContractEventBody.v0(new xdr.ContractEventV0({ topics: temas, data: dato })),
  }).toXDR("base64");
}
