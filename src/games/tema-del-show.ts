/**
 * Si el show se dibuja con los colores de la noche: el tema forzado en la página, y si no hay, el del aparato. Una sola cuenta
 * para el mundo sin WebGL y para bajar antes su imagen: con dos, a quien tenía el aparato en claro se le bajaba la de la noche.
 */
export function showDeNoche(): boolean {
  const forzado = document.documentElement.dataset.theme;
  return forzado ? forzado !== "light" : typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}
