/** Lo que la página y el cuarto del juego se dicen (`juego.ts` y `cuarto.ts`). Va aparte porque lo leen las dos y no pesa nada. */

import type { FiguraDelJuego, JuegoEnVideo } from "../games/para-el-video";
import type { Lang } from "../idioma";
import type { VESTIDOR } from "../personajes/clave";
import type { Beacon, Game } from "../state";

/** Lo que la página le deja al cuarto. */
export interface PedidoAlCuarto {
  readonly juego: Game;
  readonly participantes: readonly string[];
  /** La lista entera del sorteo: de ella sale la cara de cada persona, aunque en este juego ya no estén todas. */
  readonly lista: readonly string[];
  /** Lo que eligió quien está adentro (`src/vestidor/`). El cuarto tiene sus propias piezas, y sin esto saldría con el personaje de su nombre. */
  readonly personajes?: typeof VESTIDOR;
  /** Las caras de la página: la de un gesto con unos lentes elegidos se arma allá recién al vestir a alguien (`src/vestidor/codigo.ts`). */
  readonly caras?: Readonly<Record<string, string>>;
  readonly ganadores: readonly number[];
  readonly ronda: Beacon;
  readonly idioma: Lang;
  /** El juego ya armó su escena y espera su primer cuadro. */
  listo(sala: SalaDelJuego): void;
  fallo(motivo: unknown): void;
}

/**
 * Desde dónde mira la cámara del video. No sabe de personas: mira lo mismo que la del show, o al medio de todo el grupo. Así ninguna
 * toma puede elegir a alguien.
 */
export interface Toma {
  /**
   * Con esto mira al medio del grupo, y no a lo que mira el show, que cerca del final sigue a quien gana. `piso`: las figuras están
   * paradas en el suelo. `aire`: están a cualquier altura.
   */
  readonly grupo?: "piso" | "aire";
  /**
   * Con esto mira a la rueda o a la piñata, esté donde esté, y `cuadro` son cuántas veces su alto se ve (el de la olla, sin los picos).
   * Parado entra poco de ancho: desde lo que mira el show, quedaban cortadas o afuera.
   */
  readonly cosa?: "rueda" | "pinata";
  /** Con el grupo: la cámara se aleja hasta que entran todos, y lo más que se ve de alto son tantas figuras: si alguien quedó tan lejos que ni así entra, no se lo mira. Sin nada, no se aleja. */
  readonly entran?: number;
  /** Desde qué costado, en grados. Alrededor de donde mira el show o, con el grupo, desde el frente del escenario. */
  readonly gira: number;
  /** A cuántos grados del piso está. */
  readonly sube: number;
  /** Cuánto se ve de alto, contra lo que se ve en el show: 0,5 es el doble de cerca. Con el grupo, en figuras una arriba de otra. Con `cosa`, en altos de ella. */
  readonly cuadro: number;
  /** El ángulo del lente, en grados. Uno chico junta a los que vienen atrás. */
  readonly lente: number;
  /** Cuánto se inclina el horizonte, en grados. */
  readonly cae?: number;
  /** Cuánto se corre lo que se mira, en alturas de lo que se ve: al costado y para arriba. */
  readonly corre?: readonly [costado: number, arriba: number];
}

export interface SalaDelJuego {
  readonly juego: JuegoEnVideo;
  /** Cuántos milisegundos de reloj dura un segundo del juego. */
  readonly segundo: number;
  /** Quienes se ven en el último cuadro, con la cámara con que se dibujó. */
  figuras(): readonly FiguraDelJuego[];
  /** Desde dónde se dibujan los cuadros que siguen. Sin nada, desde donde mira el show. `corte`: empieza otro plano. */
  mirar(toma: Toma | null, corte: boolean): void;
  /** Mientras el juego se adelanta no hace falta dibujarlo. */
  apagar(si: boolean): void;
  /** Cierra el juego y suelta la placa de video. */
  cerrar(): void;
}

/** Con qué nombre queda el pedido en la ventana del cuarto. */
export const PEDIDO = "tinkazoCuarto";

/** Los juegos que ya saben salir en el video. Los demás llegan en micro. */
export const SALEN_EN_EL_VIDEO = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas", "salar"] as const satisfies readonly Game[];
export type SaleEnElVideo = (typeof SALEN_EN_EL_VIDEO)[number];
export const saleEnElVideo = (juego: Game): juego is SaleEnElVideo => (SALEN_EN_EL_VIDEO as readonly Game[]).includes(juego);
