import type { PerfilMusica } from "../sonidos/carrera";
import { RITMOS, type RitmoId } from "./elegidos";
import type { Estilo } from "./estilo";
import { perfilMezcla, TRIM_MEZCLA } from "./mezcla";
import { perfilEn8Bits, TRIM_8_BITS } from "./ocho-bits";
import { perfilDeRitmo, type Ritmo } from "./partitura";
import { PERFILES } from "./perfiles";
import { TABLAS } from "./tablas";

/**
 * Quién toca los ocho ritmos en cada estilo. Un estilo son dos cosas: la función que convierte una tabla en un arreglo, y cuánto se sube
 * cada ritmo para quedar en -18 LUFS cuando suena solo. Baja con la página de escucha, y en el ejemplo de un juego solo si la dirección pide uno.
 */
const TOCAN: Readonly<Record<Estilo, { arma: (r: Ritmo) => PerfilMusica; trim: (id: RitmoId) => number }>> = {
  tambores: { arma: perfilDeRitmo, trim: (id) => TABLAS[id].trim },
  "8bits": { arma: perfilEn8Bits, trim: (id) => TRIM_8_BITS[id] },
  mezcla: { arma: perfilMezcla, trim: (id) => TRIM_MEZCLA[id] },
};

/** Los ocho en un estilo, con el volumen que llevan dentro de un juego. */
export const perfilesEn = (e: Estilo): Record<RitmoId, PerfilMusica> => Object.fromEntries(RITMOS.map((r) => [r, TOCAN[e].arma(TABLAS[r])])) as Record<RitmoId, PerfilMusica>;

/** Desde acá, los ritmos de los juegos de esta página suenan en ese estilo. Solo para el ejemplo que se abre con `&estilo=` (`en-el-juego.ts`). */
export const ponerEstilo = (e: Estilo): void => void Object.assign(PERFILES, perfilesEn(e));

/** Un ritmo en un estilo y con qué volumen suena solo, como en la página de escucha. */
export const muestraDe = (e: Estilo, id: RitmoId): { toca: PerfilMusica; trim: number } => ({ toca: TOCAN[e].arma(TABLAS[id]), trim: TOCAN[e].trim(id) });
