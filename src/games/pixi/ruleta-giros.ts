/**
 * Cuántas veces gira la ruleta en un show y cuánto dura eso de más. Puro (sin Pixi ni DOM) y sin más dependencia que
 * los tramos del giro (`wheel-beats.ts`): lo carga la portada por `duraciones.ts`, para que el selector prometa lo que
 * dura la ruleta con varios premios.
 *
 * Cuando todos los premios van en un solo show (la campaña, con el celular de quien mira de su QR, el ensayo, Ver de nuevo y la
 * escena fija con `?nw=`), la ruleta gira una vez por premio, del 1.º al 3.º, en la misma rueda. El primer giro es el de
 * un premio, cuadro por cuadro; cada premio cierra con su marca, y la corona sale una sola vez, al final, con todos.
 * Del 4.º en adelante, como con un premio: salen en el cartel y en el resultado. En el sorteo normal (de a un premio por
 * show) no hay cadena, tampoco en el celular que lo mira: gira una vez, como la sala.
 *
 * No encadena con un premio, en el stand (rondas rápidas que arrancan solas) ni cuando ganan todos (`premios >=
 * personas`, que incluye todo orden de turnos).
 */
import { TIEMPOS_LUGAR, TIEMPOS_ULTIMO } from "./wheel-beats";

/** Los premios que giran: el tope del cartel y del relator, que nombran a tres y dicen "y N más". */
export const GIROS_MAX = 3;

/** Lo que dura la marca del 1.º, en segundos reales, antes de que arranque el giro del 2.º. */
export const MARCA_PRIMERO = 1.8;

/** Cuántas veces gira la ruleta en un show con `premios` premios entre `personas` personas. */
export function girosDeLaRuleta(premios: number, personas: number, stand: boolean): number {
  if (stand || !(premios >= 2) || premios >= personas) return 1;
  return Math.min(Math.floor(premios), GIROS_MAX);
}

/**
 * Los segundos reales que la cadena suma al show de un premio: la marca del 1.º, un giro de lugar por cada premio del
 * medio y el último giro, que termina en la corona. Cero con un giro.
 */
export function extraRuleta(giros: number): number {
  if (giros <= 1) return 0;
  return MARCA_PRIMERO + TIEMPOS_LUGAR.fin * (giros - 2) + TIEMPOS_ULTIMO.fin;
}

/** Lo que promete el selector para la ruleta: lo de todos los juegos (`meta`) más lo que suma la cadena, en segundos enteros. */
export function segundosRuleta(meta: number, giros: number): number {
  return Math.round(meta + extraRuleta(giros));
}
