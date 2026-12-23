/**
 * Ruleta: tiempos del arco y agenda de la cámara. Módulo puro (sin Pixi ni DOM)
 * para poder probarlo en Node. El juego no decide nada: esto solo dice CUÁNDO
 * y CÓMO se mueve la cámara.
 *
 * Regla: la sacudida se reserva para el único momento en que el ganador REAL
 * queda confirmado (la coronación). El amague (falsa parada) y el trabado de la
 * paleta solo dan un empujón de zoom, sin sacudida, para que el espectador no
 * lea "es este" dos veces.
 */
import { MIN_STRETCH } from "../../estiramiento";

export const T_WIND = 1.2;
export const T_SPIN = 2.6;
export const T_BRAKE = 4.2;
/**
 * Cuándo empieza el último tramo: la rueda se arrastra hasta trabarse en
 * `T_HOLD`. Era 12,0; desde el 21 de octubre de 2026 es 10,0, porque lo que le
 * falta recorrer ahí sale de la semilla (`wheel-motion.ts`) y con muchos
 * nombres puede ser una vuelta entera: en 2,4 s llegaba casi a fondo.
 */
export const T_CREEP = 10.0;
export const T_HOLD = 14.4;
export const T_SETTLE = 15.6;
export const T_LOCK = 16.8;
/**
 * El cartel, 0,8 s de juego después de la traba (unos 1,2 s reales). Con 0,4
 * la traba sonaba en el medio segundo de antes del ganador y le robaba el
 * golpe: el auditor de mezcla lo medía más bajo que lo de antes. Es el mismo
 * respiro que hay entre la cumbre y el cartel del teleférico.
 */
export const T_CROWN = 17.6;
/** Cuánto dura la falsa parada sobre el señuelo antes de moverse. */
export const FALSA = 0.75;

/**
 * Los tramos de un giro, en el reloj de ese giro: cuándo carga (`wind`), cuándo va a fondo (`spin`), cuándo frena
 * (`brake`), cuándo empieza el último tramo (`creep`), cuándo se traba o amaga (`hold`), cuándo se asienta (`settle`),
 * cuándo queda trabada del todo (`lock`), cuándo sale la marca de su premio (`marca`) y cuándo termina (`fin`), más lo
 * que dura quieta la parada falsa (`falsa`).
 */
export interface TiemposGiro {
  wind: number;
  spin: number;
  brake: number;
  creep: number;
  hold: number;
  settle: number;
  lock: number;
  marca: number;
  fin: number;
  falsa: number;
  /**
   * La forma del arrastre hasta la parada falsa: la velocidad baja como (1 - x) a esta potencia. Sin esto, la de
   * siempre (1,6, en `wheel-motion.ts`). Más alta, frena antes y se arrastra más a paso de hombre.
   */
  formaFalsa?: number;
  /**
   * Lo mínimo que le falta a la rueda al empezar el último tramo, en gajos, cuando son pocos. Sin esto, el de siempre
   * (`L_MIN`, cinco). Nunca pasa de lo que le falta con veinticuatro gajos: ver `planWheelMotion`.
   */
  arrastreMinimo?: number;
}

/** El giro de siempre, el del primer premio, en segundos de juego (el selector de duración los estira). */
export const COMPLETO: Readonly<TiemposGiro> = Object.freeze({
  wind: T_WIND,
  spin: T_SPIN,
  brake: T_BRAKE,
  creep: T_CREEP,
  hold: T_HOLD,
  settle: T_SETTLE,
  lock: T_LOCK,
  marca: T_CROWN,
  fin: T_CROWN,
  falsa: FALSA,
});

/**
 * El giro de un premio que sigue (el 2.º, y el 3.º si no es el último) cuando todos los premios van en un solo show
 * (`ruleta-giros.ts`). En segundos reales, iguales en los tres ritmos: carga, a fondo, frena con clics, último tramo con
 * nombres, se traba o amaga, traba y marca. Arranca con el anuncio de su premio, de 0 a 0,8 s.
 *
 * Desde diciembre de 2026 la ruleta gira una sola vez, con una flecha por premio, y ningún show usa este giro ni el que sigue. Quedan
 * porque las pruebas de movimiento de `wheel-motion.ts` miden con ellos los casos más apretados.
 *
 * El diseño los ponía así: último tramo a los 4,9, se traba a los 7,9 y amaga 0,6 s. La prueba de movimiento
 * (`wheel-motion.test.ts`) y la de delatores (`wheel-lugares.test.ts`) los midieron y se ajustaron sin pasar de 11,6 s:
 *
 * - el último tramo empieza a los 3,6: con 4,9, y veinticuatro gajos por recorrer, la parada falsa dejaba 0,72 s para
 *   nombrar y la velocidad quebraba en 8 de cada 400 giros. Lo que se acortó es la carga, el giro a fondo y el frenado,
 *   que con la rueda borrosa no se leen;
 * - se traba o amaga a los 7,3, el 65 % del último tramo, como el giro de siempre (14,4 de 10 a 16,8). Trabándose más
 *   tarde lo que se arrastra después es menos, la rueda pasaba menos al gajo siguiente y el último nombrado ganaba más
 *   que en el primer giro;
 * - la parada falsa dura 1,2 s, como la del primer giro en Normal, y se destraba 0,8 s antes de la traba;
 * - el arrastre hasta la parada falsa frena antes (`formaFalsa`): así quedan 1,2 s o más a paso de hombre para nombrar.
 */
