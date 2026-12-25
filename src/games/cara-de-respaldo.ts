import { laListaCerrada } from "../lista-cerrada";
import { clave } from "../personajes/clave";
import { quienEsQuien, versionDeLaGente, type QuienEsQuien } from "../quien-es-quien";
import { conMundo } from "../ui/espera-viva/eleccion";
import { retratoDe } from "../ui/show/gentio";

let sabida: { readonly version: number; readonly lista: readonly string[]; readonly gente: QuienEsQuien } | null = null;
/** La gente del sorteo de ahora. Se arma una vez por lista: un juego pide una cara por persona, y algunas en pleno show. */
function laGente(): QuienEsQuien {
  const lista = laListaCerrada() ?? [], antes = sabida, version = versionDeLaGente();
  if (antes && antes.version === version && antes.lista.length === lista.length && lista.every((n, i) => n === antes.lista[i])) return antes.gente;
  sabida = { version, lista, gente: quienEsQuien(lista) };
  return sabida.gente;
}

/**
 * La cara de alguien en un juego si la pantalla del show no llegó a bajar: con la cara nueva sigue siendo su personaje, el mismo de la
 * lista, y nunca el emblema (#542). Sin la cara nueva, `null`, y el juego dibuja lo de siempre.
 */
export function caraDeRespaldo(nombre: string, lado: number, en?: HTMLCanvasElement): HTMLCanvasElement | null {
  if (!conMundo()) return null;
  const gente = laGente();
  return retratoDe(gente.esta(nombre) ? gente.clave(nombre) : clave(nombre), lado, en);
}

/** ¿Va la persona en vez del emblema, haya llegado o no la pantalla del show? */
export const conPersonas = (): boolean => conMundo();
