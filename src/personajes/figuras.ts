/**
 * La figura de cada persona: un busto de bloques que sale de su nombre, sin azar y sin red.
 *
 * El nombre elige una pieza de cada grupo (la cabeza, el pelo o el gorro, la cara, la ropa) y con ellas se arma una grilla de
 * celdas. Esa grilla es la figura: el SVG y el lienzo solo la pintan. No dice nada de la persona, porque un nombre no lo dice: la
 * piel, la ropa y el pelo comparten los mismos tonos, y cualquier pieza le puede tocar a cualquiera. Tampoco mira quién más está
 * en la lista ni qué salió.
 */

import type { Clave } from "./clave";
import { armar, elegir } from "./motor";
import type { Gesto, Nivel } from "./piezas";

export { armar, elegir, PIEZAS, type Eleccion } from "./motor";
export type { Gesto, Nivel } from "./piezas";

/** Fila por fila, de arriba abajo. Cada celda: 0 nada, 1 el tono principal, 2 el detalle, 3 el del medio. */
export type Grilla = readonly (readonly number[])[];

/** Las celdas de cada tamaño. */
export const MEDIDAS: Readonly<Record<Nivel, { readonly ancho: number; readonly alto: number }>> = { chico: { ancho: 16, alto: 18 }, grande: { ancho: 48, alto: 54 } };

/** Las celdas que hacen falta de alto, con el contorno de arriba. */
export const altoConBorde = (nivel: Nivel): number => MEDIDAS[nivel].alto + 1;

/** Qué dibujo va en un cuadro de tantos píxeles: el grande recién cuando cada una de sus celdas mide dos píxeles enteros. */
export const nivelPara = (lado: number): Nivel => (lado >= 2 * altoConBorde("grande") ? "grande" : "chico");

/** El hueco neutro, de arriba abajo: desde qué fila y cuántas celdas de ancho, siempre al medio. */
const HUECO: Readonly<Record<Nivel, readonly (readonly [fila: number, ancho: number])[]>> = {
  chico: [[2, 4], [3, 6], [4, 8], [9, 6], [10, 4], [12, 8], [13, 12], [14, 14]],
  grande: [[6, 10], [7, 14], [8, 18], [9, 20], [11, 22], [13, 24], [26, 22], [28, 20], [29, 18], [30, 14], [31, 12], [36, 20], [37, 28], [38, 34], [39, 38], [41, 40], [44, 42]],
};

/**
 * El hueco neutro, para quien no tiene un nombre que mostrar: una cabeza y unos hombros lisos, en el tono del medio, sin pelo ni
 * cara. Es el mismo para todos y no se confunde con la figura de nadie.
 */
export function hueco(nivel: Nivel): Grilla {
  const { ancho: W, alto } = MEDIDAS[nivel];
  return Array.from({ length: alto }, (_, y) => {
    const ancho = HUECO[nivel].reduce((hasta, [fila, mide]) => (fila <= y ? mide : hasta), 0), margen = (W - ancho) / 2;
    return Array.from({ length: W }, (_, x) => (x >= margen && x < W - margen ? 3 : 0));
  });
}

/** La figura de una clave. Sin clave, el hueco neutro. */
export function grilla(clave: Clave | null, nivel: Nivel, gesto?: Gesto): Grilla {
  return clave === null ? hueco(nivel) : armar(elegir(clave), nivel, gesto);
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
