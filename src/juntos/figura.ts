import { clave } from "../personajes/clave";
import { figuraSvg } from "../personajes/svg";

/**
 * La figura de quien mira, la misma que tiene en el juego, para la ventana de Comprobar yo. En su módulo, que baja al tocar: pedir los
 * dos de la gente por separado los parte en otro archivo, y ese lo paga la página de quien se anota.
 */
export function figuraDe(nombre: string): HTMLImageElement {
  const img = document.createElement("img");
  img.src = `data:image/svg+xml,${encodeURIComponent(figuraSvg(clave(nombre), "grande"))}`;
  img.alt = "";
  return img;
}
