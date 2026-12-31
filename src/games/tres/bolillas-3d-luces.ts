import type { Vector3 } from "three";

/** Lo que comparten el lugar y las bolillas de vidrio de Bolillas: el sol, los colores del cielo que se reflejan, y el ruido con que se hace la tierra. */
export interface Luces {
  /** Hacia dónde está el sol, en el mundo. */
  readonly haciaElSol: Vector3;
  /** Los números que cambian en cada cuadro: `uBajo` y `uAlto` (el cielo), `uSol`, `uSombra`, `uGolpe` y `uHora`. */
  readonly comunes: Record<string, { value: unknown }>;
}
/** Cuántas unidades del 3D mide una del juego. */
export const K = 10;
/** Si a este nivel le alcanza para lo fino: el grano de la tierra, las nubes con relieve y las bolillas bien redondas. */
export const esFina = (nivel: string): boolean => nivel === "alta" || nivel === "media";

export const RUIDO_GLSL = /* glsl */ `
float azar( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float ruido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3. - 2. * f );
  return mix( mix( azar( i ), azar( i + vec2( 1., 0. ) ), f.x ), mix( azar( i + vec2( 0., 1. ) ), azar( i + vec2( 1., 1. ) ), f.x ), f.y );
}`;
