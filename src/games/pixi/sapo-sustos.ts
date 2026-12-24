import type { Point, Throw } from "./sapo-plan";

/**
 * Qué ranitas se asustan y saltan a la fuente con cada argolla que pega en la madera. Hasta acá, con doce personas o menos nadie salía
 * hasta la última corona: el juego era una espera, y las once saltaban juntas al final. Ahora cada tiro a la madera saca a las de al
 * lado, y se ve quién sale, por qué y a dónde va.
 *
 * Puro, sin azar propio: sale de los tiros, que ya están sembrados. **No decide nada y no dice quién gana.** Se quedan siempre quienes
 * tienen premio, todas las cabezas por donde pasa la última argolla y las que todavía tienen un "casi" por delante. Así, mientras vuela la última
 * quedan varias que pueden quedársela, y la que tiene la argolla en el borde está sentada en su agujero cuando le toca.
 */
export interface Susto {
  /** El tiro que las asusta, por su lugar en la lista. */
  tiro: number;
  /** Los agujeros de las que saltan, de la más cercana a la más lejana. */
  saltan: number[];
}

/** Cuántas quedan sentadas como poco cuando sale la última argolla, además de las que tienen premio: con pocas personas, dos. */
export const esperan = (n: number): number => (n >= 8 ? 3 : 2);
/** Cuántas saltan con cada argolla, como mucho: las que se alcanzan a ver y a nombrar. */
export const CADA_VEZ = 3;

const lejos = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * `holes` son los agujeros, `premiadas` las de los premios, y `cabezas` las que pisa la última argolla por el camino. Un tiro que entra en la boca
 * del sapo asusta donde cae después de que la escupe, y ahí el aro en que baila sí puede ser de una que salta.
 */
export function sustosDelSapo(throws: readonly Throw[], holes: readonly Point[], premiadas: readonly number[], cabezas: readonly number[]): Susto[] {
  const fijas = new Set([...premiadas, ...cabezas]), tiros = throws.flatMap((th, i) => (th.kind === "miss" ? [i] : [])), fuera = new Set<number>();
  /** Las que tienen un "casi" desde el tiro `i` en adelante. */
  const esperanCasi = (i: number): Set<number> => new Set(throws.slice(i).flatMap((th) => (th.kind === "near" && th.rimSlot !== undefined ? [th.rimSlot] : [])));
  const sePueden = (i: number): number[] => holes.map((_, s) => s).filter((s) => !fuera.has(s) && !fijas.has(s) && !esperanCasi(i).has(s));
  const minimo = Math.max(premiadas.length + esperan(holes.length), fijas.size);
  return tiros.flatMap((i, j): Susto[] => {
    const th = throws[i] as Throw, pega = th.boca ? th.boca.spit : th.landing;
    const cupo = Math.min(sePueden(i).length, holes.length - fuera.size - minimo), cuantas = Math.min(CADA_VEZ, Math.ceil(Math.max(0, cupo) / (tiros.length - j)));
    const saltan = sePueden(i).sort((a, b) => lejos(holes[a] as Point, pega) - lejos(holes[b] as Point, pega) || a - b).slice(0, cuantas);
    saltan.forEach((s) => fuera.add(s));
    return saltan.length ? [{ tiro: i, saltan }] : [];
  });
}

/** Cuánto después del golpe salta cada una: de a una y seguidas. */
export const DE_A_UNA = 0.14;
