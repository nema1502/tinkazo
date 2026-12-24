/** El botón Ver el video (#748), sin nada que bajar: lo que dice y el sonido, que se abre adentro del toque. */

import { abrirEnElToque } from "./sonido-del-toque";
import { tv } from "./textos";

export function vestirElBoton(b: HTMLButtonElement): HTMLButtonElement {
  b.type = "button";
  b.dataset.verVideo = "";
  b.textContent = tv("verVideo");
  b.addEventListener("click", abrirEnElToque);
  return b;
}
