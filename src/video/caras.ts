/** La cara de cada persona del sorteo: la misma que tiene en la herramienta y en la foto, porque sale de la lista entera. */

import { clave, type Clave } from "../personajes/clave";
import { clavesDeLista } from "../personajes/lista";

/** Hasta cuántas personas se cuida que no haya dos iguales. Con más, cada quien tiene la figura de su nombre. */
const SIN_REPETIR = 300;

/** Una por lugar de la lista. Quien está dos veces tiene la misma cara las dos. */
export function carasDe(participantes: readonly string[]): readonly (Clave | null)[] {
  const unicos = [...new Set(participantes)], claves = unicos.length > SIN_REPETIR ? unicos.map((n) => clave(n)) : clavesDeLista(unicos);
  const de = new Map(unicos.map((n, i) => [n, claves[i] ?? null]));
  return participantes.map((n) => de.get(n) ?? null);
}
