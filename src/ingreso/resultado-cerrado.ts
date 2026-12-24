/**
 * El momento del sorteo termina cuando se cierra el resultado en grande (docs/ux.md, principio 9). `enElMomento` de `tecla.ts` sigue siendo
 * verdadero mientras la lista sellada queda en pantalla, hasta que se arma la siguiente: sirve para no ofrecer nada solo. Lo que la persona
 * abre a propósito (Tu cuenta, Mis dólares) mira esto, el mismo criterio con que la página se da por libre (`momentoDelSorteo` de
 * `src/ui/wallet-ui.ts`). Va aparte porque `tecla.ts` no puede importar el estado de la página.
 */
import { app } from "../state";
import { enPlenoSorteo } from "../ui/show/en-pleno-sorteo";
import { laSalaMira } from "../ui/tapa-la-sala";
import { enElMomento, tocoSellar } from "./tecla";

/**
 * Quedan premios sin mostrar. `enPlenoSorteo` no cuenta los de un sorteo retomado al recargar la página, y para la sala siguen faltando. Con
 * el resultado en duda ya no se muestran: ahí no se los espera.
 */
const faltanPremios = (): boolean => {
  const d = app.drawn;
  return d !== null && d.revelados !== undefined && d.revelados < d.winners.length && d.noCoincide !== true;
};

/** El sorteo a la vista ya terminó: se cerró el resultado, no falta mostrar ningún premio y no hay otro sello en marcha. */
const conElResultadoCerrado = (): boolean => app.frozen !== null && app.drawn !== null && !faltanPremios() && !tocoSellar() && !enPlenoSorteo() && !laSalaMira();

/** Desde el toque de Sellar hasta que se cierra el resultado en grande, con todos sus premios vistos. */
export const enPlenoMomento = (): boolean => enElMomento() && !conElResultadoCerrado();
