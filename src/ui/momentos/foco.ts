/**
 * Llevar el foco a la tecla de sellar, sin perderlo (#626, parte 7). Varios caminos de siempre terminan con el foco en la tecla:
 * recuperar la lista anterior, deshacer un archivo, destrabar el sello y seguir sin cuenta. Con la herramienta por momentos la
 * tecla vive en todo listo, que está escondido mientras se arma la lista o los premios, y `focus()` sobre algo escondido no hace
 * nada: el foco caía al principio de la página. Acá va a la acción del momento a la vista (Pasar a los premios, Seguir) o, si
 * todavía no se puede seguir, a su título.
 *
 * Mira solo la página (las secciones que arma `momentos.ts`), sin importar ese módulo. Con momentos espera a que se pinte lo
 * que acaba de cambiar (la lista que se recuperó, el sello que se soltó): `trasLaPintura`. Sin la bandera es lo de siempre, en
 * el acto.
 */

export const seVe = (el: Element | null): el is HTMLElement => el instanceof HTMLElement && el.isConnected && el.closest("[hidden]") === null;

/** El momento a la vista, si la herramienta por momentos está armada. */
export const momentoALaVista = (): HTMLElement | null => document.querySelector<HTMLElement>("#sec-participants section.momento:not([hidden])");

/**
 * Corre `fn` cuando el momento ya se pintó con lo que acaba de cambiar. El observador de la lista de `momentos.ts` se entera una
 * vuelta después del cambio y pinta en la vuelta siguiente (así ve los avisos que se escriben en el mismo toque): el foco espera
 * esas dos vueltas, si no, elegiría con el momento de antes (Pegar lista todavía escondido, o a la vista y por irse).
 */
export function trasLaPintura(fn: () => void): void {
  queueMicrotask(() => queueMicrotask(fn));
}

/**
 * La acción del momento que recibe el foco: la primera de color que se ve (en la hoja Pegar lista y Seguir comparten lugar y
 * una de las dos está escondida) y que se puede tocar, o si no hay, el título del momento.
 */
export function accionDelMomento(momento: HTMLElement): HTMLElement | null {
  const accion = [...momento.querySelectorAll<HTMLButtonElement>(".momento-accion > .primary")].find((b) => seVe(b)) ?? null;
  return accion && !accion.disabled ? accion : momento.querySelector<HTMLElement>(".momento-titulo");
}

/** Adónde va el foco: la tecla, o con la tecla escondida la acción del momento a la vista o su título. */
function destinoDeLaTecla(): HTMLElement | null {
  const tecla = document.getElementById("btn-freeze");
  const momento = momentoALaVista();
  if (!momento || seVe(tecla)) return tecla;
  return accionDelMomento(momento);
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
  trasLaPintura(() => enfocarAhora(antes));
}

/**
 * En la mesa por momentos (#626) la acción principal de la hoja es Pegar lista con la lista vacía y también con un solo nombre:
 * la mesa recién aparece con dos. Sin la bandera, con la lista cerrada o en el ejemplo, no cambia nada.
 */
export function pegarSigueConUno(personas: number, bloqueada: boolean): boolean {
  return !bloqueada && personas === 1 && typeof document !== "undefined" && document.body.dataset.ficha === "momentos";
}
