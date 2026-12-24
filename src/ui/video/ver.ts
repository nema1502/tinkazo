/**
 * El botón Ver el video (#748), donde haya algo que compartir: el resultado, Mis sorteos, la página del evento y la de comprobar.
 *
 * Pesa poco y baja aparte (`puerta.ts`). Si el aparato puede y si ese sorteo lo tiene lo dice `se-puede.ts`. La pantalla que lo arma y
 * el motor bajan después, cuando alguien toca.
 */

import "./ver.css";
import { vestirElBoton } from "./boton";
import { tieneVideo, type SorteoParaVer } from "./se-puede";

export { sePuede, tieneVideo, type SorteoParaVer } from "./se-puede";

/** Los sorteos que manda un botón de compartir, o null si ese no va. */
export type SorteosDe = (compartir: HTMLButtonElement) => readonly SorteoParaVer[] | null | Promise<readonly SorteoParaVer[] | null>;

/**
 * Pone Ver el video después de cada botón de compartir cuyos sorteos lo tengan. Lleva los mismos datos que el de al lado, así lo atiende
 * quien atiende a ese, que sabe por `data-ver-video` que hay que abrir directo en el video.
 */
export function ponerAlLado(caja: ParentNode, selector: string, sorteosDe: SorteosDe): void {
  for (const compartir of caja.querySelectorAll<HTMLButtonElement>(selector)) {
    if (compartir.disabled || "verVideo" in compartir.dataset) continue;
    const poner = (sorteos: readonly SorteoParaVer[] | null): void => {
      const sigue = compartir.nextElementSibling;
      if (!sorteos?.length || !sorteos.every(tieneVideo) || (sigue instanceof HTMLElement && "verVideo" in sigue.dataset)) return;
      const b = compartir.cloneNode(false) as HTMLButtonElement;
      b.removeAttribute("id");
      delete b.dataset.principal;
      delete b.dataset.i;
      // Nunca compite con Compartir: donde ese es la tecla, este es el botón de al lado.
      if (b.classList.contains("s-tecla")) b.classList.replace("s-tecla", "s-boton");
      b.classList.remove("primary");
      b.classList.add("ghost", "vd-ver");
      compartir.after(vestirElBoton(b));
    };
    const sorteos = sorteosDe(compartir);
    if (sorteos instanceof Promise) void sorteos.then(poner, () => undefined);
    else poner(sorteos);
  }
}
