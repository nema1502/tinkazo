/**
 * Cierra la cuenta de Tinkazo que quedó abierta en este navegador, desde la página del celular (`celular-prestado.ts`): lo mismo que Salir
 * en la herramienta, sin bajarla. Baja sola y solo cuando hace falta.
 *
 * El ingreso propio es de la herramienta y ninguna otra página lo trae (`ingreso/en-el-build.ts` frena el armado): acá va solo el nombre con
 * que guarda su sesión. Una prueba la abre con el ingreso de verdad y la cierra desde acá (`volver-con-google.test.ts`).
 */
import { anotarSalirPendiente, cerrarElProveedorDeEsteNavegador } from "../stellar/pollar-guardado";
import { otraPestanaOcupada } from "../stellar/pollar-ocupada";
import { clearSessionKind, loadSessionKind } from "../stellar/session-store";

const REDES = ["mainnet", "testnet"] as const;

export function cerrarLaCuentaDeEsteNavegador(): void {
  for (const red of REDES) {
    localStorage.removeItem(`tinkazo.ingreso.sesion.${red}`);
    if (loadSessionKind(red) === "google") clearSessionKind(red);
  }
  // Otra pestaña está sorteando o pagando con esa cuenta: queda anotado, y se cierra cuando termine.
  if (otraPestanaOcupada() && anotarSalirPendiente().length > 0) return;
  cerrarElProveedorDeEsteNavegador();
}
