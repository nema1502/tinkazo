/**
 * Llevar el foco a la tecla de sellar, sin perderlo (#626, parte 7). Varios caminos de siempre terminan con el foco en la tecla:
 * recuperar la lista anterior, deshacer un archivo, destrabar el sello y seguir sin cuenta. Con la herramienta por momentos la
 * tecla vive en todo listo, que está escondido mientras se arma la lista o los premios, y `focus()` sobre algo escondido no hace
 * nada: el foco caía al principio de la página. Acá va a la acción del momento a la vista (Pasar a los premios, Seguir) o, si
 * todavía no se puede seguir, a su título.
 *
 * Mira solo la página (las secciones que arma `momentos.ts`), sin importar ese módulo. Con momentos espera a que se pinte lo
 * que acaba de cambiar (la lista que se recuperó, el sello que se soltó): los observadores de la página corren antes. Sin la
 * bandera es lo de siempre, en el acto.
 */

export const seVe = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.closest("[hidden]") === null;

/** El momento a la vista, si la herramienta por momentos está armada. */
export const momentoALaVista = (): HTMLElement | null => document.querySelector<HTMLElement>("#sec-participants section.momento:not([hidden])");

/** Adónde va el foco: la tecla, o con la tecla escondida la acción del momento a la vista o su título. */
function destinoDeLaTecla(): HTMLElement | null {
  const tecla = document.getElementById("btn-freeze");
  const momento = momentoALaVista();
  if (!momento || seVe(tecla)) return tecla;
  const accion = momento.querySelector<HTMLButtonElement>(".momento-accion > .primary");
  return accion && !accion.disabled && seVe(accion) ? accion : momento.querySelector<HTMLElement>(".momento-titulo");
}

function enfocarAhora(antes?: (destino: HTMLElement) => void): void {
  const destino = destinoDeLaTecla();
  if (!destino) return;
  antes?.(destino);
  destino.focus({ preventScroll: true });
}

/**
 * Lleva el foco a la tecla de sellar o, con la herramienta por momentos y la tecla escondida, a lo que sigue en el momento.
 * `antes` recibe el elemento que de verdad va a tener el foco, justo antes: para atarle una nota que el lector de pantalla diga.
 */
export function enfocarLaTecla(antes?: (destino: HTMLElement) => void): void {
  if (!momentoALaVista()) {
    enfocarAhora(antes);
    return;
  }
  queueMicrotask(() => enfocarAhora(antes));
}
