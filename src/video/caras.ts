/** La cara de cada persona del sorteo: la misma que tiene en la herramienta, en el juego y en la foto, porque sale de la lista entera. */

import type { Clave } from "../personajes/clave";
import { clavesDeLasLineas } from "../quien-es-quien";

/** Una por lugar de la lista. Quien está dos veces tiene la misma cara las dos. */
export const carasDe = (participantes: readonly string[]): readonly (Clave | null)[] => clavesDeLasLineas(participantes);
