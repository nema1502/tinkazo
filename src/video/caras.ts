/** La cara de cada persona del sorteo: la misma que tiene en la herramienta, en el juego y en la foto, porque sale de la lista entera. */

import type { Clave } from "../personajes/clave";
import { crearGentio } from "../ui/show/gentio";

/** Una por lugar de la lista. Quien está dos veces, o tiene varias participaciones, tiene la misma cara en todas: es lo que dice el show. */
export function carasDe(participantes: readonly string[]): readonly (Clave | null)[] {
  const g = crearGentio(participantes);
  return participantes.map((n) => g.clave(n));
}
