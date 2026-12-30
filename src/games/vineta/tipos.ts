import type { Game } from "../../state";
import type { Nivel3D } from "../tres/calidad";

/**
 * La viñeta de todos los juegos: la cara de alguien en grande, lo que le pasa en un globo, su nombre y la flecha hacia su muñeco.
 *
 * Quién lleva y cuándo lo dice `reglas.ts`, dónde va `lugar.ts`, y la dibuja `vista.ts` con PixiJS. Adentro del marco se ve a la persona de verdad,
 * moviéndose: eso lo dibuja el 3D (`camara-3d.ts`). Acá están los tipos que van de un lado al otro, sin three.js, sin PixiJS y sin DOM.
 */

/** Un marco vivo en este cuadro, en píxeles de la pantalla. */
export interface MarcoVivo {
  /** Cuál es: mientras se repite es la misma toma. Con dos personas en una viñeta partida, cada lado lleva la suya. */
  readonly clave: string;
  readonly quien: number;
  /** El centro, cuánto mide entero, y a qué tamaño va ahora, de 0 a 1. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly escala: number;
  readonly alfa: number;
  /** Cuánto se acercó, de 0 (de cuerpo entero) a 1 (la cara y la cosa, `ACERCA` veces más grande). */
  readonly cerca: number;
  /** Lo redondo de las puntas, en píxeles, con el marco entero. */
  readonly radio: number;
  /** Deja de renovarse: queda como en su último cuadro, para una foto. */
  readonly congelada?: boolean;
}

/** Lo que el 3D recibe de la viñeta en cada cuadro. Nunca dice quién gana. */
export interface EntradaVineta {
  readonly marcos: readonly MarcoVivo[];
  /** Un rato tranquilo antes de la primera: la placa va armando lo que hace falta, de a poco. */
  readonly preparar?: boolean;
}

/** Cuánto más grande se ve quien está adentro cuando se acerca del todo. */
export const ACERCA = 1.35;

/**
 * Desde qué nivel de calidad el marco va vivo en cada juego. Donde no, va el retrato quieto con el mismo marco. Se decide acá y en ningún otro lado:
 * apagarla en un juego es cambiar una palabra. En `minima` no va nunca.
 */
export const VIVA_DESDE: Readonly<Partial<Record<Game, Exclude<Nivel3D, "minima"> | "nunca">>> = {
  race: "baja",
  salar: "baja",
  toborochi: "baja",
};
const ORDEN: readonly Nivel3D[] = ["minima", "baja", "media", "alta"];
export function vaViva(juego: Game, nivel: Nivel3D): boolean {
  const desde = VIVA_DESDE[juego] ?? "nunca";
  return desde !== "nunca" && nivel !== "minima" && ORDEN.indexOf(nivel) >= ORDEN.indexOf(desde);
}
