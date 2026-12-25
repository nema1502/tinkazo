/**
 * La fila de la red principal. Vive sola: un armado con la llave de la red de prueba no la necesita (ver
 * `red-del-armado.ts`).
 */
import deployments from "../stellar/deployments.json";
import { CODIGO_CUENTA, otrosContratosDe, type RedDeLlave } from "./red-base";

export const FILA_PRINCIPAL: Readonly<RedDeLlave> = /* @__PURE__ */ Object.freeze({
  nombre: "mainnet",
  passphrase: deployments.mainnet.networkPassphrase,
  rpc: deployments.mainnet.rpcUrl,
  contrato: deployments.mainnet.contractId,
  codigoCuenta: CODIGO_CUENTA,
  // El verificador WebAuthn de la red principal, comprobado en la red el 2 de diciembre de 2026: corre el código
  // e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76, inmutable y sin dueño.
  verificador: "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR",
  // El verificador Ed25519 del permiso por horas, comprobado en la red el 24 de diciembre de 2026 (su código, en `red-base.ts`).
  verificadorPermiso: "CBOOZV2BK5OETGL4Q4KGEBESPRLJFN7DOFWDT7OZGLD7EQEZUVOWUEMC",
  otrosContratos: /* @__PURE__ */ otrosContratosDe(deployments.mainnet),
  otrosVerificadoresPermiso: [],
  // El desplegador propio de la red principal, creado el 16 de diciembre de 2026 con la palabra de quien mantiene el proyecto.
  // Su maestra la tiene el portero (`CLAVE_DESPLEGADOR`), y la cuenta fría de quien mantiene el proyecto firma con peso 2. De
  // esta cuenta salen las direcciones de todas las cuentas de sellar: una vez que alguien prepara un aparato, no se cambia nunca.
  desplegador: "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66",
});
