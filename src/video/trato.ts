/** Lo que la página y el cuarto del juego se dicen (`juego.ts` y `cuarto.ts`). Va aparte porque lo leen las dos y no pesa nada. */

import type { JuegoEnVideo } from "../games/para-el-video";
import type { Lang } from "../idioma";
import type { Beacon, Game } from "../state";

/** Lo que la página le deja al cuarto. */
export interface PedidoAlCuarto {
  readonly juego: Game;
  readonly participantes: readonly string[];
  readonly ganadores: readonly number[];
  readonly ronda: Beacon;
  readonly idioma: Lang;
  /** El juego ya armó su escena y espera su primer cuadro. */
  listo(sala: SalaDelJuego): void;
  fallo(motivo: unknown): void;
}

export interface SalaDelJuego {
  readonly juego: JuegoEnVideo;
  /** Cuántos milisegundos de reloj dura un segundo del juego. */
  readonly segundo: number;
  /** Cuánto le falta al juego para ponerse en hora, en segundos. */
  atraso(): number;
  /** Cierra el juego y suelta la placa de video. */
  cerrar(): void;
}

/** Con qué nombre queda el pedido en la ventana del cuarto. */
export const PEDIDO = "tinkazoCuarto";

/** Los juegos que ya saben salir en el video. Los demás llegan en micro. */
export const SALEN_EN_EL_VIDEO = ["race"] as const satisfies readonly Game[];
export type SaleEnElVideo = (typeof SALEN_EN_EL_VIDEO)[number];
export const saleEnElVideo = (juego: Game): juego is SaleEnElVideo => (SALEN_EN_EL_VIDEO as readonly Game[]).includes(juego);
