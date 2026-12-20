/**
 * La guarda del salto solo a la mesa (#626): en el celular, al pegar una lista limpia la hoja salta sola a la mesa, y Sellar
 * queda justo donde estaba Pegar lista, bajo el mismo dedo. La lectura del portapapeles tarda, así que el salto llega un rato
 * después del toque: un segundo toque nervioso caería en Sellar, que es público y no se deshace. Durante un momento después del
 * salto la tecla no responde. Con el teclado pasa lo mismo: Enter y Espacio sobre la tecla llegan como un `click`.
 *
 * Solo el salto que pide pegar o traer un archivo arma la guarda: con Seguir la persona ya eligió ir a la mesa.
 */

/** Cuánto no responde la tecla después del salto solo: lo mismo que la guarda de después de soltar un sorteo. */
export const GUARDA_DEL_SALTO_MS = 700;

/**
 * Escucha los toques de la mesa antes que nadie y deja pasar los de la tecla solo cuando la guarda venció. Devuelve con qué
 * marcar el salto. El reloj se inyecta para las pruebas.
 */
export function atarGuardaDelSalto(tecla: HTMLElement, mesa: HTMLElement, deshacer: Array<() => void>, reloj: () => number = () => performance.now()): () => void {
  let saltoEn = -Infinity;
  const alTocar = (e: Event): void => {
    if (reloj() - saltoEn >= GUARDA_DEL_SALTO_MS) return;
    if (!(e.target instanceof Element) || !tecla.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  mesa.addEventListener("click", alTocar, true);
  deshacer.push(() => mesa.removeEventListener("click", alTocar, true));
  return () => {
    saltoEn = reloj();
  };
}
