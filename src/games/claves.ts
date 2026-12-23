import { nombreDePersona } from "../participaciones";
import { clave, type Clave } from "../personajes/clave";
import { clavesDeLista } from "../personajes/lista";
import { caraDelShow } from "./cara";

/** Hasta cuántas personas se cuida que no haya dos iguales, como en la herramienta. */
const SIN_REPETIR = 300;

/**
 * El personaje de cada línea de la lista del show, el mismo que esa persona tiene en la herramienta, en los rótulos y en el final.
 *
 * Lo dice la pantalla del show, que mira la lista entera: sin quien ya ganó, o con varias participaciones, repartirlos de nuevo acá
 * le daría a alguien otra ropa. Sin ella salen de la misma cuenta: una persona es un solo personaje, tenga las líneas que tenga.
 */
export function clavesDelShow(nombres: readonly string[]): (Clave | null)[] {
  const cara = caraDelShow(), suyas = nombres.map((n) => cara?.clave?.(n));
  if (suyas.every((k) => k !== undefined)) return suyas as (Clave | null)[];
  const personas = nombres.map(nombreDePersona), unicas = [...new Set(personas)], claves = unicas.length > SIN_REPETIR ? unicas.map((n) => clave(n)) : clavesDeLista(unicas);
  const de = new Map(unicas.map((n, i) => [n, claves[i] ?? null]));
  return personas.map((n) => de.get(n) ?? null);
}
