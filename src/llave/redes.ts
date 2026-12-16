/**
 * Las constantes de la llave, una fila por red: la passphrase, el RPC, el contrato del sorteo, el código de la cuenta, el
 * verificador WebAuthn y el desplegador propio. Lo importan el portero (`workers/patrocinio/src/llave/redes.ts`) y las
 * pruebas. El módulo del sitio NO importa este archivo: toma solo la fila de su armado de `red-del-armado.ts`, así un
 * armado no lleva el verificador de la otra red.
 *
 * Son constantes en el código y no variables a propósito: una variable se podría cambiar para aceptar otro código de
 * cuenta o firmar contra otro verificador. Cada fila vive en su archivo (`fila-de-prueba.ts`, `fila-principal.ts`).
 *
 * Lo que todavía no existe es un hueco explícito que falla cerrado. El desplegador propio no está creado en ninguna red:
 * en la principal lo crea quien mantiene el proyecto, con su palabra, y recién ahí se escribe en su fila; en la de prueba lo
 * crea cada corrida local (la red de prueba se reinicia) y llega por su variable. Nunca se completa con una cuenta inventada
 * ni con el desplegador compartido del kit, cuya llave es pública.
 */
import { desplegadorDeFila } from "./desplegador";
import { FILA_DE_PRUEBA } from "./fila-de-prueba";
import { FILA_PRINCIPAL } from "./fila-principal";
import type { NombreDeRed, RedDeLlave } from "./red-base";

export { CODIGO_CUENTA, HuecoDeRed, NOMBRES_DE_RED, type NombreDeRed, type RedDeLlave } from "./red-base";

export const REDES_DE_LLAVE: Readonly<Record<NombreDeRed, Readonly<RedDeLlave>>> = Object.freeze({
  testnet: FILA_DE_PRUEBA,
  mainnet: FILA_PRINCIPAL,
});

/** La fila de una red. */
export function redDeLlave(nombre: NombreDeRed): Readonly<RedDeLlave> {
  return REDES_DE_LLAVE[nombre];
}

/**
 * El desplegador propio de `red`, o lanza `HuecoDeRed`: falla cerrado. La regla es la de `desplegadorDeFila`.
 *
 * - Con la cuenta escrita en la fila, vale esa y nada más: si además llega una por variable (`CUENTA_DESPLEGADOR` en el
 *   portero, `VITE_LLAVE_DESPLEGADOR` en el armado), tiene que ser la misma, o lanza.
 * - Sin la cuenta en la fila: en la red principal lanza siempre, venga lo que venga por variable. En la de prueba vale la
 *   de la variable de la corrida, si es una cuenta G con su suma de control.
 */
export function desplegadorDe(red: NombreDeRed, deVariable?: string | null): string {
  return desplegadorDeFila(REDES_DE_LLAVE[red], deVariable);
}
