/**
 * Cómo sonó un juego: qué música llevó y si el navegador cortó el audio en el medio.
 *
 * Quien toca lo va diciendo mientras suena (`music.ts`, `acompanar.ts` y `sound.ts`). Queda guardado hasta que empieza el juego que sigue.
 * Solo se anota en la memoria: no sale de la página ni se le muestra a nadie.
 */

/** La pista de archivo, la que se arma nota por nota, la que ya está grabada en la memoria, o nada. */
export type ConQueSono = "pista" | "armada" | "grabada" | "silencio";

export interface ComoSono {
  /** La que llevaba el juego. Si pasó de una a otra, la última. */
  readonly con: ConQueSono;
  /** Una llamada, el bloqueo u otra aplicación cortó el audio con el juego andando. También si después volvió. */
  readonly cortado: boolean;
}

let con: ConQueSono = "silencio", cortado = false, andando = false;

export function empiezaElJuego(): void {
  con = "silencio";
  cortado = false;
  andando = true;
}
export function terminaElJuego(): void {
  andando = false;
}
/** Está sonando con esto. */
export function suenaCon(que: ConQueSono): void {
  if (andando) con = que;
}
export function seCorto(): void {
  if (andando) cortado = true;
}

/** Del juego que está sonando o, si no hay ninguno, del último. */
export const comoSono = (): ComoSono => ({ con, cortado });
