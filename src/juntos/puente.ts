import { CUENTA_SECONDS, conCuenta } from "../state";
import { LECTURA_DE_LA_TARJETA_S } from "../arranque-del-show";

/**
 * Entre el sorteo (`ui/draw.ts`) y la noche en vivo (`sala.ts`): el sorteo avisa cuándo empieza cada show y cuándo mostró
 * quién gana, y la noche lo escribe en su pizarra para los celulares que miran.
 *
 * Va en un solo sentido y nunca lanza: si la noche no está, o no tiene internet, el sorteo sigue igual. Sin nadie que
 * escuche no hace nada, y el sorteo corre como siempre.
 */

export interface AvisosDeLaSala {
  /**
   * El show `show` (1, el primero que ve la sala) de este sello empieza en `inicio` (reloj monótono de la página, ms). `todos`: salen
   * juntos ese lugar y los que faltan.
   */
  empieza(sello: object, show: number, inicio: number, todos?: boolean): void;
  /** En la sala se empieza a ver quién gana en ese show: un momento antes de su cartel. */
  seVe?(sello: object, show: number): void;
  /** La sala mostró quién gana en el show `show` de este sello. Con varios lugares en el mismo show, el último. */
  mostro(sello: object, show: number): void;
}

let quien: AvisosDeLaSala | null = null;
/** Lo último que pasó, haya o no quien escuche: el show que corre y cuántos de ese sello ya mostró la sala. */
let ultimo: { sello: object; corre: { show: number; inicio: number; todos?: true } | null; mostrados: number } | null = null;

/** La noche en vivo empieza (o deja, con null) de escuchar al sorteo. */
export function escucharAlSorteo(a: AvisosDeLaSala | null): void {
  quien = a;
}

/**
 * Le cuenta a `a` lo que ya pasó con este sello. El enlace puede nacer con el show en marcha o con el resultado a la vista, y
 * sin esto los celulares se quedaban en la cuenta de un sorteo que ya salió.
 */
export function repetirLoQuePaso(sello: object | null, a: AvisosDeLaSala): void {
  if (!ultimo || ultimo.sello !== sello) return;
  const { corre, mostrados } = ultimo;
  if (mostrados > 0) a.mostro(ultimo.sello, mostrados);
  if (corre) a.empieza(ultimo.sello, corre.show, corre.inicio, ...(corre.todos ? [true] : []));
}

/** Si hay un enlace de la noche: entonces cada show va con hora fija, también el que se lanza con el botón. */
export const hayPublico = (): boolean => quien !== null;

export function avisarQueEmpieza(sello: object, show: number, inicio: number | null, todos = false): void {
  if (inicio === null) return;
  ultimo = { sello, corre: { show, inicio, ...(todos ? { todos: true as const } : {}) }, mostrados: ultimo?.sello === sello ? ultimo.mostrados : 0 };
  try {
    quien?.empieza(sello, show, inicio, ...(todos ? [true] : []));
  } catch (e) {
    console.warn("[tinkazo] el aviso a los celulares falló", e);
  }
}

export function avisarQueSeVe(sello: object, show: number): void {
  try {
    quien?.seVe?.(sello, show);
  } catch (e) {
    console.warn("[tinkazo] el aviso a los celulares falló", e);
  }
}

export function avisarQueMostro(sello: object, show: number): void {
  const deEste = ultimo?.sello === sello ? ultimo : null;
  ultimo = { sello, corre: deEste?.corre && deEste.corre.show > show ? deEste.corre : null, mostrados: Math.max(show, deEste?.mostrados ?? 0) };
  try {
    quien?.mostro(sello, show);
  } catch (e) {
    console.warn("[tinkazo] el aviso a los celulares falló", e);
  }
}

/**
 * La hora fija (reloj monótono, ms) en que arranca un show cuya tarjeta abrió en `abierta`: la lectura entera desde que
 * abrió y, después, la cuenta. Es lo mismo que dura sin hora fija, así que la sala no nota ninguna diferencia.
 */
export function horaDelShow(abierta: number, ahora = performance.now()): number {
  return Math.max(abierta + LECTURA_DE_LA_TARJETA_S * 1000, ahora) + (conCuenta() ? CUENTA_SECONDS : 0) * 1000;
}
