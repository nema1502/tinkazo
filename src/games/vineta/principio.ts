import type { Game } from "../../state";

/**
 * Las tres imágenes de la tarjeta del principio: esto hacemos, así te vas, así ganás. Son fotos del juego de verdad (`scripts/capturas-principio.mjs`) y
 * van en `public/juegos/principio/`, tres por juego y por tema. Un juego que todavía no las tiene muestra la tarjeta con su regla escrita.
 *
 * La tercera dice cómo gana una sola persona. En un orden de turnos, en un stand y con varios premios diría algo que no es: ahí va la tarjeta de siempre,
 * salvo que el juego tenga una tercera imagen propia para ese caso. Puro: la dibuja `principio-vista.ts`.
 */
export type OtroCaso = "orden" | "stand" | "varios";

/** Los juegos que ya las tienen, y para qué casos tienen además una tercera propia (`<juego>-3-<caso>.webp`). Un juego suma las suyas acá. */
const LAS_TIENEN: Readonly<Partial<Record<Game, readonly OtroCaso[]>>> = { race: [] };

export interface Tarjeta {
  readonly juego: Game;
  /** Cuántos premios se dan en este juego y en todo el sorteo. */
  readonly premios: number;
  readonly orden: boolean;
  readonly stand: boolean;
}

/** Las direcciones de las tres, o null si en esta tarjeta no van. */
export function imagenesDelPrincipio({ juego, premios, orden, stand }: Tarjeta, noche: boolean): readonly [string, string, string] | null {
  const propias = LAS_TIENEN[juego], caso: OtroCaso | null = orden ? "orden" : stand ? "stand" : premios > 1 ? "varios" : null;
  if (!propias || (caso && !propias.includes(caso))) return null;
  const de = (cual: string): string => `/juegos/principio/${juego}-${cual}${noche ? "" : "-light"}.webp`;
  return [de("1"), de("2"), de(caso ? `3-${caso}` : "3")];
}

/** Cada cuánto entra una, en segundos: aunque tarden en bajar, las tres se ven también cuando la sala tiene la lectura más corta (`lecturaMinimaS`). */
export const CADA = 0.2;
/** Lo que se espera a que bajen con la tarjeta ya puesta. Más tarde no se cambia nada: ya se está leyendo la de siempre. */
export const LAS_ESPERA_MS = 500;
