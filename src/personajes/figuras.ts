/**
 * La figura de cada persona: un busto de bloques que sale de su nombre, sin azar y sin red.
 *
 * El nombre elige una pieza de cada grupo (la cabeza, el pelo o el gorro, la cara, la ropa) y con ellas se arma una grilla de
 * celdas. Esa grilla es la figura: el SVG y el lienzo solo la pintan, cada parte de su color (`paleta.ts`). La piel es una sola
 * y el cuerpo es el mismo para todos. El nombre solo evita un pelo que confunda (`genero.ts`). No mira quién más está en la lista
 * ni qué salió.
 */

import type { Clave } from "./clave";
import { armarConPartes, elegir, enFilas, soloTonos } from "./motor";
import { paleta } from "./paleta";
import { tintaDe } from "./partes";
import { dibujoDe, type Gesto, type Nivel, type Pose } from "./piezas";
import { AIRE, enMarco, enPasos, posarConPartes } from "./poses";
import { HUECO, HUECO_ORO, type Tonos } from "./tonos";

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

/** Con qué se guarda un dibujo: lo que se ve igual da el mismo texto. */
export function llaveDe(clave: Clave | null, nivel: Nivel, momento: Momento | undefined, tonos: Tonos): string {
  const pose = poseDe(momento);
  return JSON.stringify([nivel, pose ? [enPasos(nivel, pose.sube), pose.cara, pose.brillo] : momento, tonos, clave]);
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

/**
 * El hueco neutro, para quien no tiene un nombre que mostrar: una cabeza y unos hombros lisos, de un solo color, sin pelo ni
 * cara. Es el mismo para todos y no se confunde con la figura de nadie.
 */
export const hueco = (nivel: Nivel): Grilla => enFilas([...dibujoDe("base", "nadie", MEDIDAS[nivel].ancho)].map((v) => 3 * v), MEDIDAS[nivel].ancho);

/**
 * De qué parte es cada celda de una grilla y de qué colores va: lo sabe quien la armó, y quien la pinta no tiene que pedirlo. La
 * página de quien participa la guarda y la repone, sin el nombre (`campana/cara/cara.ts`).
 */
export const PARTES = new WeakMap<Grilla, { readonly celdas: Grilla; readonly paleta: (oro?: boolean) => readonly string[] }>();

/** Con qué se pinta un momento: quien gana va en dorado, y sin eso no hay resplandor. */
export const tonosDe = (tonos: Tonos, momento?: Momento): Tonos => {
  const gana = poseDe(momento)?.brillo;
  return { ...tonos, oro: gana || tonos.oro, brillo: gana ? tonos.brillo : undefined };
};

/** El color de cada celda, o nada donde está vacía. */
export function colores(g: Grilla, tonos: Tonos): string[][] {
  const suyo = PARTES.get(g), van = suyo?.paleta(tonos.oro), liso = tonos.oro ? HUECO_ORO : HUECO;
  return (suyo?.celdas ?? g).map((fila) => fila.map((v) => (v ? (van ? van[tintaDe(v)] as string : liso) : "")));
}

/** La figura de una clave. Sin clave, el hueco neutro, que no tiene brazos pero ocupa el mismo marco. */
export function grilla(clave: Clave | null, nivel: Nivel, momento?: Momento): Grilla {
  const pose = poseDe(momento);
  if (clave === null) return pose ? enMarco(hueco(nivel), nivel) : hueco(nivel);
  const p = elegir(clave), celdas = pose ? posarConPartes(p, nivel, pose) : armarConPartes(p, nivel, momento as Exclude<Gesto, "gana"> | undefined), g = soloTonos(celdas);
  PARTES.set(g, { celdas, paleta: (oro) => paleta(clave, p, oro) });
  return g;
}

/** Un rectángulo de celdas: columna, fila, ancho y alto. */
export type Rectangulo = readonly [x: number, y: number, ancho: number, alto: number];

/** Cubre con pocos rectángulos, sin encimarlos, las celdas de un color, o todas las pintadas. El SVG y el lienzo pintan los mismos. */
export function rectangulos(g: readonly (readonly string[])[], color?: string): Rectangulo[] {
  const salida: Rectangulo[] = [], faltan = g.map((fila) => fila.map((v) => (color ? v === color : !!v)));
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
