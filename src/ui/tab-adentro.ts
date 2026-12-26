import { seVe } from "./foco-a-la-vista";

/** Lo que se puede tocar con el teclado. */
const TOCABLE = 'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * El Tab da la vuelta adentro de una ventana que tapa la página: del último pasa al primero, y al revés con Mayúsculas. Sin esto seguía
 * por los botones de atrás, que no se ven.
 */
export function tabAdentro(e: KeyboardEvent, ventana: HTMLElement): void {
  if (e.key !== "Tab") return;
  const van = [...ventana.querySelectorAll<HTMLElement>(TOCABLE)].filter((x) => !x.closest("[inert]") && seVe(x));
  const primero = van[0] ?? ventana, ultimo = van[van.length - 1] ?? ventana, foco = document.activeElement;
  const adentro = foco !== null && foco !== ventana && ventana.contains(foco);
  if (adentro && foco !== (e.shiftKey ? primero : ultimo)) return;
  e.preventDefault();
  (e.shiftKey ? ultimo : primero).focus({ preventScroll: true });
}
