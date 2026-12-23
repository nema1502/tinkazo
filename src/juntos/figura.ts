import { clave } from "../personajes/clave";
import { retratoListo } from "../personajes/retrato";
import { figuraSvg } from "../personajes/svg";
import { quienEsQuien } from "../quien-es-quien";

/**
 * La figura de quien mira, la misma que tiene en el juego porque sale de la misma lista, para la ventana de Comprobar yo. En su módulo, que baja al tocar: pedir los
 * dos de la gente por separado los parte en otro archivo, y ese lo paga la página de quien se anota.
 */
export function figuraDe(nombre: string, lista: readonly string[]): HTMLImageElement {
  const gente = quienEsQuien(lista), suya = gente.esta(nombre) ? gente.clave(nombre) : clave(nombre);
  const img = document.createElement("img");
  // Su muñeco, que ya está hecho si esta página lo mostró. Si no, su figura.
  img.src = retratoListo(suya)?.toDataURL() ?? `data:image/svg+xml,${encodeURIComponent(figuraSvg(suya, "grande"))}`;
  img.alt = "";
  return img;
}
