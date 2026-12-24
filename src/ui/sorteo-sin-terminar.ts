import { app } from "../state";
import { seTocoSellar } from "./logo-a-tiempo";
import { sorteoEnMarcha } from "./sorteo-en-marcha";
import { laSalaMira } from "./tapa-la-sala";
import { hayToqueQueEspera } from "./toque-que-espera";

/**
 * Hay un sorteo sin terminar: desde el toque de Sellar hasta que se cierra el resultado en grande, con todos sus premios vistos. Es el
 * criterio con que la página se da por libre (`momentoDelSorteo` de `wallet-ui.ts`). Va aparte de `ingreso/resultado-cerrado.ts`, que dice
 * lo mismo para quien entró con la cuenta de Tinkazo: esto lo pregunta también quien usa la cuenta de siempre, sin el ingreso propio.
 */
export function sorteoSinTerminar(): boolean {
  if (document.body.hasAttribute("data-show") || laSalaMira() || seTocoSellar() || hayToqueQueEspera() || sorteoEnMarcha()) return true;
  const d = app.drawn;
  // Con el resultado en duda los premios que faltan no se pueden mostrar: ahí no se los espera.
  const faltan = d !== null && d.revelados !== undefined && d.revelados < d.winners.length && d.noCoincide !== true;
  return app.frozen !== null && (d === null || faltan);
}
