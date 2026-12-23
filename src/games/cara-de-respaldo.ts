import { laListaCerrada } from "../lista-cerrada";
import { clave } from "../personajes/clave";
import { quienEsQuien } from "../quien-es-quien";
import { conMundo } from "../ui/espera-viva/eleccion";
import { retratoDe } from "../ui/show/gentio";

/**
 * La cara de alguien en un juego si la pantalla del show no llegó a bajar: con la cara nueva sigue siendo su personaje, el mismo de la
 * lista, y nunca el emblema (#542). Sin la cara nueva, `null`, y el juego dibuja lo de siempre.
 */
export function caraDeRespaldo(nombre: string, lado: number, en?: HTMLCanvasElement): HTMLCanvasElement | null {
  if (!conMundo()) return null;
  const gente = quienEsQuien(laListaCerrada() ?? []);
  return retratoDe(gente.esta(nombre) ? gente.clave(nombre) : clave(nombre), lado, en);
}

/** ¿Va la persona en vez del emblema, haya llegado o no la pantalla del show? */
export const conPersonas = (): boolean => conMundo();
