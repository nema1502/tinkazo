import { enStand } from "../../ensayo-modo";
import { T } from "../../i18n";
import { esResultadoDeTurnos } from "../../modos/turnos";
import { nombreDePersona } from "../../participaciones";
import { faltanDespues, lugarDelShow } from "../../state";
import type { Paso } from "./reglas";

/**
 * Cómo se despide a quien se va: ¡Chau!, encima de la placa con su nombre. Es lo mismo en todos los juegos, y se cambia acá y en `src/i18n.ts` (`vinChau`).
 *
 * No va siempre. En un orden de turnos, en una ronda del stand o con premio para todos, quien se va también se lleva algo. Con los premios de a uno, quien
 * sale de este juego sigue para los que faltan. Y si alguien está anotado varias veces y le quedan otras, no se fue. En esos casos va su nombre solo.
 * Lo que pasó lo dice el relator, siempre con su frase entera.
 */
export interface QuienSeVa {
  readonly quien: number;
  /** La lista, como se selló: las anotaciones de una misma persona dicen (1/3), (2/3). */
  readonly lista: readonly string[];
  /** Cuántos ganan en este juego. */
  readonly premios: number;
  /** Si esa línea sigue en juego en este instante. */
  readonly sigue: (linea: number) => boolean;
}
/** Lo que hay alrededor del juego. `faltan`: cuántos premios de este sorteo se juegan después, en otro show. */
export interface DeQueShow { readonly turnos: boolean; readonly stand: boolean; readonly faltan: number }
/** Los premios que quedan para después de este show, que da `premios`. Con todos en un solo juego, ninguno. */
export function losQueFaltan(premios: number): number {
  const l = lugarDelShow();
  return l?.total === undefined ? (l ? 0 : faltanDespues()) : Math.max(0, l.total - l.anteriores.length - premios);
}
export function vaElChau(q: QuienSeVa, modo: DeQueShow = { turnos: esResultadoDeTurnos(), stand: enStand(), faltan: losQueFaltan(q.premios) }): boolean {
  if (modo.turnos || modo.stand || modo.faltan > 0 || q.premios >= q.lista.length) return false;
  const persona = nombreDePersona(q.lista[q.quien] ?? "");
  return !q.lista.some((l, i) => i !== q.quien && nombreDePersona(l) === persona && q.sigue(i));
}

type Idioma = "es" | "en";
/** Con qué se despide a quien se va, o vacío si no se fue del todo. */
export const despedida = (idioma: Idioma, q: QuienSeVa): string => (vaElChau(q) ? (T[idioma].vinChau as string) : "");

/** Los textos de la viñeta en el idioma de la sala, para `vista.ts`. */
export const palabraDibujada = (clave: string, idioma: Idioma): string => T[idioma][clave] as string;
export const cuantosSiguen = (n: number, idioma: Idioma): string => (T[idioma].vinSiguen as (n: number) => string)(n);

/** De los hechos de una ronda, quién sigue en juego a la hora `t` (en la misma unidad que los hechos). */
export const sigueEn = (pasos: readonly Paso[], t: number): ((linea: number) => boolean) => (linea) => !pasos.some((p) => p.clase === "sale" && p.quien === linea && p.t <= t);
