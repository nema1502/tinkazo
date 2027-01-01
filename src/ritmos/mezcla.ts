import type { Banda } from "../music";
import type { Golpe, PerfilMusica } from "../sonidos/carrera";
import type { RitmoId } from "./elegidos";
import { mesaDelRitmo, tocarPercusion } from "./instrumentos";
import { arregloEn8Bits, hacerleLugar, mesaDe, rematarEn8Bits, tocarEn8Bits } from "./ocho-bits";
import { COMPASES, EN_UN_JUEGO, perfilDeRitmo, type Ritmo } from "./partitura";

/**
 * La mezcla: las voces de la consola (`ocho-bits.ts`) con los tambores de la banda (`instrumentos.ts`).
 *
 * La melodía, la segunda voz, el arpegio y el bajo son los de 8 bits. El bombo, la caja, las palmas y lo propio de cada ritmo son los de
 * cuero, metal y madera, con sus variantes y su sala. Los dos salen por la misma mesa: el fondo le hace lugar al bombo, y el silencio de
 * antes del golpe los calla a todos.
 */

/** Cuánto se sube cada ritmo para quedar en -18 LUFS, como los otros dos. Sale de medirlo con `scripts/audit-ritmos.mjs --estilo mezcla`. */
export const TRIM_MEZCLA: Readonly<Record<RitmoId, number>> = { caporal: 1.23, taquirari: 1.38, morenada: 1.33, kullawada: 1.38, cueca: 1.66, saya: 1.16, cumbia: 1.38, marinera: 1.4 };

/** La banda de los tambores: la misma, saliendo por la mesa de la consola. */
const conCueros = (b: Banda, semicorchea?: number): Banda => ({ ...b, bus: mesaDe(b, semicorchea, true).golpes });

/** Toca un golpe de la mezcla: las voces van a la consola y los tambores a la banda. */
function tocar(b: Banda, g: Golpe, t: number, semicorchea?: number): void {
  const m = mesaDe(b, semicorchea, true);
  if (g.k === "consola") return tocarEn8Bits(b, g, t);
  tocarPercusion(conCueros(b), g, t);
  if (g.k === "percusion" && (g.de === "bombo" || g.de === "cajon-grave")) hacerleLugar(m, g.v, t);
}

/** El golpe de quien gana, con el bombo, la caja y el platillo de la banda. */
export function rematarLaMezcla(b: Banda, t: number): void {
  mesaDe(b, 0.075, true);
  rematarEn8Bits(b, t, (de, en, v, lugar) => tocar(b, { k: "percusion", de, t: 0, v: Math.min(1.2, v), lugar }, t + en));
}

/** El arreglo de un ritmo con las voces de la consola y los tambores de la banda, listo para el secuenciador. */
export function perfilMezcla(r: Ritmo): PerfilMusica {
  const semicorchea = 60 / r.pulso / COMPASES[r.compas].pulso;
  return {
    ...perfilDeRitmo(r),
    trim: TRIM_MEZCLA[r.id] * EN_UN_JUEGO,
    deLaRonda: (semilla) => arregloEn8Bits(r, semilla, true),
    percusion: (b, g, t) => tocar(b, g, t, semicorchea),
    // Las palmas las toca la banda de siempre: van con los tambores.
    mesa: (b, g) => (g.k === "palmas" ? mesaDelRitmo(conCueros(b, semicorchea), g) : b),
    remate: rematarLaMezcla,
  };
}
