import type { Game } from "../../state";
import type { ModuloLargada } from "./tipos";

/**
 * Qué juegos tienen su largada en 3D y cómo se baja cada una, de a una y recién cuando se va a ver. Los que no están acá se
 * quedan con su imagen: hoy, la ruleta, que ya tiene su show en 3D pero todavía no su largada.
 */
const LARGADAS: Partial<Record<Game, () => Promise<ModuloLargada>>> = {
  race: () => import("./carrera"),
  sapo: () => import("./sapo"),
  trompo: () => import("./trompo"),
  pinata: () => import("./pinata"),
  guajojo: () => import("./guajojo"),
  toborochi: () => import("./toborochi"),
  bolillas: () => import("./bolillas"),
};

/** Los juegos con largada. */
export const CON_LARGADA = Object.keys(LARGADAS) as Game[];

/** Lo que baja la largada de un juego, o null si no tiene. */
export const cargaDeLaLargada = (juego: Game): (() => Promise<ModuloLargada>) | null => (Object.prototype.hasOwnProperty.call(LARGADAS, juego) ? (LARGADAS[juego] ?? null) : null);
