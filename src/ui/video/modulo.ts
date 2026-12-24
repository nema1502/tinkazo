/** Todo lo del botón del video (#748), para bajarlo junto (`puerta.ts`). El motor que lo arma baja después, al pedirlo. */

import { prepararRetratos } from "../mundo/retratos";
import type { PuenteDelVideo } from "../pantalla-compartir";
import type { VideoPosible } from "./datos";
import { montarElVideo } from "./panel";
import { sePuede, vestirElBoton } from "./ver";

export { videosDe, videosDelComprobante, videosDelEvento, type VideoPosible } from "./datos";
export { JUNTOS, loJugado } from "./lo-jugado";
export { sePuede } from "./ver";

/** Lo que suma Foto o Video a la pantalla de compartir, o `null` si no hay video de este sorteo o el aparato no puede. */
export async function paraLaPantalla(posibles: readonly VideoPosible[]): Promise<((p: PuenteDelVideo) => void) | null> {
  if (!posibles.length || !(await sePuede())) return null;
  // Los muñecos de quienes ganaron salen donde este aparato puede: fuera de la cara nueva nadie lo dijo todavía.
  prepararRetratos();
  return (p) => montarElVideo(p, posibles);
}

/** Ver el video, para poner al lado de Compartir en el resultado, con el dibujo de la familia de íconos de la herramienta. */
export function botonDelVideo(alTocar: () => void): HTMLButtonElement {
  const b = vestirElBoton(document.createElement("button"));
  b.id = "btn-video";
  b.className = "ghost";
  b.dataset.ico = "video";
  b.addEventListener("click", alTocar);
  return b;
}
