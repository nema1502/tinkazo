/**
 * La figura de cada persona: un busto de bloques que sale de su nombre, sin azar y sin red.
 *
 * El nombre elige una pieza de cada grupo (la cabeza, el pelo o el gorro, la cara, la ropa) y con ellas se arma una grilla de
 * celdas. Esa grilla es la figura: el SVG y el lienzo solo la pintan. La piel, la ropa y el pelo comparten los mismos tonos y el
 * cuerpo es el mismo para todos. El nombre solo evita un pelo que confunda (`genero.ts`). No mira quién más está en la lista ni
 * qué salió.
 */

import type { Clave } from "./clave";
import { armar, elegir } from "./motor";
import type { Gesto, Nivel, Pose } from "./piezas";
import { AIRE, enMarco, enPasos, posar } from "./poses";
import type { Tonos } from "./tonos";

export { armar, elegir, PIEZAS, type Eleccion } from "./motor";
export type { Gesto, Nivel, Pose } from "./piezas";
export { LUGAR, posar, type Lugar } from "./poses";

/** Fila por fila, de arriba abajo. Cada celda: 0 nada, 1 el tono principal, 2 el detalle, 3 el del medio y 4 la piel en sombra. */
export type Grilla = readonly (readonly number[])[];

/** Las celdas de cada tamaño. */
export const MEDIDAS: Readonly<Record<Nivel, { readonly ancho: number; readonly alto: number }>> = { chico: { ancho: 16, alto: 18 }, grande: { ancho: 48, alto: 54 } };

/** Lo que se le pide a una figura: un gesto, un cuadro de una pose o, sin nada, que esté quieta. */
export type Momento = Gesto | Pose;

const GANA: Pose = { sube: 1, brillo: true };
/** La pose de un momento, si mueve los brazos. */
export const poseDe = (momento?: Momento): Pose | undefined => (momento === "gana" ? GANA : typeof momento === "object" ? momento : undefined);

/** Con qué se guarda un dibujo: lo que se ve igual da el mismo texto. La clave va al final, porque puede traer cualquier carácter. */
export function llaveDe(clave: Clave | null, nivel: Nivel, momento: Momento | undefined, tonos: Tonos): string {
  const pose = poseDe(momento);
  return [nivel, pose ? [enPasos(nivel, pose.sube), pose.cara, pose.brillo] : momento, JSON.stringify(tonos), clave].join("|");
}

/** Las celdas de una figura. Una pose tiene un marco más grande, con el lugar de los brazos y de lo que sostiene. */
export function medidas(nivel: Nivel, momento?: Momento): { readonly ancho: number; readonly alto: number } {
  const quieta = MEDIDAS[nivel], { lado, arriba } = AIRE[nivel];
  return poseDe(momento) ? { ancho: quieta.ancho + 2 * lado, alto: quieta.alto + arriba } : quieta;
}

/** Las celdas que hacen falta de alto, con el contorno de arriba. */
export const altoConBorde = (nivel: Nivel, momento?: Momento): number => medidas(nivel, momento).alto + 1;

/** Qué dibujo va en un cuadro de tantos píxeles: el grande recién cuando cada una de sus celdas mide dos píxeles enteros. */
export const nivelPara = (lado: number, momento?: Momento): Nivel => (lado >= 2 * altoConBorde("grande", momento) ? "grande" : "chico");

/** El hueco neutro: cuántas celdas tiene cada fila a cada lado del medio, en base 36. */
const HUECO: Readonly<Record<Nivel, string>> = { chico: "002344444322467777", grande: "000000579aabbcccccccccccccbba9766666aehjjkkkllllllllll" };

/**
 * El hueco neutro, para quien no tiene un nombre que mostrar: una cabeza y unos hombros lisos, en el tono del medio, sin pelo ni
 * cara. Es el mismo para todos y no se confunde con la figura de nadie.
 */
export function hueco(nivel: Nivel): Grilla {
  return [...HUECO[nivel]].map((fila) => Array.from({ length: MEDIDAS[nivel].ancho }, (_, x) => (Math.abs(x + 0.5 - MEDIDAS[nivel].ancho / 2) < parseInt(fila, 36) ? 3 : 0)));
}

/** La figura de una clave. Sin clave, el hueco neutro, que no tiene brazos pero ocupa el mismo marco. */
export function grilla(clave: Clave | null, nivel: Nivel, momento?: Momento): Grilla {
  const pose = poseDe(momento);
  if (clave === null) return pose ? enMarco(hueco(nivel), nivel) : hueco(nivel);
  return pose ? posar(elegir(clave), nivel, pose) : armar(elegir(clave), nivel, momento as Exclude<Gesto, "gana"> | undefined);
}

/** Un rectángulo de celdas: columna, fila, ancho y alto. */
export type Rectangulo = readonly [x: number, y: number, ancho: number, alto: number];

/** Cubre con pocos rectángulos, sin encimarlos, las celdas que cumplen. El SVG y el lienzo pintan los mismos. */
export function rectangulos(g: Grilla, cumple: (v: number) => boolean): Rectangulo[] {
  const salida: Rectangulo[] = [], faltan = g.map((fila) => fila.map(cumple));
  faltan.forEach((fila, y) => fila.forEach((falta, x) => {
    if (!falta) return;
    let ancho = 1, alto = 0;
    while (fila[x + ancho]) ancho++;
    for (let otra = faltan[y]; otra?.slice(x, x + ancho).every(Boolean); otra = faltan[y + alto]) {
      otra.fill(false, x, x + ancho);
      alto++;
    }
    salida.push([x, y, ancho, alto]);
  }));
  return salida;
}
