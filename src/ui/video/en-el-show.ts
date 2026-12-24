/**
 * Ver el video en la escena de quien ganó (#748). Baja aparte, con la página quieta, y oye los momentos del show: la escena no sabe de él.
 * Lo empieza `prepararElDelShow` (`puerta-del-show.ts`).
 */

import type { AvisoDelShow } from "../show/momentos";
import * as m from "./modulo";
import { hayVideo } from "./puerta";

let oye = false;

/**
 * Desde acá, el botón sale al lado de Compartir cada vez que la escena lo trae, que es cuando ya no queda nada por ver, y en el mismo paso
 * que los demás. En un resultado que ya está a la vista no se pone: correría los otros abajo del dedo, y el video sigue adentro de
 * Compartir. Donde el aparato no puede, no aparece nada y queda la foto.
 */
export async function ofrecerEnElShow(): Promise<void> {
  if (!hayVideo() || !(await m.sePuede())) return;
  const draw = await import("../draw");
  if (oye) return;
  oye = true;
  const poner = (e: Event): void => {
    if (!["gano", "ganaron"].includes((e as CustomEvent<AvisoDelShow>).detail?.momento)) return;
    const compartir = document.querySelector<HTMLElement>(".sg-abajo #btn-proof");
    if (!compartir || compartir.style.display === "none" || compartir.hidden || document.getElementById("btn-video") || !draw.videosDeAhora(m).length) return;
    const b = m.botonDelVideo(() => draw.shareProof("video"));
    compartir.after(b);
    // Se va con la escena: los botones vuelven a la página sin él.
    const irse = (): void => {
      if (b.closest(".sg-abajo")) return;
      b.remove();
      vigia.disconnect();
      document.removeEventListener("tinkazo:show", irse);
    };
    const vigia = new MutationObserver(irse);
    vigia.observe(document.body, { childList: true });
    document.addEventListener("tinkazo:show", irse);
  };
  document.addEventListener("tinkazo:show", poner);
}
