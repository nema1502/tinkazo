/**
 * Ruleta: el plan de cada giro, en un módulo puro (sin Pixi ni DOM) para probarlo en Node.
 *
 * Con varios premios en un solo show (`ruleta-giros.ts`), la ruleta gira una vez por premio en la misma rueda. El
 * primer giro es el de un premio, cuadro por cuadro: gasta el azar del estadio (`S.rng`) en el mismo orden que siempre
 * (`planGiro`). Los giros que siguen (`planDeLaCadena`) se calculan al montar, cada uno con su propio azar, que sale de
 * la ronda y del número del premio (`azarDelLugar`) y no toca el del estadio: así el primer giro es el mismo con uno o
 * con cinco premios, y el celular que mira va a la par de la sala hasta la marca del primero.
 *
 * Cada giro arranca donde paró el anterior, con su arco, cuánto le falta al empezar el último tramo y cuánto avanza
 * después de trabarse propios. Quien ya ganó sigue en la rueda (sacarlo cambiaría el reparto de gajos), pero la rueda
 * nunca amaga ni se traba en su gajo (`evitar` de `wheel-motion.ts`).
 *
 * También lo usa cada Siguiente premio del sorteo normal, que es un show de un premio: su plan sale del azar de su
 * lugar, y no del estadio, para que no sea un calco del primero.
 */
import { writeStory, type Arc } from "../drama";
import { gajoDe, repartir } from "../wheel-layout";
import { azarDe, sembrar } from "./kit/azar";
import { COMPLETO, TIEMPOS_LUGAR, TIEMPOS_ULTIMO, type TiemposGiro } from "./wheel-beats";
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
}

/**
 * Un giro, con el azar gastado en el orden de siempre de `wheel.ts`: la historia (`writeStory`), dónde arranca (solo si
 * no viene dado), en cuál de los gajos de quien gana para, dónde cae dentro de ese gajo y cómo gira hasta ahí. El primer
 * giro de un show gasta el `S.rng` exactamente como antes de la cadena.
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
  const susto = story.arc === "susto" && n - tomados.size >= 2;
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

/**
 * Los giros 2 a `giros` de un show con varios premios, después del primero (`primero`, el de `S.rng`). Cada uno con el
 * azar de su premio, arrancando donde paró el anterior, con los ganadores anteriores tomados y los tramos de un giro de
 * lugar, o los del último en el último.
 */
export function planDeLaCadena(o: { ronda: string; rueda: Rueda; winners: readonly number[]; primero: PlanDeGiro; giros: number }): PlanDeGiro[] {
  const out: PlanDeGiro[] = [];
  let antes = o.primero;
  for (let k = 2; k <= o.giros; k++) {
    const ganador = o.winners[k - 1];
    if (ganador === undefined) break;
    const g = planGiro({
      rng: azarDelLugar(o.ronda, k),
      rueda: o.rueda,
      ganador,
      startSeg: mod(antes.startSeg + antes.mov.total, o.rueda.segs),
      tiempos: k === o.giros ? TIEMPOS_ULTIMO : TIEMPOS_LUGAR,
      tomados: new Set(o.winners.slice(0, k - 1)),
    });
    out.push(g);
    antes = g;
  }
  return out;
}
