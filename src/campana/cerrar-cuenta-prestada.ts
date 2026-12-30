/**
 * Cierra la cuenta de Tinkazo que quedó abierta en este navegador, desde la página del celular (`celular-prestado.ts`): lo mismo que Salir
 * en la herramienta, sin bajarla. Baja sola y solo cuando hace falta.
 *
 * El ingreso propio es de la herramienta y ninguna otra página lo trae (`ingreso/en-el-build.ts` frena el armado): acá va solo el nombre con
 * que guarda su sesión. El de con qué entró (`stellar/session-store.ts`) también: compartido, partía el código que bajan las páginas de
 * lectura. Una prueba abre las dos cosas con lo de verdad y las cierra desde acá (`volver-con-google.test.ts`).
 */
import { anotarSalirPendiente, cerrarElProveedorDeEsteNavegador } from "../stellar/pollar-guardado";
import { otraPestanaOcupada } from "../stellar/pollar-ocupada";

const REDES = ["mainnet", "testnet"] as const;

export function cerrarLaCuentaDeEsteNavegador(): void {
  // El pase con que preguntaba por sus premios, y los que esperaba (`ui/premio-esperando-guardado.ts`).
  localStorage.removeItem("tinkazo.premio-pase");
  localStorage.removeItem("tinkazo.premio-esperando");
  // La lista y los nombres que la herramienta guarda un día en el aparato, y que se tocó Salir, para sus pestañas abiertas (`ui/cambio-de-cuenta.ts`).
  for (const suyo of ["lista-un-dia", "nombres-por-ver", "cuentas-cambiadas"]) localStorage.removeItem(`tinkazo.${suyo}`);
  localStorage.setItem("tinkazo.ultimo-salir", String(Date.now()));
  for (const red of REDES) {
    localStorage.removeItem(`tinkazo.ingreso.sesion.${red}`);
    const entro = `tinkazo.session.kind.${red}`;
    if (localStorage.getItem(entro) === "google") localStorage.removeItem(entro);
  }
  // Otra pestaña está sorteando o pagando con esa cuenta: queda anotado, y se cierra cuando termine.
  if (otraPestanaOcupada() && anotarSalirPendiente().length > 0) return;
  cerrarElProveedorDeEsteNavegador();
}
