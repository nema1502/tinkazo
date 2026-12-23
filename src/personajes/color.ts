/**
 * Un color por persona: el de su ropa y su gorro (`paleta.ts`), y el de lo suyo que no es su figura, como la onda de un golpe o un
 * aro. No significa nada, solo separa.
 *
 * Son los acentos de la marca (docs/marca.md) sin el amarillo, que es de quien ganó y de nadie más: antes del resultado nadie
 * puede tenerlo.
 */

import { SEPARADOR, type Clave } from "./clave";
import { semilla } from "./semilla";

export const COLORES: readonly string[] = ["#e93d9c", "#ff7a1a", "#00a896", "#6c4ce0"];

/** El gris apagado de la marca, para el hueco neutro. */
export const COLOR_SIN_NOMBRE = "#6b655b";

/** Lo que le toca a un nombre entre varios. Sale del nombre a secas: la clave que da una lista trae algo más al final, y no cambia por eso. */
export const toca = (clave: Clave, que: string, n: number): number => semilla(`${que} ${clave.split(SEPARADOR)[0]}`) % n;

export function colorDePersona(clave: Clave | null): string {
  return (clave !== null && COLORES[toca(clave, "color", COLORES.length)]) || COLOR_SIN_NOMBRE;
}
