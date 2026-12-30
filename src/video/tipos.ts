/** Lo que el video del sorteo necesita saber. Nada de esto sale del aparato. */

import type { Lang } from "../idioma";
import type { Logo } from "../logo";
import type { Dibujo } from "../premios-vivos/dibujos";
import type { Beacon, Game } from "../state";

export interface GanoEnElVideo {
  /** Su lugar en `participantes`. */
  readonly persona: number;
  /** El nombre del premio, tal como lo escribió quien organiza. Vacío si el sorteo no lo dijo. */
  readonly premio: string;
  /** Su dibujo. Sin decirlo, sale del nombre. */
  readonly dibujo?: Dibujo;
}

/** El sorteo que ya pasó, con su resultado. */
export interface SorteoDelVideo {
  /** El nombre del evento. Vacío si no tiene. */
  readonly evento: string;
  /** Los nombres para mostrar, en el orden de la lista sellada. */
  readonly participantes: readonly string[];
  /** Cuántas personas son, si alguna está más de una vez en la lista. */
  readonly personas?: number;
  /** Quienes ganaron, en el orden en que salieron. */
  readonly ganaron: readonly GanoEnElVideo[];
  /**
   * Lo que se jugó, si no es lo mismo que se cuenta al final (`se-jugo.ts`): quiénes ganaron ese juego y quiénes ya no estaban en él,
   * por su lugar en `participantes`. Sin decirlo, juegan todos y ganan los de `ganaron`.
   */
  readonly seJugo?: { readonly ganan: readonly number[]; readonly afuera?: readonly number[] };
  /** El juego que se vio. */
  readonly juego: Game;
  /** La ronda pública: con ella el show sale igual. */
  readonly ronda: Beacon;
  /** El enlace para comprobarlo. Va en el QR del final. */
  readonly enlace: string;
  readonly idioma: Lang;
  /** Un sorteo de Prueba lo dice. */
  readonly oficial: boolean;
  /** El logo de quien pone los premios: va en una pancarta atrás de quien ganó. */
  readonly logo?: Logo;
}

export { CUADROS_POR_SEGUNDO, MEDIDAS_DEL_VIDEO, type Forma, type Medida } from "../video-camino";

/** Un lienzo donde se dibuja. */
export type Pincel = CanvasRenderingContext2D;

/** Una escena: dibuja su cuadro en la hora `t`, en segundos desde que empieza. */
export interface Escena {
  readonly segundos: number;
  dibujar(c: Pincel, t: number): void | Promise<void>;
  /** Arma de una vez lo que si no se arma mientras corre. Solo hace falta al grabar en vivo. */
  armar?(): void;
  soltar?(): void;
}
