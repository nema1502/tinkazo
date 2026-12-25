import type { Game } from "../../state";
import type { ModuloLargada } from "./tipos";

/**
 * Qué juegos tienen su largada en 3D y cómo se baja cada una, de a una y recién cuando se va a ver. Los que no están acá se
 * quedan con su imagen.
 */
const LARGADAS: Partial<Record<Game, () => Promise<ModuloLargada>>> = {
  race: () => import("./carrera"),
  sapo: () => import("./sapo"),
  trompo: () => import("./trompo"),
  pinata: () => import("./pinata"),
  guajojo: () => import("./guajojo"),
  toborochi: () => import("./toborochi"),
  bolillas: () => import("./bolillas"),
  wheel: () => import("./ruleta"),
  // Las ediciones se eligen solo con su fila (`src/ui/juegos-de-premio/`).
  ...(import.meta.env.VITE_JUEGOS_DE_PREMIO === "1" ? { salar: () => import("./salar") } : {}),
};

/** Los juegos con largada. */
export const CON_LARGADA = Object.keys(LARGADAS) as Game[];

/** Lo que baja la largada de un juego, o null si no tiene. */
export const cargaDeLaLargada = (juego: Game): (() => Promise<ModuloLargada>) | null => (Object.prototype.hasOwnProperty.call(LARGADAS, juego) ? (LARGADAS[juego] ?? null) : null);
