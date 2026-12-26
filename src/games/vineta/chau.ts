import { enStand } from "../../ensayo-modo";
import { T } from "../../i18n";
import { esResultadoDeTurnos } from "../../modos/turnos";
import { nombreDePersona } from "../../participaciones";
import type { Paso } from "./reglas";

/**
 * Cómo se despide a quien se va: ¡Chau, Beto! La misma frase en todos los juegos, y se cambia acá y en `src/i18n.ts` (`vinChau`).
 *
 * No va siempre. En un orden de turnos, en una ronda del stand o con premio para todos, quien se va también se lleva algo. Y si alguien está anotado
 * varias veces y le quedan otras, no se fue. En esos casos va su nombre solo.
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
export function vaElChau(q: QuienSeVa, modo: { turnos: boolean; stand: boolean } = { turnos: esResultadoDeTurnos(), stand: enStand() }): boolean {
  if (modo.turnos || modo.stand || q.premios >= q.lista.length) return false;
  const persona = nombreDePersona(q.lista[q.quien] ?? "");
  return !q.lista.some((l, i) => i !== q.quien && nombreDePersona(l) === persona && q.sigue(i));
}

type Idioma = "es" | "en";
/** Lo que se dice y se lee cuando se va. `nombre`: como va en el juego. */
export const despedida = (nombre: string, idioma: Idioma, q: QuienSeVa): string => (vaElChau(q) ? (T[idioma].vinChau as (n: string) => string)(nombre) : nombre);

/** Los textos de la viñeta en el idioma de la sala, para `vista.ts`. */
export const palabraDibujada = (clave: string, idioma: Idioma): string => T[idioma][clave] as string;
export const cuantosSiguen = (n: number, idioma: Idioma): string => (T[idioma].vinSiguen as (n: number) => string)(n);

/** De los hechos de una ronda, quién sigue en juego a la hora `t` (en la misma unidad que los hechos). */
export const sigueEn = (pasos: readonly Paso[], t: number): ((linea: number) => boolean) => (linea) => !pasos.some((p) => p.clase === "sale" && p.quien === linea && p.t <= t);