export const TIEMPOS_LUGAR: Readonly<TiemposGiro> = Object.freeze({
  wind: 0.8,
  spin: 1.4,
  brake: 2.5,
  creep: 3.6,
  hold: 7.3,
  settle: 8.5,
  lock: 9.3,
  marca: 9.8,
  fin: 11.6,
  falsa: 1.2,
  formaFalsa: 2.2,
  arrastreMinimo: 16,
});

/**
 * El último giro de la cadena: igual hasta el último tramo, que dura un segundo más (se traba al 65 % y la parada falsa
 * se destraba 0,8 s antes de la traba), y termina con la corona de todos.
 */
export const TIEMPOS_ULTIMO: Readonly<TiemposGiro> = Object.freeze({
  ...TIEMPOS_LUGAR,
  hold: 7.95,
  settle: 9.5,
  lock: 10.3,
  marca: 10.8,
  fin: 12.0,
  falsa: 1.55,
});

/**
 * Cuándo nombra el relator el gajo que pasa bajo la flecha. Lo usan `wheel.ts` y la medida de delatores del plan
 * (`wheel-lugares.test.ts`), así lo que se mide es lo que se dice: desde 0,6 s después de empezar el último tramo y
 * hasta trabarse, a menos de 2,5 gajos por segundo (cada nombre dura al menos 0,4 s), y sin nombrar a quien ya ganó.
 */
export const NOMBRA_TRAS_EL_ARRASTRE = 0.6;
export const NOMBRA_BAJO_DE = 2.5;
/** Si a la hora `t` de un giro con estos tramos, a `w` gajos por segundo, se puede nombrar el gajo que pasa. */
export const sePuedeNombrar = (ti: Readonly<TiemposGiro>, t: number, w: number): boolean =>
  t >= ti.creep + NOMBRA_TRAS_EL_ARRASTRE && t < ti.hold && w < NOMBRA_BAJO_DE;
/**
 * En los giros de lugar (en segundos reales) un gajo se nombra solo al entrar en él: al bajar de 2,5 gajos por segundo
 * dentro de un gajo, el siguiente podía entrar enseguida y dos nombres se pisaban. En el giro de siempre, el reloj va
 * estirado y se nombra el gajo de ese momento, como siempre.
 */
export const nombraAlEntrar = (ti: Readonly<TiemposGiro>): boolean => ti !== COMPLETO;
/**
 * En los giros que nombran al entrar (`nombraAlEntrar`), la línea de la traba o de la parada falsa espera esto después del
 * último nombre, para que el relator no tartamudee. Lo usan `wheel.ts` y la parada más corta de `wheel-motion.ts`.
 */
export const LINEA_TRAS_UN_NOMBRE = 0.4;
/**
 * Lo menos que separa dos líneas del relator, en segundos reales: más juntas, el auditor exigente las da por pisadas
 * (`audit-rigor.mjs`, el relator no tartamudea).
 */
export const ENTRE_LINEAS_S = 0.3;
/**
 * Lo que la línea de que se movió (o de que se queda) sale, como mínimo, después de la línea de la parada falsa, en el
 * reloj de cada giro: 0,35 s en los giros que nombran al entrar, que van en segundos reales, y `ENTRE_LINEAS_S /
 * MIN_STRETCH` de juego (0,545 s) en el giro de siempre. El selector estira el giro de siempre por (los segundos del
 * ritmo - `WINNER_HOLD` - `LECTURA_DE_LA_TARJETA_S`) / `T_CROWN`, que en Rápido es (20 - 3 - 3,5) / 17,6 = 0,77: unos
 * 0,42 s reales. Y ese factor nunca baja de `MIN_STRETCH` (`paceFactor` en `state.ts`), así que son 0,3 s reales o más
 * con cualquier ritmo y cualquier tarjeta. Hasta la vuelta 7 de la revisión del issue 424 eran 0,5 s de juego fijos:
 * 0,38 s reales en Rápido, pero 0,275 con el factor mínimo.
 */
export const lineaTrasElAmague = (ti: Readonly<TiemposGiro>): number => (nombraAlEntrar(ti) ? 0.35 : ENTRE_LINEAS_S / MIN_STRETCH);

export type BeatKind = "shake" | "punch" | "push" | "none";
export type BeatReason = "tease" | "lock" | "crown";

export interface CameraBeat {
  /** Segundos desde el inicio del arco. */
  at: number;
  kind: BeatKind;
  /** shake: píxeles-unidad (se multiplica por G.u); punch/push: fracción de zoom. */
  strength: number;
  reason: BeatReason;
}

/** Agenda ordenada de la cámara para un arco (`falsa` = amague sobre un señuelo). */
export function cameraBeats(falsa: boolean): CameraBeat[] {
  const beats: CameraBeat[] = [];
  if (falsa) beats.push({ at: T_HOLD + FALSA, kind: "push", strength: 0.05, reason: "tease" });
  beats.push({ at: T_LOCK, kind: "punch", strength: 0.05, reason: "lock" });
  beats.push({ at: T_CROWN, kind: "shake", strength: 12, reason: "crown" });
  return beats.sort((a, b) => a.at - b.at);
}

export function beatFor(falsa: boolean, reason: BeatReason): CameraBeat | undefined {
  return cameraBeats(falsa).find((b) => b.reason === reason);
}
