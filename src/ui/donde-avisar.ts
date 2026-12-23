/**
 * De dónde cuelga un aviso de la cuenta (#773). Las ventanas del mundo son `<dialog>`: con una abierta, todo lo de afuera queda
 * detrás y no se puede tocar, y un pago que no salió decía su porqué donde nadie lo veía. Con una abierta el aviso va adentro. Si esa
 * ventana se cierra con el aviso puesto, sigue en la página. Fuera del mundo va donde siempre.
 */

/** La ventana de adelante: la que tiene el foco o, si ninguna lo tiene, la última que se abrió. */
function laDeAdelante(): HTMLDialogElement | null {
  if (!document.body.hasAttribute("data-mundo-vivo")) return null;
  const abiertas = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
  return abiertas.find((d) => d.contains(document.activeElement)) ?? abiertas[abiertas.length - 1] ?? null;
}

/** Lo cuelga de la ventana de adelante. Devuelve si había una. */
export function colgarDeLaVentana(el: HTMLElement): boolean {
  const ventana = laDeAdelante();
  if (!ventana) return false;
  ventana.append(el);
  const mo = new MutationObserver(() => {
    if (ventana.open && el.isConnected) return;
    mo.disconnect();
    if (!ventana.contains(el)) return;
    // Puede haber otra detrás de la que se cerró: el aviso pasa a esa.
    if (!colgarDeLaVentana(el)) document.body.append(el);
  });
  mo.observe(ventana, { attributes: true, attributeFilter: ["open"], childList: true });
  return true;
}

export function colgarElAviso(el: HTMLElement): void {
  if (!colgarDeLaVentana(el)) document.body.append(el);
}
