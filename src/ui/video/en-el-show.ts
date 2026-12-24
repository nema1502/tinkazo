/**
 * Ver el video en la escena de quien ganó (#748): oye los momentos del show, y la escena no sabe de él.
 *
 * El botón no baja nada. La pantalla del video baja con el resultado ya a la vista y la página quieta, o al acercarse al botón: quien
 * abre la herramienta y no sortea no la baja nunca, y durante el show no se pide nada.
 */

import { cargaOpcional } from "../../carga-opcional";
import { hayVideoDeAhora, shareProof } from "../draw";
import type { AvisoDelShow } from "../show/momentos";
import { vestirElBoton } from "./boton";
import { alArrancarOtroSorteo } from "./oir-el-arranque";
import { bajarElVideo, hayVideo } from "./puerta";
import { sePuede } from "./se-puede";

/** Lo que se espera con el resultado a la vista para dar la página por quieta: la fiesta de la llegada ya pasó. */
export const QUIETA_MS = 3_000;
/** Cómo se nota que alguien va a tocarlo: el puntero encima, el dedo que apoya o el foco del teclado. */
const SE_ACERCA = ["pointerenter", "pointerdown", "focus"] as const;

let oye = false, bajada = false;

/** Baja la pantalla del video, una sola vez. Si falla no se vuelve a pedir sola: podría haber empezado otro sorteo. Se pide con el toque. */
function bajar(): void {
  const va = bajada ? null : bajarElVideo(false);
  if (!va) return;
  bajada = true;
  void cargaOpcional(va).then((m) => void (bajada = m !== undefined));
}

/**
 * Desde acá, el botón sale al lado de Compartir cada vez que la escena lo trae, que es cuando ya no queda nada por ver, y en el mismo paso
 * que los demás. En un resultado que ya está a la vista no se pone: correría los otros abajo del dedo, y el video sigue adentro de
 * Compartir. Donde el aparato no puede, no aparece nada y queda la foto.
 */
export async function ofrecerEnElShow(): Promise<void> {
  if (!hayVideo() || !(await sePuede()) || oye) return;
  oye = true;
  document.addEventListener("tinkazo:show", (e) => {
    if (!["gano", "ganaron"].includes((e as CustomEvent<AvisoDelShow>).detail?.momento)) return;
    const compartir = document.querySelector<HTMLElement>(".sg-abajo #btn-proof");
    if (!compartir || compartir.style.display === "none" || compartir.hidden || document.getElementById("btn-video") || !hayVideoDeAhora()) return;
    const b = vestirElBoton(document.createElement("button"));
    b.id = "btn-video";
    b.className = "ghost";
    b.dataset.ico = "video";
    b.addEventListener("click", () => shareProof("video"));
    for (const como of SE_ACERCA) b.addEventListener(como, bajar);
    compartir.after(b);
    const quieta = setTimeout(bajar, QUIETA_MS), dejarDeOir = alArrancarOtroSorteo(() => clearTimeout(quieta));
    // Se va con la escena: los botones vuelven a la página sin él.
    const irse = (): void => {
      if (b.closest(".sg-abajo")) return;
      clearTimeout(quieta);
      dejarDeOir();
      b.remove();
      vigia.disconnect();
      document.removeEventListener("tinkazo:show", irse);
    };
    const vigia = new MutationObserver(irse);
    vigia.observe(document.body, { childList: true });
    document.addEventListener("tinkazo:show", irse);
  });
}
