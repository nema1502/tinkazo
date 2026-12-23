/**
 * A lo que se llega con Tab adentro de `raiz`: lo que se ve. Un botón escondido con una hoja de estilos sigue estando en la página, y si la
 * vuelta del foco lo cuenta como el último, Mayúsculas y Tab no hace nada y Tab se sale de la ventana.
 */
export function alTeclado(raiz: HTMLElement, foco: string): HTMLElement[] {
  const seVe = (el: Element): boolean => {
    for (let e: Element | null = el; e; e = e === raiz ? null : e.parentElement) if (getComputedStyle(e).display === "none") return false;
    return true;
  };
  return [...raiz.querySelectorAll<HTMLElement>(foco)].filter((el) => !el.closest("[hidden]") && seVe(el));
}
