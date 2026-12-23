import type { FinalParaElVideo } from "../para-el-video";
import { throwTime, type Throw } from "./sapo-plan";
import { decisivo as momentoDecisivo } from "./decisivo";

/**
 * Los tiempos del sapo, en segundos de juego: lo que dura cada parte de la
 * entrada, de cada tiro y de lo que pasa después. Puro, sin Pixi ni DOM: lo usan
 * el dibujo (`sapo.ts`) y las respuestas de la prueba del niño (`sapo-nino.ts`),
 * así los dos cuentan la misma hora.
 */
export const Q_SHOW = 1.0;
export const Q_WAVE = 1.25;
export const Q_FLY = 1.1;
export const HANG_FIRST = 0.9;
export const HANG_FINAL = 1.8;
export const HANG_SMALL = 0.5;
/** Después de caer: el rebote y la salida, el baile en el borde, o hundirse en el agujero. */
export const AFTER_MISS = 0.8;
export const AFTER_NEAR = 1.3;
/**
 * No se acorta: "¡ADENTRO!" abre el remate de la música al caer, y el remate
 * rasguea casi dos segundos. Con 1,3 y con 1,6 el cartel llegaba encima del
 * rasgueo y el golpe del ganador sonaba más bajo que lo de antes (auditor de
 * mezcla, 7 de octubre de 2026: −4,6 y −8,1 LU).
 */
export const AFTER_FINAL = 2.0;
/** La parte de AFTER_NEAR que la argolla baila en el borde antes de salir. */
export const WOBBLE = 0.8;
export const SINK = 0.5;
/**
 * La boca (un fallo que entra a la rana, una vez por show): cuánto tarda en
 * hundirse la argolla, cuándo sale escupida y cuánto vuela hasta el aro.
 */
export const BOCA_IN = 0.3;
export const BOCA_SPIT = 0.45;
export const BOCA_FLY = 0.5;
/** Lo que dura la boca entera: tragar, escupir, y rodar afuera como cualquier fallo. */
export const BOCA_AFTER = BOCA_SPIT + BOCA_FLY + AFTER_MISS;

/** Cuándo empieza, cae y termina cada tiro, y cuándo termina el último (la corona). */
export interface TiempoDeTiro {
  start: number;
  land: number;
  end: number;
  flight: number;
  grand: boolean;
  final: boolean;
}

/** Con dos premios o más: cuándo se traga el sapo el puñado de argollas, desde que sale de la mano. Se las traga todas juntas. */
export const TRAGA_PUNADO = 0.5;
/** Desde cuándo las escupe: con la boca llena un momento que se alcance a ver. */
const ESCUPE_PUNADO = 0.72;
/** Lo que tarda cada argolla del puñado desde que el sapo la escupe hasta que cae. */
const VUELA_ESCUPIDA = 0.45;
/** Cuándo cae cada una, desde que el puñado sale de la mano: la del primer premio, la del segundo y la del tercero. */
const CAEN = [throwTime("hit", true), 1.77, 1.35] as const;
/** De cuatro a diez premios, las demás caen en una ola pareja entre estas dos horas. Con más, de la cuarta en adelante, juntas. */
const OLA = [1.1, 1.77] as const;
const JUNTAS = 1.05;

/**
 * Con dos premios o más: cuánto tarda en caer la argolla de cada premio desde que el puñado sale de la mano, en el orden de los
 * lugares (el 0 es el primero). La del primer lugar cae siempre a la misma hora que con un solo premio: el juego dura lo mismo.
 * `personas` es cuántas hay en la lista.
 */
export function caidasDelPunado(premios: number, personas = Infinity): number[] {
  const muchos = premios > 10 || (premios > 3 && premios > personas / 2);
  return Array.from({ length: premios }, (_, lugar) => {
    if (lugar === 0 || premios <= 3) return CAEN[lugar] as number;
    if (muchos) return lugar < 3 ? (CAEN[lugar] as number) : JUNTAS;
    return OLA[1] - ((OLA[1] - OLA[0]) * (lugar - 1)) / (premios - 2);
  });
}

/** En qué fracción de su vuelo se traga y se escupe la argolla que cae `cae` segundos después de salir de la mano. */
export const tragoDelPunado = (cae: number): { traga: number; escupe: number } => ({ traga: TRAGA_PUNADO / cae, escupe: Math.max(ESCUPE_PUNADO, cae - VUELA_ESCUPIDA) / cae });

