/**
 * ¿La página va con la pantalla del mundo? La marca la pone `src/ui/mundo/bandera.ts` al arrancar. Vive acá, y `cara.ts` la vuelve a exportar:
 * la portada la necesita, y así no baja lo demás de ese archivo.
 */
export const conMundo = (): boolean => typeof document !== "undefined" && document.body?.dataset?.mundo === "1";

/**
 * Si el show se dibuja con los colores de la noche. Con la cara nueva, siempre. Si no, el tema forzado en la página, y si no hay, el del
 * aparato. Una sola cuenta para el estadio (`pixi/stage.ts`), para el mundo sin WebGL y para bajar antes su imagen: con dos, a quien tenía
 * el aparato en claro se le bajaba la foto equivocada, y sin 3D el show salía de día con todo lo demás de noche.
 */
export function showDeNoche(): boolean {
  if (conMundo()) return true;
  const forzado = document.documentElement.dataset.theme;
  return forzado ? forzado !== "light" : typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}
