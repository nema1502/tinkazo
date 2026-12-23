/**
 * Cuántas flechas lleva la ruleta en un show, a qué hora es el tinkazo de cada premio y cuánto dura eso de más. Puro (sin Pixi ni DOM)
 * y sin más dependencia que las horas del final: lo carga la portada por `duraciones.ts`, para que el selector prometa lo que dura.
 *
 * Cuando todos los premios van en un solo show, la rueda gira una sola vez, igual que con un premio, con una flecha y su luz por cada
 * uno. Al trabarse, los tinkazos van del último lugar al primero, muy seguidos, y cada uno prende un pedazo de ciudad. El golpe va medio
 * segundo después del último, como con uno.
 *
 * Una sola flecha con un premio, en el stand (rondas rápidas que arrancan solas) y cuando ganan todos (`premios >= personas`, que
 * incluye todo orden de turnos).
 */
import { FINAL_DE_UNO, OLA, T_TINC, type HorasDelFinal } from "./wheel-historia";

/** Hasta cuántos premios tienen su propia flecha. Con más, o si gana más de la mitad de la gente, la tienen los tres primeros. */
export const FLECHAS_MAX = 10;
export const FLECHAS_DEL_PODIO = 3;
/** Lo que separa dos tinkazos con dos o tres premios, y lo que duran todos juntos con más, en segundos reales. */
export const ENTRE_TINKAZOS = 0.8;
export const TODOS_LOS_TINKAZOS = 1.6;

/** Cuántas flechas lleva la ruleta en un show con `premios` premios entre `personas` personas. */
export function flechasDeLaRuleta(premios: number, personas: number, stand: boolean): number {
  if (stand || !(premios >= 2) || premios >= personas) return 1;
  const k = Math.floor(premios);
  return k > 3 && (k > FLECHAS_MAX || k > personas / 2) ? FLECHAS_DEL_PODIO : k;
}

/** Los segundos reales que los premios de más le suman al show de uno solo. */
export function extraRuleta(flechas: number): number {
  return flechas <= 1 ? 0 : Math.min(TODOS_LOS_TINKAZOS, ENTRE_TINKAZOS * (flechas - 1));
}

/** Lo que promete el selector para la ruleta: lo de todos los juegos (`meta`) más lo que suman los premios, en segundos enteros. */
export function segundosRuleta(meta: number, flechas: number): number {
  return Math.round(meta + extraRuleta(flechas));
}

/**
 * Cuándo es el tinkazo de cada premio, en la hora del juego, y cuándo sale el cartel. `ritmo`: los segundos reales por segundo de juego.
 * `de(k)` da el del premio `k`, desde cero: los que no tienen flecha dan el suyo todos juntos, antes que los tres primeros.
 */
export function horasDeLaRuleta(premios: number, flechas: number, ritmo: number): HorasDelFinal & { de(k: number): number } {
  if (flechas <= 1) return { ...FINAL_DE_UNO, de: () => T_TINC };
  const f = ritmo > 0 ? ritmo : 1, sueltos = premios > flechas ? 1 : 0, golpes = flechas + sueltos, dura = extraRuleta(flechas) / f;
  const tinkazos = Array.from({ length: golpes }, (_, i) => T_TINC + (dura * i) / (golpes - 1));
  const de = (k: number): number => (k < flechas ? (tinkazos[golpes - 1 - k] as number) : T_TINC);
  return { tinkazos, corona: T_TINC + dura + OLA, de };
}
