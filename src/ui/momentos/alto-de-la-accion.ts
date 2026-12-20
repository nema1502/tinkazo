/**
 * El alto de la barra pegada de Seguir (`.momento-accion`), publicado en `--accion-alto` (#626). En el celular la barra queda
 * pegada abajo y, con el motivo que frena escrito debajo de Seguir, crece a dos o tres líneas. El margen de abajo de la página
 * (`scroll-padding-bottom`, src/ficha.css) usa este alto: así el renglón o el botón que recibe el foco queda arriba de la barra,
 * nunca debajo de ella.
 *
 * Se mide la barra a la vista (la del momento de ahora). Devuelve cómo dejar de medir, que también saca la variable.
 */
export function publicarAltoDeLaAccion(acciones: readonly HTMLElement[]): () => void {
  if (typeof ResizeObserver !== "function") return () => undefined;
  const raiz = document.documentElement.style;
  const medir = (): void => {
    const altos = acciones.map((a) => (a.isConnected && a.closest("[hidden]") === null ? a.getBoundingClientRect().height : 0));
    const alto = Math.ceil(Math.max(0, ...altos));
    if (alto > 0) raiz.setProperty("--accion-alto", `${alto}px`);
    else raiz.removeProperty("--accion-alto");
  };
  const vigia = new ResizeObserver(medir);
  for (const a of acciones) vigia.observe(a);
  return () => {
    vigia.disconnect();
    raiz.removeProperty("--accion-alto");
  };
}
