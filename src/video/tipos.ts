/** Lo que el video del sorteo necesita saber. Nada de esto sale del aparato. */

import type { Lang } from "../idioma";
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
}

export type Forma = "vertical" | "horizontal";

export interface Medida {
  readonly ancho: number;
  readonly alto: number;
  /**
   * Lo que tapan los botones de un estado, en píxeles: arriba, la barra y el nombre de quien lo subió. Abajo, la respuesta. Ni un
   * texto ni el QR van ahí.
   */
  readonly arriba: number;
  readonly abajo: number;
}

export const MEDIDAS_DEL_VIDEO: Readonly<Record<Forma, Medida>> = {
  vertical: { ancho: 720, alto: 1280, arriba: 180, abajo: 220 },
  horizontal: { ancho: 1280, alto: 720, arriba: 40, abajo: 40 },
};

export const CUADROS_POR_SEGUNDO = 30;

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
