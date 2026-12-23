import type { Clave } from "../../personajes/clave";
import { clavesDePersonas } from "../../quien-es-quien";

/** El dibujo de cada persona, el mismo en el mundo y en el show (#773): la regla de todos vive en `../../quien-es-quien.ts`. */
export { clavesDeLaGente } from "../../quien-es-quien";
/** Lo mismo sin recordarlo: la lista con alguien a medio escribir no pisa la de verdad. */
export const clavesSinGuardar = (nombres: readonly string[]): (Clave | null)[] => clavesDePersonas(nombres);
