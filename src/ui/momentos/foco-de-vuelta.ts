/**
 * El foco, de vuelta a algo que se ve (#626). Un renglón de un menú de los momentos toca un botón de siempre que quedó
 * escondido: Jugar en celulares vive en Más formas y el Logo en el cuadro de Opciones, que con los momentos no se ven. La ventana
 * que ese botón abre devuelve el foco, al cerrarse, a él o al botón que abre su cuadro, que tampoco se ve, y el foco caía en
 * la nada: quien usa el teclado o el lector de pantalla quedaba sin saber dónde está.
 *
 * Desde el toque del renglón se mira la página: si lo último que tenía el foco quedó escondido (se cerró la ventana) y el foco
 * no está en nada que se vea, va al botón que abrió el menú (Opciones o Traer más nombres). Un toque en el fondo de la ventana
 * abierta no cuenta: ahí lo último que tuvo el foco se sigue viendo. Se deja de mirar cuando el foco vuelve solo a la
 * herramienta, al sellar, al cambiar de momento o al desarmar. Con algo del sorteo a la vista (la espera, el show, la lista en
 * grande) no se toca el foco: es de ellos. Nada de esto decide quién gana.
 */

import { TAPA_LA_SALA } from "../tapa-la-sala";

/** La espera, el show o la lista en grande están a la vista. */
const sorteoALaVista = (): boolean => document.querySelector(TAPA_LA_SALA) !== null || document.getElementById("stadium")?.style.display === "block";

const seVe = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.closest("[hidden]") === null;

let soltar: (() => void) | null = null;

/** Deja de mirar, si se estaba mirando. */
export function soltarLaVuelta(): void {
  const s = soltar;
  soltar = null;
  s?.();
}

/**
 * Mira, desde ahora, que el foco no se pierda: si se pierde, va a `volverA`. `herramienta` es la parte de la página de los
 * momentos (la sección o la hoja): cuando el foco vuelve a ella solo, ya no hace falta mirar.
 */
export function cuidarLaVuelta(volverA: HTMLElement, herramienta: HTMLElement): void {
  soltarLaVuelta();
  /** Lo último que recibió el foco, para saber si quedó escondido. */
  let ultimo: Element | null = document.activeElement;
  let salio = false;
  const mirar = (): void => {
    if (sorteoALaVista()) {
      soltarLaVuelta();
      return;
    }
    const foco = document.activeElement;
    const perdido = !foco || foco === document.body || !seVe(foco);
    if (!perdido || seVe(ultimo)) return;
    soltarLaVuelta();
    if (seVe(volverA)) volverA.focus({ preventScroll: true });
  };
  const alFoco = (e: FocusEvent): void => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    ultimo = el;
    // Un botón escondido de la herramienta no cuenta: es justo adonde no tiene que caer el foco.
    const enLaHerramienta = herramienta.contains(el) && el.closest("dialog") === null && seVe(el);
    if (!enLaHerramienta) salio = true;
    // El foco volvió solo a la herramienta: a otra cosa, o al botón del menú después de pasar por la ventana.
    else if (el !== volverA || salio) soltarLaVuelta();
  };
  const mo = new MutationObserver(() => queueMicrotask(mirar));
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style", "open"] });
  document.addEventListener("focusin", alFoco, true);
  document.addEventListener("tinkazo:sellado", soltarLaVuelta);
  document.addEventListener("tinkazo:momento", soltarLaVuelta);
  soltar = () => {
    mo.disconnect();
    document.removeEventListener("focusin", alFoco, true);
    document.removeEventListener("tinkazo:sellado", soltarLaVuelta);
    document.removeEventListener("tinkazo:momento", soltarLaVuelta);
  };
}
