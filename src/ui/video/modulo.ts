/** La pantalla del video (#748), para bajarla junta (`puerta.ts`). El motor que lo arma baja después, al pedirlo. */

import { prepararRetratos } from "../mundo/retratos";
import type { PuenteDelVideo } from "../pantalla-compartir";
import type { VideoPosible } from "./datos";
import { montarElVideo } from "./panel";
import { sePuede } from "./se-puede";

export { conLaMarca, videosDe, videosDelComprobante, videosDelEvento, type VideoPosible } from "./datos";
export { JUNTOS, loJugado } from "./lo-jugado";

/** Lo que suma Foto o Video a la pantalla de compartir, o `null` si no hay video de este sorteo o el aparato no puede. */
export async function paraLaPantalla(posibles: readonly VideoPosible[]): Promise<((p: PuenteDelVideo) => void) | null> {
  if (!posibles.length || !(await sePuede())) return null;
  // Los muñecos de quienes ganaron salen donde este aparato puede: fuera de la cara nueva nadie lo dijo todavía.
  prepararRetratos();
  return (p) => montarElVideo(p, posibles);
}
