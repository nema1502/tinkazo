import type { Respuestas } from "./kit/respuestas";
import { T_CROWN, T_HOLD, T_LOCK, T_WIND, type TiemposGiro } from "./wheel-beats";

/**
 * Las respuestas de la prueba del niño para la ruleta (`kit/respuestas.ts`).
 * Puro, sin Pixi ni DOM: sale del plan de la rueda (`wheel-motion.ts`), no de lo
 * que se ve.
 *
 * - **adelante**: el gajo que está bajo la flecha, y su vecino si la flecha está
 *   cerca del borde. Con el cartel, quien gana. (En la ruleta, adelante no es
 *   ganar: pasan por la flecha todos.)
 * - **hacia**: «alrededor»: la rueda gira. Adónde mirar para saber quién gana, la
 *   flecha, lo dice `adelante.lugar`: el juego (`wheel.ts`) mide en qué parte de la
 *   pantalla cae el gajo de la flecha, que depende de la cámara y el plan no la conoce.
 * - **progreso**: la hora sobre la hora del cartel, como De pie.
 * - **progresoVisible**: solo desde `T_HOLD`, cuando la rueda ya casi se frena para
 *   trabarse. Antes gira, a fondo o arrastrándose, y el tiempo no se ve en algo que
 *   gira: la primera medición dijo «mucho» con el progreso en 0,60, y la segunda, con
 *   la rueda ya arrastrándose desde `T_CREEP` (al 57 %), dijo «mucho» o «empieza» en 16
 *   de 16. Con el cartel, también.
 * - **paso**: que la rueda empezó a girar (`empezo`, y pasada la ventana `nada`),
 *   el amague de la parada falsa (`casi`), la traba (`freno`) y el cartel (`gano`).
 *   Que la flecha pase de un gajo a otro no cuenta: es la rueda girando.
 */
export interface PlanDeLaRuleta {
  /** Cuántas personas hay. */
  n: number;
  /** Cuántos gajos tiene la rueda. */
  segs: number;
  /** Con más de veinticuatro, cada gajo reúne a un grupo seguido de la lista. */
  grupos: readonly (readonly number[])[] | null;
  /** Dónde está la flecha al arrancar, en gajos. */
  startSeg: number;
  mov: { pos(t: number): number };
  /** El puesto de la lista que gana. */
  ganador: number;
  /** El arco «susto»: la parada falsa. */
  falsa: boolean;
}

/** La rueda gira: «alrededor». La flecha, arriba de la rueda, es dónde se ve quién va adelante. */
export const SENTIDO_RULETA = "alrededor" as const;
/** Cuánto de un gajo, pegado al borde, cuenta como «cerca» del vecino: la punta de la flecha es ancha y a 390 px de ancho señala a los dos (era 0,12). */
export const CERCA_DEL_BORDE = 0.2;
/** «Qué acaba de pasar» es lo de hace tres segundos o menos; pasado eso, «nada nuevo». */
export const VENTANA = 3;

const mod = (a: number, m: number): number => ((a % m) + m) % m;

export function respuestasRuleta(p: PlanDeLaRuleta, t: number): Respuestas {
  const tt = Math.max(0, t);
  /** Las personas de un gajo: una, o el grupo entero si son más de veinticuatro. */
  const unidad = (k: number): number[] => {
    const s = mod(k, p.segs);
    return p.grupos ? [...(p.grupos[s] ?? [])] : [mod(s, p.n)];
  };
  const bajoLaFlecha = (hora: number): { seg: number; f: number } => {
    const s = mod(p.startSeg + p.mov.pos(hora), p.segs);
    const seg = Math.floor(s);
    return { seg, f: s - seg };
  };
  const ahora = bajoLaFlecha(tt);

  let quienes: number[];
  if (tt >= T_CROWN) quienes = [p.ganador];
  else {
    quienes = unidad(ahora.seg);
    if (ahora.f < CERCA_DEL_BORDE) quienes = quienes.concat(unidad(ahora.seg - 1));
    else if (ahora.f > 1 - CERCA_DEL_BORDE) quienes = quienes.concat(unidad(ahora.seg + 1));
    quienes = quienes.filter((x, i, a) => a.indexOf(x) === i);
  }

  let paso: Respuestas["paso"];
  if (tt >= T_CROWN) paso = { tipo: "gano", quien: p.ganador, desde: T_CROWN };
  else if (tt >= T_LOCK) paso = { tipo: "freno", quien: p.ganador, desde: T_LOCK };
  else if (p.falsa && tt >= T_HOLD) paso = { tipo: "casi", quien: unidad(bajoLaFlecha(T_HOLD).seg)[0] ?? 0, desde: T_HOLD };
  else if (tt < T_WIND) paso = { tipo: "empezo", desde: 0 };
  // Girando, que la flecha pase de un gajo al siguiente no es un hecho: es la rueda. Lo último que pasó es que empezó a girar y, pasada la ventana, nada nuevo.
  else paso = tt - T_WIND > VENTANA ? { tipo: "nada", desde: T_WIND } : { tipo: "empezo", desde: T_WIND };

  return {
    adelante: { quienes, lugar: "arriba" },
    hacia: SENTIDO_RULETA,
    progreso: Math.min(1, tt / T_CROWN),
    progresoVisible: tt >= T_HOLD,
    paso,
  };
}

