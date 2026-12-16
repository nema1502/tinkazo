/**
 * El desplegador propio de una red, a partir de su fila: falla cerrado. Lo usan `redes.ts` (el portero y las pruebas) y
 * `red-del-armado.ts` (el sitio), con la misma regla.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import { HuecoDeRed, type RedDeLlave } from "./red-base";

/**
 * El desplegador propio de la red de `fila`, o lanza `HuecoDeRed`.
 *
 * - Con la cuenta escrita en la fila, vale esa y nada más: si además llega una por variable (`CUENTA_DESPLEGADOR` en el
 *   portero, `VITE_LLAVE_DESPLEGADOR` en el armado), tiene que ser la misma, o lanza.
 * - Sin la cuenta en la fila: en la red principal lanza siempre, venga lo que venga por variable. En la de prueba vale la
 *   de la variable de la corrida, si es una cuenta G con su suma de control.
 */
export function desplegadorDeFila(fila: Readonly<RedDeLlave>, deVariable?: string | null): string {
  const variable = (deVariable ?? "").trim();
  if (fila.desplegador !== null) {
    if (variable !== "" && variable !== fila.desplegador) throw new HuecoDeRed("desplegador", fila.nombre);
    return fila.desplegador;
  }
  if (fila.nombre === "testnet" && StrKey.isValidEd25519PublicKey(variable)) return variable;
  throw new HuecoDeRed("desplegador", fila.nombre);
}
