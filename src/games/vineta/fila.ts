import type { Caja } from "./lugar";

/**
 * La fila de quienes ya no juegan, para cualquier juego con contador: sus caras a media luz sobre una tela tendida, cada una con el dibujito de lo que
 * le pasó. El contador muestra a quienes siguen y la fila a los demás: entre los dos están siempre todos. Puro.
 *
 * Lleva su signo desde el primer día, y no son caras sueltas: así, sin nada, ya se probó y parecía gente que había ganado.
 */

/**
 * Con qué se dice que ya no juegan. `sentado`: alguien sentado al principio de la tela y el dibujito en cada cara. `sello`: el de antes, la llama tachada al
 * principio y una cruz en cada cara. Se cambia acá.
 */
export const SIGNO_DE_LA_FILA: "sentado" | "sello" = "sentado";

/** Lo que tarda la cara en volar hasta la fila, en segundos de reloj. */
export const VUELA = 0.4;

/** Alguien de la fila. `t`: cuándo dejó de jugar. `vuela`: cuándo sale su cara para ahí. `sola`: sale de su viñeta. Las que se van en grupo, de su muñeco. */
export interface EnLaFila {
  readonly quien: number;
  readonly t: number;
  readonly vuela: number;
  readonly sola: boolean;
  /** El dibujito de lo que le pasó (`motivos.ts`). */
  readonly motivo: string;
}

/** Cuántos ya salieron para la fila a la hora `t`. */
export function cuantosEn(fila: readonly EnLaFila[], t: number): number {
  let n = 0;
  while (n < fila.length && (fila[n] as EnLaFila).vuela <= t) n++;
  return n;
}
/** Quienes ya no juegan a la hora `t`: los que están en la fila y los que van camino a ella. Con las marcas prendidas del contador, son todos. */
export const quienesSalieron = (fila: readonly EnLaFila[], t: number): number[] => fila.filter((x) => x.t <= t).map((x) => x.quien);

/** Cuánto mide el signo del principio de la fila, contra el alto del rincón, y lo que ocupa con su aire. */
export const SIGNO = 0.62;
export const lugarDelSigno = (alto: number): number => 1.25 * SIGNO * alto;

export interface LugarDeLaFila {
  /** Lo que mide cada cara, de una columna a la siguiente y de un renglón al otro, en píxeles. */
  lado: number;
  paso: number;
  baja: number;
  renglones: number;
  /** Cuántas caras se ven a la vez. Con más gente quedan las últimas que llegaron. */
  caben: number;
}
/** Lo menos que mide una cara para reconocerse, en píxeles, y cuánto de cada una queda a la vista si van encimadas. */
export const CARA_MINIMA = 18;
const A_LA_VISTA = 0.62;

/**
 * Cómo se acomodan las caras en un rincón de `ancho` por `alto`: en un renglón, o en dos si son muchas, con la que las deje más grandes. Se
 * decide una vez, con todos los que se van a quedar, así ninguna cambia de tamaño ni de lugar mientras se llena.
 */
export function acomodarFila(total: number, ancho: number, alto: number): LugarDeLaFila {
  const con = (renglones: number): LugarDeLaFila & { seVe: number } => {
    const lado = alto / (1.12 * renglones + 0.28), columnas = Math.ceil(total / renglones), libre = Math.max(0, ancho - 1.8 * lado);
    const paso = Math.max(A_LA_VISTA * lado, Math.min(1.12 * lado, columnas > 1 ? libre / (columnas - 1) : 0)), caben = Math.min(total, renglones * (1 + Math.floor(libre / paso + 1e-6)));
    return { lado, paso, baja: 1.12 * lado, renglones, caben, seVe: Math.min(lado, paso) * (caben / Math.max(1, total)) ** 0.5 };
  };
  const { seVe, ...uno } = con(1), { seVe: enDos, ...dos } = con(2);
  // Si en uno alguien queda afuera, van en dos: que estén todos vale más que una cara más grande.
  return dos.lado >= CARA_MINIMA && (enDos > seVe || dos.caben > uno.caben) ? dos : uno;
}

/** Desde cuál de la lista se muestran, con `llegaron` en la fila: se corren de a una columna entera. */
export const primeraALaVista = (llegaron: number, l: Pick<LugarDeLaFila, "caben" | "renglones">): number => Math.max(0, Math.ceil((llegaron - l.caben) / l.renglones) * l.renglones);

/** Cuántas columnas toma el número de quienes ya no entran en la fila, si mide `ancho`. Nunca más de la mitad. */
export const columnasDelMas = (l: LugarDeLaFila, ancho: number): number => Math.max(1, Math.min(Math.floor(l.caben / l.renglones / 2), Math.ceil((ancho + 2) / l.paso)));

/**
 * Dónde va la fila en un juego que tiene el contador con sus marcas arriba a la izquierda: en su mismo renglón y hasta `x1`, con un hueco del ancho de
 * dos caras después de la última marca, para que no se lean como lo mismo. Null si no queda lugar para una cara que se reconozca.
 */
export function rinconDespuesDelContador(marcas: Caja, x1: number, total: number): { x0: number; x1: number; y: number; alto: number } | null {
  const alto = marcas.y1 - marcas.y0;
  if (total < 1) return null;
  let lado = alto / 1.4;
  for (let k = 0; k < 4; k++) {
    const x0 = marcas.x1 + 2 * lado, ancho = x1 - x0 - lugarDelSigno(alto);
    if (ancho < 1.8 * CARA_MINIMA) return null;
    const l = acomodarFila(total, ancho, alto);
    if (Math.abs(l.lado - lado) < 0.5 || k === 3) return l.lado >= CARA_MINIMA ? { x0, x1, y: marcas.y0, alto } : null;
    lado = l.lado;
  }
  return null;
}
