/**
 * Varios ganadores en un solo juego: a qué hora es el golpe de cada uno. La misma regla en todos los juegos.
 *
 * - Con uno, nada cambia.
 * - Dos o tres, del último lugar al primero, a menos de un segundo uno de otro.
 * - De cuatro a diez, una ola, y el primero al final.
 * - Más de diez, o más de la mitad de la gente: los demás juntos, y después tercero, segundo y primero.
 *
 * El golpe del primero es siempre el último y el más grande, y todo junto suma dos segundos como mucho. Son segundos de verdad:
 * la duración que se elige no los estira. Puro, y no mira quién ganó, solo cuántos.
 */

/** Lo más que suman todos los golpes a un juego, en segundos de verdad. */
export const SUMA_MAX = 2;

/** Cómo sale alguien: solo, con su propio golpe, uno más de la ola, o con los demás a la vez. */
export type ModoDeGolpe = "solo" | "ola" | "juntos";

export interface GolpeDePremio {
  /** Qué lugar es, contando desde cero: el índice en `ganadores`. El cero es el primero. */
  readonly lugar: number;
  readonly modo: ModoDeGolpe;
  /** A cuántos segundos de verdad del primer golpe. */
  readonly en: number;
}

export interface GolpesDePremios {
  /** En el orden en que pasan: el primer lugar es siempre el último de la lista. */
  readonly orden: readonly GolpeDePremio[];
  /** La hora de cada lugar: `en[k]` es la de `ganadores[k]`. */
  readonly en: readonly number[];
  /** La hora del golpe del primero, para `alCoronar.golpeEn`. Con un solo premio no se dice: el golpe es el de siempre. */
  readonly golpeEn?: number;
}

/** Con tercero, segundo y primero de a uno: sus horas, del primero al tercero. */
const PODIO_SOLO = [1.7, 0.8, 0] as const;
const PODIO_TRAS_LOS_DEMAS = [1.7, 1, 0.5] as const;
/** Lo que dura la ola, y la hora del primero, que la espera. */
const OLA = 1.1;

export function golpesDePremios(premios: number, personas: number): GolpesDePremios {
  const n = Math.max(1, Math.floor(premios) || 1);
  const golpe = (lugar: number): GolpeDePremio => {
    if (n === 1) return { lugar, modo: "solo", en: 0 };
    if (n === 2) return { lugar, modo: "solo", en: lugar === 0 ? 0.9 : 0 };
    if (n === 3) return { lugar, modo: "solo", en: PODIO_SOLO[lugar as 0 | 1 | 2] };
    if (n > 10 || n * 2 > personas) return lugar < 3 ? { lugar, modo: "solo", en: PODIO_TRAS_LOS_DEMAS[lugar as 0 | 1 | 2] } : { lugar, modo: "juntos", en: 0 };
    return lugar === 0 ? { lugar, modo: "solo", en: PODIO_SOLO[0] } : { lugar, modo: "ola", en: (OLA * (n - 1 - lugar)) / (n - 2) };
  };
  const porLugar = Array.from({ length: n }, (_, k) => golpe(k));
  return { orden: [...porLugar].reverse(), en: porLugar.map((g) => g.en), ...(n > 1 ? { golpeEn: (porLugar[0] as GolpeDePremio).en } : {}) };
}