/**
 * El grado de la escala con que suena la corona número `i` de los `tiros`, o null si no suena. Cada una suena más alta que la de antes,
 * hasta cuatro escalones: con más, el sonido se volvía un chillido. Las que caen a la vez suenan una sola vez, y la última tiene su propio
 * golpe (`onLand`, en `sapo.ts`).
 */
export function notaDeLaCorona(tiros: readonly { kind: string; land: number }[], i: number): number | null {
  const horas = [...new Set(tiros.filter((x) => x.kind === "hit").map((x) => Math.round(x.land * 100)))].sort((a, b) => a - b);
  const suya = Math.round((tiros[i] as { land: number }).land * 100), orden = horas.indexOf(suya);
  if (orden === horas.length - 1 || tiros.slice(0, i).some((x) => x.kind === "hit" && Math.round(x.land * 100) === suya)) return null;
  return 3 + 2 * Math.min(3, orden);
}

/**
 * El guion de tiempos de los tiros, uno detrás de otro, a partir de que los nombres ya están sentados (`tSeated`). Con dos premios o
 * más, los aciertos del final salen de la mano todos juntos y cae cada uno a su hora (`caidasDelPunado`).
 */
export function tiemposDeTiros(throws: readonly Throw[], ultimoTurno: number, tSeated: number, personas = Infinity): { tiros: TiempoDeTiro[]; corona: number } {
  const tiros: TiempoDeTiro[] = [];
  const caen = caidasDelPunado(ultimoTurno + 1, personas);
  const primerAcierto = throws.findIndex((th) => th.kind === "hit");
  let tt = tSeated;
  let salen = 0;
  throws.forEach((th, i) => {
    const final = i === throws.length - 1;
    const grand = th.turn === ultimoTurno;
    if (th.kind === "hit" && ultimoTurno > 0) {
      if (i === primerAcierto) salen = tt + (i === 0 ? HANG_FIRST : HANG_FINAL);
      const flight = caen[ultimoTurno - th.turn] as number;
      tiros.push({ start: salen, land: salen + flight, end: salen + (caen[0] as number) + AFTER_FINAL, flight, grand, final });
      tt = salen + (caen[0] as number) + AFTER_FINAL;
      return;
    }
    tt += i === 0 ? HANG_FIRST : final ? HANG_FINAL : HANG_SMALL;
    const flight = throwTime(th.kind, grand);
    const after = th.boca ? BOCA_AFTER : th.kind === "miss" ? AFTER_MISS : th.kind === "near" ? AFTER_NEAR : AFTER_FINAL;
    const start = tt;
    tiros.push({ start, land: start + flight, end: start + flight + after, flight, grand, final });
    tt = start + flight + after;
  });
  return { tiros, corona: tt };
}

/** Lo que el momento decisivo del sapo se adelanta al tiro que entra: la mano apunta y sale la argolla. */
export const ANTES_DEL_TIRO = 0.5;

/**
 * El momento decisivo del sapo (`decisivo.ts`), en segundos de juego: el comienzo del primer tiro que entra, con su
 * margen. Con un premio o con varios es el último tiro: las argollas de todos los premios salen juntas.
 */
export function decisivoDelSapo(tiros: readonly { kind: string; start: number }[]): number {
  const primero = tiros.find((x) => x.kind === "hit");
  return momentoDecisivo(primero ? primero.start - ANTES_DEL_TIRO : Infinity, ...tiros.slice(-1).map((x) => x.start - ANTES_DEL_TIRO));
}

/** En el último tiro, cuánto lleva la argolla en el aire: ya tocó al sapo y todavía no llegó a la cabeza de nadie. */
const EN_EL_AIRE = 1.1;

/**
 * Cómo termina, para el video del sorteo: la última argolla en el aire. Con varios premios salen todas juntas, y la foto es con el sapo
 * lleno de argollas, justo antes de que escupa la primera: hasta ahí no se ve para dónde va ninguna.
 */
export function finalDelSapo(tiros: readonly Pick<TiempoDeTiro, "start" | "flight" | "final">[]): FinalParaElVideo {
  const ultimo = tiros[tiros.length - 1];
  if (!ultimo) return { foto: 0 };
  const escupe = tiros.filter((x) => !x.final && x.start === ultimo.start).map((x) => x.flight * tragoDelPunado(x.flight).escupe);
  return { foto: ultimo.start + Math.min(EN_EL_AIRE, ...escupe) };
}
