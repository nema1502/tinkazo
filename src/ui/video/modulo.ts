/** Todo lo del botón del video (#748), para bajarlo junto (`puerta.ts`). El motor que lo arma baja después, al pedirlo. */

import { caminoDelVideo } from "../../video/codificar";
import { MEDIDAS_DEL_VIDEO } from "../../video/tipos";
import { prepararRetratos } from "../mundo/retratos";
import type { PuenteDelVideo } from "../pantalla-compartir";
import type { VideoPosible } from "./datos";
import { montarElVideo } from "./panel";
import { abrirEnElToque, seGrabaEnVivo } from "./sonido-del-toque";
import { tv } from "./textos";

export { videosDe, videosDelComprobante, videosDelEvento, type VideoPosible } from "./datos";
export { JUNTOS, loJugado } from "./lo-jugado";

let puede: Promise<boolean> | null = null;
/** Si este aparato puede armar un video. Donde no, no aparece ningún botón: queda la foto. */
export const sePuede = (): Promise<boolean> => (puede ??= caminoDelVideo(MEDIDAS_DEL_VIDEO.vertical).then((c) => {
  seGrabaEnVivo(c === "grabador");
  return c !== null;
}, () => false));

/** Lo que suma Foto o Video a la pantalla de compartir, o `null` si no hay video de este sorteo o el aparato no puede. */
export async function paraLaPantalla(posibles: readonly VideoPosible[]): Promise<((p: PuenteDelVideo) => void) | null> {
  if (!posibles.length || !(await sePuede())) return null;
  // Los muñecos de quienes ganaron salen donde este aparato puede: fuera de la cara nueva nadie lo dijo todavía.
  prepararRetratos();
  return (p) => montarElVideo(p, posibles);
}

/** El botón Video, para poner al lado de Compartir. */
export function botonDelVideo(alTocar: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.id = "btn-video";
  b.className = "ghost";
  b.dataset.ico = "video";
  b.textContent = tv("video");
  b.addEventListener("click", () => {
    abrirEnElToque();
    alTocar();
  });
  return b;
}
