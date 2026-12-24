/**
 * El compás de lo que suena, en la hora de la página (`performance.now`), para que lo que se mueve en la espera vaya con la música
 * (#852). Quien hace sonar algo lo pone (`musica/acompanar.ts`); quien dibuja lo lee en cada cuadro y no necesita saber de sonido.
 */
export interface Compas {
  /** La hora de un pulso fuerte, el primero de una frase. Puede haber pasado, o venir. */
  readonly desde: number;
  /** Cuánto dura un pulso. */
  readonly pulsoMs: number;
  readonly pulsosPorFrase: number;
}

let quien: (() => Compas | null) | null = null;

/** Lo que suena ahora, o `null` si no suena nada: con el sonido apagado se dibuja con el tiempo propio. */
export const compas = (): Compas | null => quien?.() ?? null;

export function ponerElCompas(de: (() => Compas | null) | null): void {
  quien = de;
}
