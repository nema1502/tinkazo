/**
 * Ruleta: el plan del giro, en un módulo puro (sin Pixi ni DOM) para probarlo en Node.
 *
 * La rueda gira una sola vez, con un premio o con varios (`ruleta-giros.ts`), y ese giro es siempre el mismo: gasta el azar del
 * estadio (`S.rng`) en el orden de siempre (`planGiro`), y la flecha de arriba para en quien gana el primer premio. Con varios, cada
 * premio de más tiene su flecha, que señala el gajo de quien lo gana cuando la rueda para (`flechasDeLosPremios`).
 *
 * Cada Siguiente premio del sorteo normal es un show aparte: su plan sale del azar de su lugar (`azarDelLugar`), y no del estadio,
 * para que no sea un calco del primero. Quien ya ganó sigue en la rueda (sacarlo cambiaría el reparto de gajos), pero la rueda nunca
 * amaga ni se traba en su gajo (`evitar` de `wheel-motion.ts`).
 */
import { writeStory, type Arc } from "../drama";
import { gajoDe, repartir } from "../wheel-layout";
import type { FinalParaElVideo } from "../para-el-video";
import { azarDe, sembrar } from "./kit/azar";
import { COMPLETO, type TiemposGiro } from "./wheel-beats";
import { planWheelMotion, type WheelMotion } from "./wheel-motion";

/** Los gajos de la rueda con más de veinticuatro personas, y lo más que se reparte entre pocas. */
export const SEGS = 24;

const mod = (a: number, m: number): number => ((a % m) + m) % m;

/** Cómo se reparte la lista en la rueda: cuántos gajos, cuántos por persona y, con más de veinticuatro, los grupos. */
export interface Rueda {
  n: number;
  segs: number;
  /** Cuántos gajos lleva cada persona, intercalados (con doce o menos). */
  rep: number;
  /** Con más de veinticuatro, cada gajo reúne a un grupo seguido de la lista. */
  grupos: number[][] | null;
}

/** La rueda de `n` personas, la misma de `wheel.ts`. */
export function ruedaDe(n: number): Rueda {
  const grupos = n > SEGS ? repartir(n) : null;
  const rep = n <= 12 ? Math.max(1, Math.round(SEGS / n)) : 1;
  return { n, segs: grupos ? SEGS : n * rep, rep, grupos };
}

/** Lo que cae bajo la flecha en el gajo `k`: una persona, o el grupo de su gajo con más de veinticuatro. */
export function unidadDe(r: Rueda, k: number): number {
  return r.grupos ? mod(k, r.segs) : mod(k, r.n);
}

/** Las personas de una unidad (`unidadDe`). */
export function personasDe(r: Rueda, unidad: number): readonly number[] {
  return r.grupos ? (r.grupos[unidad] ?? []) : [unidad];
}

/**
 * Si el gajo `k` está tomado: sin grupos, si es de una persona que ya ganó; con grupos, si ya ganaron todos los de su
 * gajo (el que tiene a alguien sin premio sigue en juego).
 */
export function gajoTomado(r: Rueda, k: number, tomados: ReadonlySet<number>): boolean {
  if (!tomados.size) return false;
  const p = personasDe(r, unidadDe(r, k));
  return p.length > 0 && p.every((i) => tomados.has(i));
}

/** El azar propio del premio `k` de una ronda: sale del número del sorteo y de `k`, sin gastar el del estadio. */
export function azarDelLugar(ronda: string, k: number): () => number {
  return sembrar(Math.floor(azarDe(ronda, "ruleta:lugar:" + k) * 4294967296));
}

