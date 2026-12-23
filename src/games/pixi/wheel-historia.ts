/**
 * Ruleta: la historia, hora por hora. ¿Quién prende las luces? Puro, para probarlo en Node: todo sale de la hora del juego.
 *
 * La feria se ve encendida un instante y se apaga, de los cerros a la plaza. La luz de la flecha pasa por todos y a cada uno le deja
 * prendido su foquito. Donde se queda, todo se apaga menos esa luz; la persona agarra su foquito, le da un tinkazo y la ciudad se
 * enciende en una ola, de la feria a los cerros, justo hasta el golpe. Con varios premios, cada tinkazo prende un pedazo de ciudad, del
 * último lugar al primero, que la completa.
 */
import { T_CROWN, T_LOCK } from "./wheel-beats";

const liso = (p: number): number => {
  const q = Math.max(0, Math.min(1, p));
  return q * q * (3 - 2 * q);
};

/** De cuándo a cuándo se apaga la feria al empezar. */
export const SE_APAGA = [0.3, 1.15] as const;
/** El primer tinkazo, 0,3 después de que la rueda se traba, y lo que tarda la ola en llegar a los cerros: el golpe la espera. */
export const T_TINC = T_LOCK + 0.3;
export const OLA = T_CROWN - T_TINC;

export interface HorasDelFinal {
  /** Cuándo es cada tinkazo, en la hora del show, del último lugar al primero. */
  tinkazos: readonly number[];
  /** Cuándo sale el cartel. */
  corona: number;
  /** Alguien tocó Saltar: el show pasó derecho al cartel, y la ciudad se prende con un fundido desde ahí. */
  salto?: boolean;
}

/** Las horas con un premio. */
export const FINAL_DE_UNO: HorasDelFinal = { tinkazos: [T_TINC], corona: T_CROWN };

/** Lo que tarda el fundido de quien saltó. */
const FUNDIDO = 0.35;

/** Cuánta ciudad está prendida, de 0 (a oscuras) a 1 (de la plaza a los cerros). */
export function ciudad(t: number, h: HorasDelFinal = FINAL_DE_UNO): number {
  if (t < SE_APAGA[1]) return 1 - liso((t - SE_APAGA[0]) / (SE_APAGA[1] - SE_APAGA[0]));
  if (h.salto) return liso((t - h.corona) / FUNDIDO);
  const n = Math.max(1, h.tinkazos.length);
  let prendida = 0;
  for (const k of h.tinkazos) prendida += Math.max(0, Math.min(1, (t - k) / OLA)) / n;
  return Math.min(1, prendida);
}

/** El apagón de cuando la rueda se traba, de 0 a 1: queda solo la luz de la flecha y su gajo. Se levanta con cada tinkazo. */
export function apagon(t: number, h: HorasDelFinal = FINAL_DE_UNO): number {
  if (t < T_LOCK) return 0;
  return liso((t - T_LOCK) / 0.14) * (1 - liso(ciudad(t, h) * 1.6));
}

/** Cuánto lleva prendido el foquito de quien da el tinkazo `k`, de 0 a 1. */
export const tinc = (t: number, k: number): number => liso((t - k) / 0.12);
