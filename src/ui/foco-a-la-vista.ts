/**
 * El foco, cuando lo que lo tenía desaparece, pasa a un control que se pueda usar: habilitado y a la vista. `focus()` sobre
 * un botón apagado o escondido no hace nada, y el foco se perdía en el cuerpo de la página: quien usa el teclado o un lector
 * perdía su lugar.
 */

/** Se ve: ni él ni lo que lo contiene están escondidos. Donde el navegador sabe decirlo, lo dice él. */
export function seVe(el: Element): boolean {
  if (!el.isConnected) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (e instanceof HTMLElement && e.hidden) return false;
    if (getComputedStyle(e).display === "none") return false;
    // Lo que guarda un pliegue cerrado no se ve, salvo su rótulo.
    const pliegue = e.parentElement;
    if (pliegue instanceof HTMLDetailsElement && !pliegue.open && e.tagName !== "SUMMARY") return false;
  }
  return typeof (el as HTMLElement).checkVisibility === "function" ? (el as HTMLElement).checkVisibility() : true;
}

/** Se puede tocar: está a la vista y no está apagado. */
export function sePuedeUsar(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !seVe(el)) return false;
  return !(el as HTMLButtonElement).disabled;
}

/** Da el foco al primero de la lista que se pueda usar. Dice si alguno lo recibió. */
export function enfocarElPrimeroQueSeVe(candidatos: ReadonlyArray<Element | string | null | undefined>): boolean {
  for (const c of candidatos) {
    const el = typeof c === "string" ? document.querySelector(c) : c;
    if (!sePuedeUsar(el)) continue;
    el.focus({ preventScroll: true });
    if (document.activeElement === el) return true;
  }
  return false;
}
