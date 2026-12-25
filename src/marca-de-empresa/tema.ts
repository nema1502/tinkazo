/** Si la página va en oscuro: el tema elegido o, sin uno, el del aparato. */
export function temaOscuro(): boolean {
  const elegido = document.documentElement.dataset.theme;
  return elegido ? elegido === "dark" : typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}
/** Avisa cuando cambia. Devuelve con qué dejar de oír. */
export function alCambiarElTema(fn: () => void): () => void {
  const mira = new MutationObserver(fn), aparato = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  mira.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  aparato?.addEventListener?.("change", fn);
  return () => {
    mira.disconnect();
    aparato?.removeEventListener?.("change", fn);
  };
}
