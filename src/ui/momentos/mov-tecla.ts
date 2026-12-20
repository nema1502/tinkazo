import { asentar, reasentar } from "../movimiento";

/**
 * La tecla con peso (#626, el movimiento, etapa 1): mira a la acción principal de cada momento, sin tocar a quien escribe su
 * texto. Pegar lista, Seguir con 12 personas y Sellar se turnan en el mismo lugar.
 *
 * - Si cambia de función (otra clave en `data-i`, o aparece otro botón en su lugar), se re-asienta: arranca 3 px hundida y
 *   vuelve con peso. Es la misma tecla, que se vuelve a apoyar con otro nombre.
 * - Si pasa de apagada a prendida, se arma desde abajo con su canto, una vez.
 * - Si solo cambia el número, no se mueve.
 * - Con la lista cerrada no hace nada: el momento del sorteo no suma movimiento.
 *
 * Nada de esto cambia un estado: el texto y el foco ya cambiaron cuando el gesto empieza.
 */

const prendida = (b: HTMLElement): boolean => !(b as HTMLButtonElement).disabled && b.getAttribute("aria-disabled") !== "true";
const aLaVista = (b: HTMLElement): boolean => b.isConnected && b.closest("[hidden]") === null && b.style.display !== "none";
const cerrada = (): boolean => document.getElementById("sec-participants")?.classList.contains("lista-cerrada") === true;

interface Recuerdo {
  clave: string;
  prendida: boolean;
  visible: boolean;
}

/** Vigila los botones dados. Devuelve cómo dejar de vigilarlos. */
export function vigilarLaTecla(botones: readonly HTMLElement[]): () => void {
  if (typeof MutationObserver === "undefined") return () => undefined;
  const antes = new Map<HTMLElement, Recuerdo>();
  const leer = (b: HTMLElement): Recuerdo => ({ clave: b.dataset.i ?? b.dataset.tecla ?? "", prendida: prendida(b), visible: aLaVista(b) });
  for (const b of botones) antes.set(b, leer(b));
  const mirar = (): void => {
    for (const b of botones) {
      const ahora = leer(b);
      const era = antes.get(b);
      antes.set(b, ahora);
      if (!era || cerrada() || !ahora.visible) continue;
      if (!era.visible) reasentar(b);
      else if (!era.prendida && ahora.prendida) asentar(b, { tocable: true });
      else if (era.clave !== ahora.clave) reasentar(b);
    }
  };
  const mo = new MutationObserver(mirar);
  for (const b of botones) {
    mo.observe(b, { attributes: true, attributeFilter: ["data-i", "data-tecla", "disabled", "aria-disabled", "hidden", "style"] });
    const padre = b.parentElement;
    if (padre) mo.observe(padre, { attributes: true, attributeFilter: ["hidden"] });
  }
  return () => mo.disconnect();
}