/** El plan de un giro: lo que el juego necesita para contarlo. */
export interface PlanDeGiro {
  arco: Arc;
  /**
   * Si amaga (la parada falsa): con el arco susto y dos o más que todavía pueden ganar, salvo que con quien ya ganó, desde
   * algún gajo encendido, el avance después del amague pudiera correr tanto que no entra en el frenado de un giro normal
   * (`sinAmague` en `wheel-motion.ts`). Lo decide lo que ve la sala: es lo mismo para todos los ganadores posibles.
   */
  falsa: boolean;
  /** El puesto de la lista que gana este giro. */
  ganador: number;
  /** Lo que gana bajo la flecha: la persona, o su grupo. */
  unidad: number;
  /** Dónde está la flecha al arrancar, en gajos. */
  startSeg: number;
  /** El gajo donde para. */
  winSeg: number;
  /** Dónde para la flecha, en gajos: dentro del gajo que gana. */
  landing: number;
  mov: WheelMotion;
  tiempos: Readonly<TiemposGiro>;
  /** Quienes ya ganaron antes de este giro: no se nombran, y la rueda no amaga ni se traba en su gajo. */
  tomados: ReadonlySet<number>;
}

export interface EntradaDeGiro {
  rng: () => number;
  rueda: Rueda;
  ganador: number;
  /** Dónde arranca, si viene de un giro anterior. Sin esto, sale del azar, como siempre. */
  startSeg?: number;
  tiempos?: Readonly<TiemposGiro>;
  tomados?: ReadonlySet<number>;
  /** Si puede amagar. Con varios premios y alguien que ya ganó, no: el amague es de una sola flecha. */
  amaga?: boolean;
}

/**
 * Un giro, con el azar gastado en el orden de siempre de `wheel.ts`: la historia (`writeStory`), dónde arranca (solo si
 * no viene dado), en cuál de los gajos de quien gana para, dónde cae dentro de ese gajo y cómo gira hasta ahí. El primer
 * giro de un show gasta el `S.rng` exactamente como siempre.
 *
 * Amaga (la parada falsa) si el arco es susto y quedan dos o más que todavía pueden ganar, salvo que con quien ya ganó,
 * desde algún gajo encendido, el avance después del amague pudiera correr tanto que no entra en el frenado de un giro
 * normal: ese giro termina con la traba de siempre, gane quien gane.
 */
export function planGiro(o: EntradaDeGiro): PlanDeGiro {
  const { rng, rueda: r, ganador } = o;
  const { n, segs, rep, grupos } = r;
  const tomados = o.tomados ?? new Set<number>();
  const story = writeStory(rng, Math.max(2, n), ganador % Math.max(2, n));
  const susto = story.arc === "susto" && n - tomados.size >= 2 && o.amaga !== false;
  const unidad = grupos ? gajoDe(grupos, ganador) : ganador;
  const startSeg = o.startSeg ?? rng() * segs;
  const winSeg = grupos ? unidad : ganador + n * Math.floor(rng() * rep);
  // La flecha para dentro del gajo ganador, nunca en su borde, y no siempre en el medio.
  const landing = winSeg + 0.5 + (rng() - 0.5) * 0.6;
  const tiempos = o.tiempos ?? COMPLETO;
  const evitar = tomados.size ? (k: number): boolean => gajoTomado(r, Math.floor(landing) - k, tomados) : undefined;
  // Lo que avanza después de trabarse se cuenta en gajos libres de otros: ni tomados ni de quien gana (`wheel-motion.ts`).
  const propio = (k: number): boolean => unidadDe(r, Math.floor(landing) - k) === unidad;
  const giro = (falsa: boolean): WheelMotion =>
    planWheelMotion({ segs, ciclo: grupos ? segs : n, startSeg, landing, falsa, rng, tiempos, ...(evitar ? { evitar, propio } : {}) });
  let mov = giro(susto);
  // Con quien ya ganó, si desde algún gajo encendido el avance después del amague podría correr tanto que no entra en el
  // frenado de un giro normal, ese giro no amaga, gane quien gane: se arma otra vez, con el mismo azar que sigue, y termina
  // con la traba de siempre (`sinAmague` en `wheel-motion.ts`). Sin nadie tomado no pasa nunca, y el giro es el de siempre.
  const falsa = susto && !mov.sinAmague;
  if (susto && !falsa) mov = giro(false);
  return { arco: story.arc, falsa, ganador, unidad, startSeg, winSeg, landing, mov, tiempos, tomados };
}

