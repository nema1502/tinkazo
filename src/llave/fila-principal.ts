/**
 * La fila de la red principal. Vive sola: un armado con la llave de la red de prueba no la necesita (ver
 * `red-del-armado.ts`).
 */
import deployments from "../stellar/deployments.json";
import { CODIGO_CUENTA, type RedDeLlave } from "./red-base";

export const FILA_PRINCIPAL: Readonly<RedDeLlave> = /* @__PURE__ */ Object.freeze({
  nombre: "mainnet",
  passphrase: deployments.mainnet.networkPassphrase,
  rpc: deployments.mainnet.rpcUrl,
  contrato: deployments.mainnet.contractId,
  codigoCuenta: CODIGO_CUENTA,
  // El verificador WebAuthn de la red principal, comprobado en la red el 2 de diciembre de 2026: corre el código
  // e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76, inmutable y sin dueño.
  verificador: "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR",
  // Hueco: la cuenta todavía no existe. Se escribe acá el día que se crea, con la palabra de quien mantiene el proyecto.
  desplegador: null,
});
