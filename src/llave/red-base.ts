/**
 * Lo que comparten las dos filas de la llave (`fila-de-prueba.ts` y `fila-principal.ts`): el código de la cuenta, la forma
 * de una fila y el hueco que falla cerrado. Sin la fila de ninguna red: así el módulo del sitio importa solo la fila de su
 * armado (`red-del-armado.ts`) y el armado deja afuera la otra, con su verificador.
 *
 * `redes.ts` junta las dos filas para el portero y las pruebas, y reexporta todo esto.
 */

export type NombreDeRed = "testnet" | "mainnet";
export const NOMBRES_DE_RED: readonly NombreDeRed[] = ["testnet", "mainnet"];

/**
 * El código de la cuenta de sellar: stellar-accounts v0.8.0, el mismo en las dos redes. Su resumen de firma es el
 * esquema preimage-v1 (`firma.ts`).
 */
export const CODIGO_CUENTA = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";

export interface RedDeLlave {
  nombre: NombreDeRed;
  passphrase: string;
  rpc: string;
  /** El contrato del sorteo vigente de la red: el de `deployments.json`, donde sella la cuenta. */
  contrato: string;
  /** El código que tiene que correr la cuenta, en hex. */
  codigoCuenta: string;
  /** El verificador WebAuthn: la cuenta nace con un solo firmante `External(verificador, llave y credencial)`. */
  verificador: string;
  /**
   * El verificador Ed25519 publicado de la red: con él firma la llave del navegador del permiso por horas (`permiso.ts`). Los dos
   * corren el mismo código, 60e8798db610bdaf3370d39ebda56ee1dc2c15ce1c3a9e28b528bfa24a06b477, inmutable y sin dueño.
   */
  verificadorPermiso: string;
  /**
   * Los otros contratos del sorteo de la red que son de Tinkazo: los que ya estuvieron y el que está anunciado (`otrosContratosDe`). Una
   * cuenta guarda para siempre las reglas de permiso que abrió, así que el día que cambia el contrato vigente las de antes tienen que
   * seguir reconociéndose: no sirven para sellar, y tampoco son una cuenta alterada.
   */
  otrosContratos: readonly string[];
  /** Lo mismo con `verificadorPermiso`: si algún día cambia, el de antes se anota acá y no se saca nunca. */
  otrosVerificadoresPermiso: readonly string[];
  /** El desplegador propio de la red, o null si es un hueco, como en la de prueba (ver `desplegadorDe` en `desplegador.ts`). */
  desplegador: string | null;
}

/** Los contratos del sorteo de una red en `deployments.json`, sin contar el vigente: los de antes y el que está anunciado. */
export const otrosContratosDe = (d: { anteriores: ReadonlyArray<{ contractId: string }>; v3?: { contractId: string } }): readonly string[] => [...d.anteriores.map((a) => a.contractId), ...(d.v3 ? [d.v3.contractId] : [])];

/** Lo que falta para usar la llave en una red, con un nombre fijo. */
export class HuecoDeRed extends Error {
  readonly hueco: "desplegador";
  readonly red: NombreDeRed;
  constructor(hueco: "desplegador", red: NombreDeRed) {
    super(`hueco-${hueco}-${red}`);
    this.name = "HuecoDeRed";
    this.hueco = hueco;
    this.red = red;
  }
}