/** Las flechas de un show con varios premios: a cuántos gajos de la de arriba está cada una, y cuál señala cada premio. */
export interface FlechasDelShow {
  corren: number[];
  /** El premio `k` (desde cero) es de la flecha `de[k]`. Dos premios en el mismo gajo son de una sola. */
  de: number[];
}

/**
 * Dónde va a parar la flecha de cada premio: a tantos gajos enteros de la de arriba como los que separan a quien lo gana, así todas
 * pasan los pernos a la vez. Quien tiene varios gajos recibe la suya en el que queda más lejos de las otras flechas. El empate se
 * rompe por la distancia a la de arriba y después por el lado, nunca por el número del gajo: con eso, la separación entre dos flechas
 * decía quién era cada una.
 */
export function flechasDeLosPremios(o: { rueda: Rueda; winners: readonly number[]; landing: number; flechas: number }): FlechasDelShow {
  const { rueda: r } = o, arriba = Math.floor(o.landing), corren = [0], de = [0];
  const lejos = (a: number, b: number): number => Math.min(mod(a - b, r.segs), mod(b - a, r.segs));
  for (const persona of o.winners.slice(1, o.flechas)) {
    const u = r.grupos ? gajoDe(r.grupos, persona) : persona;
    const posibles = Array.from({ length: r.grupos ? 1 : r.rep }, (_, k) => mod(u + k * r.n - arriba, r.segs)).sort((a, b) => a - b);
    let mejor = posibles[0] as number, vale = [-1, -1];
    for (const x of posibles) {
      const v = [Math.min(...corren.map((y) => lejos(x, y))), lejos(x, 0)];
      if ((v[0] as number) > (vale[0] as number) || (v[0] === vale[0] && (v[1] as number) > (vale[1] as number))) [mejor, vale] = [x, v];
    }
    const ya = corren.indexOf(mejor);
    de.push(ya >= 0 ? ya : corren.push(mejor) - 1);
  }
  return { corren, de };
}

/** Desde cuándo corren por el borde las flechas de más, y cuánto tardan: antes, lo que las separa diría algo. En segundos de juego. */
export const CORRE_LA_FLECHA = 1.4;
/** Dónde está cada flecha a la hora `t`, en gajos desde la de arriba: van por el lado más corto. */
export function flechasA(f: FlechasDelShow, segs: number, t: number, desde: number): number[] {
  const q = Math.max(0, Math.min(1, (t - desde) / CORRE_LA_FLECHA)), k = q * q * (3 - 2 * q);
  return f.corren.map((c) => (k >= 1 ? c : (c > segs / 2 ? c - segs : c) * k));
}

/** Las flechas que ya quedaron enteras sobre su gajo: mientras se están acomodando no señalan a nadie. */
export const flechasEnteras = (flechas: readonly number[]): number[] => flechas.filter(Number.isInteger);

/** Por dónde del último tramo se toma la foto del video, de 0 a 1: la rueda se arrastra y todavía le falta. */
const FOTO_EN = 0.4;

/**
 * Cómo termina un giro, para el video del sorteo: la rueda se arrastra y la flecha queda justo sobre una clavija, con la lengüeta
 * doblada, entre dos gajos. Manda el ángulo y no un segundo fijo: congelada sobre un nombre, la foto diría que salió esa persona.
 */
export function finalDeLaRuleta({ startSeg, mov, tiempos }: Pick<PlanDeGiro, "startSeg" | "mov" | "tiempos">): FinalParaElVideo {
  const { creep, hold } = tiempos, en = (t: number): number => startSeg + mov.pos(t);
  const clavija = Math.max(Math.ceil(en(creep)), Math.min(Math.floor(en(hold)), Math.round(en(creep + FOTO_EN * (hold - creep)))));
  let a = creep, b = hold;
  for (let i = 0; i < 40; i++) {
    const medio = (a + b) / 2;
    if (en(medio) < clavija) a = medio;
    else b = medio;
  }
  return { foto: b };
}
