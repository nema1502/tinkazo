/**
 * Un color por persona, para lo suyo que no es su figura: la onda de un golpe, un aro. No significa nada, solo separa.
 *
 * Son los acentos de la marca (docs/marca.md) sin el amarillo, que es de quien ganó y de nadie más: antes del resultado nadie
 * puede tenerlo.
 */

import { SEPARADOR, type Clave } from "./clave";
import { semilla } from "./semilla";

export const COLORES: readonly string[] = ["#e93d9c", "#ff7a1a", "#00a896", "#6c4ce0"];

/** El gris apagado de la marca, para el hueco neutro. */
export const COLOR_SIN_NOMBRE = "#6b655b";

export function colorDePersona(clave: Clave | null): string {
  // Sale del nombre a secas: la clave que da una lista trae algo más al final, y el color no cambia por eso.
  return (clave !== null && COLORES[semilla(`color ${clave.split(SEPARADOR)[0]}`) % COLORES.length]) || COLOR_SIN_NOMBRE;
}
