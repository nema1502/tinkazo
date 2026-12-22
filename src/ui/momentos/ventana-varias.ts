/**
 * Participaciones en su propia ventana (#626, parte 1b): el panel de siempre (`#varias-panel`, `../participants.ts`) entra entero en
 * un diálogo centrado, con el buscador, un renglón por persona y Listo como su única acción. La hoja sigue detrás, sin moverse.
 *
 * Quien abre y cierra el panel sigue siendo `participants.ts` (con `hidden`): este archivo lo mira y abre o cierra la ventana. Escape
 * y un toque afuera son Listo. Al cerrar, el foco vuelve a `volverA`. Nada de esto decide quién gana.
 */
export function armarVentanaDeVarias(seccion: HTMLElement, volverA: () => HTMLElement | null, deshacer: Array<() => void>): void {
  const panel = document.getElementById("varias-panel");
  if (!panel) return;
  const marca = document.createComment("momento varias");
  panel.before(marca);
  const dlg = document.createElement("dialog");
  dlg.id = "momento-varias";
  dlg.className = "momento-menu momento-varias";
  dlg.setAttribute("aria-labelledby", "varias-titulo");
  dlg.append(panel);
  seccion.append(dlg);

  const listo = (): void => document.getElementById("btn-varias-listo")?.click();
  const abierta = (): boolean => dlg.hasAttribute("open");
  const cerrar = (): void => {
    if (!abierta()) return;
    if (typeof dlg.close === "function") dlg.close();
    dlg.removeAttribute("open");
    const foco = document.activeElement;
    if (!foco || foco === document.body || dlg.contains(foco) || foco.closest("[hidden]") !== null) volverA()?.focus({ preventScroll: true });
  };
  const mirar = (): void => {
    if (panel.hidden) {
      cerrar();
      return;
    }
    if (abierta()) return;
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
    // En el celular el foco en el buscador abriría el teclado encima de la lista: ahí va a Listo.
    const tactil = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const buscar = document.getElementById("varias-buscar");
    const destino = !tactil && buscar && buscar.closest("[hidden]") === null ? buscar : document.getElementById("btn-varias-listo");
    destino?.focus({ preventScroll: true });
  };
  const alSalir = (e: Event): void => {
    if (e instanceof KeyboardEvent && e.key !== "Escape") return;
    e.preventDefault();
    listo();
  };
  dlg.addEventListener("keydown", alSalir);
  dlg.addEventListener("cancel", alSalir);
  dlg.addEventListener("click", (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) listo();
  });
  const mo = new MutationObserver(mirar);
  mo.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  mirar();
  deshacer.push(() => {
    mo.disconnect();
    if (abierta() && typeof dlg.close === "function") dlg.close();
    marca.replaceWith(panel);
    dlg.remove();
  });
}
