/**
 * La fila de la red de prueba. Vive sola: un armado con la llave de la red principal no la importa y no lleva su
 * verificador (ver `red-del-armado.ts` y la revisión de `dist` de `scripts/lib/sin-prueba-de-llave.mjs`).
 */
import deployments from "../stellar/deployments.json";
import { CODIGO_CUENTA, otrosContratosDe, type RedDeLlave } from "./red-base";

export const FILA_DE_PRUEBA: Readonly<RedDeLlave> = /* @__PURE__ */ Object.freeze({
  nombre: "testnet",
  passphrase: deployments.testnet.networkPassphrase,
  rpc: deployments.testnet.rpcUrl,
  contrato: deployments.testnet.contractId,
  codigoCuenta: CODIGO_CUENTA,
  // El verificador WebAuthn publicado por el kit para la red de prueba (el mismo de la prueba de la llave).
  verificador: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  // El verificador Ed25519 del permiso por horas, comprobado en la red el 24 de diciembre de 2026 (su código, en `red-base.ts`).
  verificadorPermiso: "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
  otrosContratos: /* @__PURE__ */ otrosContratosDe(deployments.testnet),
  otrosVerificadoresPermiso: [],
  // Hueco: la red de prueba se reinicia y cada corrida local crea el suyo (llega por su variable, ver `desplegadorDe`).
  desplegador: null,
});