/** Un giro de la cadena, con sus tramos y cuándo arranca en la hora del show. */
export interface GiroEnCadena extends PlanDeLaRuleta {
  tiempos: Readonly<TiemposGiro>;
  /** Cuándo arranca, en la hora del show (segundos de juego). */
  desde: number;
  /** Segundos del reloj del giro por segundo de juego: 1 en el primero, el factor del ritmo en los que siguen. */
  escala: number;
}

/**
 * Las respuestas de la ruleta cuando gira una vez por premio (issue 424), en la hora del show (segundos de juego). El
 * giro en curso responde como uno solo, en su propio reloj, con dos diferencias: en su marca gana quien gana ese premio
 * (`gano`), y hasta que el giro siguiente empieza a girar, lo último que pasó sigue siendo esa marca. Con la corona,
 * adelante van todos los que giraron, y gana el primero, que es el que el cartel pone primero. El progreso es el del
 * show entero hasta la corona (`corona`), y solo sube.
 */
export function respuestasDeLaCadena(giros: readonly GiroEnCadena[], corona: number, t: number): Respuestas {
  const tt = Math.max(0, t);
  const ganadores = giros.map((g) => g.ganador).filter((x, i, a) => a.indexOf(x) === i);
  const progreso = Math.min(1, tt / corona);
  if (tt >= corona) {
    return { adelante: { quienes: ganadores, lugar: "arriba" }, hacia: SENTIDO_RULETA, progreso: 1, progresoVisible: true, paso: { tipo: "gano", quien: ganadores[0] ?? 0, desde: corona } };
  }
  let i = 0;
  while (i + 1 < giros.length && tt >= (giros[i + 1] as GiroEnCadena).desde) i++;
  const g = giros[i] as GiroEnCadena;
  const ti = g.tiempos;
  const local = Math.max(0, (tt - g.desde) * g.escala);
  /** Una hora del giro, en la hora del show. */
  const enShow = (l: number): number => g.desde + l / g.escala;
  const unidad = (k: number): number[] => {
    const s = mod(k, g.segs);
    return g.grupos ? [...(g.grupos[s] ?? [])] : [mod(s, g.n)];
  };
  const bajoLaFlecha = (hora: number): { seg: number; f: number } => {
    const s = mod(g.startSeg + g.mov.pos(hora), g.segs);
    const seg = Math.floor(s);
    return { seg, f: s - seg };
  };
  let quienes: number[];
  if (local >= ti.marca) quienes = [g.ganador];
  else {
    const ahora = bajoLaFlecha(local);
    quienes = unidad(ahora.seg);
    if (ahora.f < CERCA_DEL_BORDE) quienes = quienes.concat(unidad(ahora.seg - 1));
    else if (ahora.f > 1 - CERCA_DEL_BORDE) quienes = quienes.concat(unidad(ahora.seg + 1));
    quienes = quienes.filter((x, j, a) => a.indexOf(x) === j);
  }
  const anterior = i > 0 ? (giros[i - 1] as GiroEnCadena) : null;
  let paso: Respuestas["paso"];
  if (local >= ti.marca) paso = { tipo: "gano", quien: g.ganador, desde: enShow(ti.marca) };
  else if (local >= ti.lock) paso = { tipo: "freno", quien: g.ganador, desde: enShow(ti.lock) };
  else if (g.falsa && local >= ti.hold) paso = { tipo: "casi", quien: unidad(bajoLaFlecha(ti.hold).seg)[0] ?? 0, desde: enShow(ti.hold) };
  else if (local < ti.wind) {
    // Mientras se anuncia el premio que sigue, lo último que pasó es la marca del anterior.
    paso = anterior ? { tipo: "gano", quien: anterior.ganador, desde: anterior.desde + anterior.tiempos.marca / anterior.escala } : { tipo: "empezo", desde: 0 };
  } else paso = tt - enShow(ti.wind) > VENTANA ? { tipo: "nada", desde: enShow(ti.wind) } : { tipo: "empezo", desde: enShow(ti.wind) };
  return { adelante: { quienes, lugar: "arriba" }, hacia: SENTIDO_RULETA, progreso, progresoVisible: local >= ti.hold, paso };
}
