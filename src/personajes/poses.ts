/**
 * Los brazos: con hombro, codo, muñeca y mano, en la misma grilla de celdas que la persona, así ninguna pose es un poste.
 *
 * Cada pose es un cuadro, y quien dibuja los pasa uno detrás de otro. La grande sube las manos hasta arriba de la cabeza, donde
 * sostienen algo. La chica tiene tres alturas de brazos, para que un grupo haga la ola. El marco es más grande que el de la
 * figura quieta: deja a los costados el lugar de los brazos y arriba el de lo que se sostiene, y nada se corta.
 */

import { armarConPartes, celdas, color, enFilas, soloTonos, taparHuecos, type Eleccion, type Expresion } from "./motor";
import { conTinta, conTono, tonoDe } from "./partes";
import type { Nivel, Pose } from "./piezas";

/** El aire que se le suma a la figura quieta, a cada costado y arriba. */
export const AIRE: Readonly<Record<Nivel, { readonly lado: number; readonly arriba: number }>> = { chico: { lado: 5, arriba: 17 }, grande: { lado: 16, arriba: 38 } };

/** La fila del cuello en el marco grande: de ahí para arriba está la cabeza. */
const CUELLO = AIRE.grande.arriba + 34;

/** Entre el brazo y la cabeza, un hueco de estas celdas o menos se lee como una mancha y no como aire. */
const HUECO_CHICO = 9;

const VECINAS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

type Punto = readonly [x: number, y: number];
const entre = (a: Punto, b: Punto, t: number): Punto => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Un cuadro del lugar libre entre las manos, en celdas desde la esquina de arriba a la izquierda del marco. */
export interface Lugar {
  readonly x: number;
  readonly y: number;
  readonly lado: number;
}
/** Dónde va lo que se sostiene con las manos arriba: apoyado en las palmas, al medio y entero adentro del marco. */
export const LUGAR: Readonly<Record<Nivel, Lugar>> = { chico: { x: 5, y: 1, lado: 16 }, grande: { x: 24, y: 2, lado: 32 } };

/** Una grilla con el aire de las poses alrededor. */
export function enMarco(g: readonly (readonly number[])[], nivel: Nivel): number[][] {
  const { lado, arriba } = AIRE[nivel], ancho = (g[0]?.length ?? 0) + 2 * lado, costado = Array<number>(lado).fill(0);
  return [...Array.from({ length: arriba }, () => Array<number>(ancho).fill(0)), ...g.map((fila) => [...costado, ...fila, ...costado])];
}
/** La figura quieta en el marco, siempre mirando hacia el mismo lado: se da vuelta al final, con los brazos puestos. */
const conAire = (p: Eleccion, nivel: Nivel, cara: Expresion): number[][] => enMarco(armarConPartes({ ...p, lado: "izquierda" }, nivel, cara), nivel);

/** Los tres lugares de la paleta que pinta un brazo (`TINTA`). */
const PIEL = /* @__PURE__ */ conTinta(1, 1), PIEL_SOMBRA = /* @__PURE__ */ conTinta(4, 2), ROPA = 5;

/** El tono de la manga, que es el de la ropa de cada uno. */
const tonoDeManga = (p: Eleccion): Eleccion["tonoCuerpo"] => (p.cuerpo === "buzo" ? "oscuro" : p.tonoCuerpo);

/** Qué tan lejos queda un punto de un tramo, y a qué altura del tramo cae. */
function aTramo(x: number, y: number, [ax, ay]: Punto, [bx, by]: Punto): [distancia: number, altura: number] {
  const dx = bx - ax, dy = by - ay, altura = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return [Math.hypot(x - ax - dx * altura, y - ay - dy * altura), altura];
}

/** Un brazo por detrás de la persona: la manga del hombro al codo, el puño, y de ahí a la muñeca la piel. */
function brazo(g: number[][], hombro: Punto, codo: Punto, muneca: Punto, manga: number): void {
  const cuerpo = g.map((fila) => [...fila]);
  // Donde pasa por detrás de la cabeza o de un gorro lleva una línea: la piel y el gorro pueden tener el mismo tono.
  const tocaLaCabeza = (x: number, y: number): boolean => y < CUELLO && VECINAS.some(([i, j]) => !!cuerpo[y + j]?.[x + i]);
  g.forEach((fila, j) => fila.forEach((v, i) => {
    if (v) return;
    const x = i + 0.5, y = j + 0.5, [arriba] = aTramo(x, y, hombro, codo), [abajo, altura] = aTramo(x, y, codo, muneca);
    let tono = 0;
    if (abajo < 3.4 && altura > 0.12 && altura < 0.24) tono = 2;
    else if (abajo < 2.75 && altura > 0.12) tono = abajo > 1.7 && x > codo[0] + (muneca[0] - codo[0]) * altura ? PIEL_SOMBRA : PIEL;
    else if (arriba < 3.4 || (abajo < 3.4 && altura <= 0.12)) tono = manga;
    else if (abajo < 3.9 || arriba < 4.45) tono = 2;
    if (tono) fila[i] = tocaLaCabeza(i, j) ? 2 : tono;
  }));
}

/** Las dos manos, delante de todo y con su línea alrededor. Recibe la muñeca izquierda, y la derecha es la misma dada vuelta. */
function manos(g: number[][], [x0, y0]: Punto): void {
  const pone = (x: number, y: number, tono: number): void => {
    const fila = g[Math.round(y0) - 10 + y] as number[], X = Math.round(x0) - 6 + x;
    fila[X] = fila[fila.length - 1 - X] = tono;
  };
  const dibujo = celdas(48, "manos", "sostiene");
  for (const i of dibujo.keys()) for (const [x, y] of VECINAS) pone((i % 48) + x, ((i / 48) | 0) + y, 2);
  // En el dibujo de la mano, el medio es la piel en sombra.
  for (const [i, v] of dibujo) pone(i % 48, (i / 48) | 0, [0, 0, 2, PIEL_SOMBRA, PIEL][tonoDe(v)]!);
}

/** La grande con los brazos en cualquier punto entre abajo y arriba. */
function grande(p: Eleccion, sube: number, cara: Expresion): number[][] {
  const g = conAire(p, "grande", cara), medio = (g[0]?.length ?? 0) / 2;
  if (sube > 0) for (const s of [1, -1]) {
    const punto = (x: number, y: number): Punto => [medio + s * x, AIRE.grande.arriba + y];
    // Las manos suben por afuera, en arco: por adentro taparían la cara.
    const afuera = punto(36, 12), codo = entre(punto(26, 54), punto(32.5, 26), sube);
    const muneca = entre(entre(punto(30, 32), afuera, sube), entre(afuera, punto(20.5, 1), sube), sube);
    brazo(g, punto(15.5, 46), codo, muneca, conTinta(tonoDeManga(p) === "claro" ? 1 : 3, ROPA));
    if (s < 0) manos(g, muneca);
  }
  const corrida = g.flat(), W = 2 * medio;
  taparHuecos(corrida, W, HUECO_CHICO);
  return enFilas(corrida, W, p.lado);
}

/**
 * En cuántos pasos suben los brazos. En la chica son sus tres alturas, y en la grande la mano corre menos de una celda por paso.
 * Quien guarda lo dibujado lo busca por el paso: con todos los decimales, cada cuadro de un movimiento sería otro dibujo.
 */
export function enPasos(nivel: Nivel, sube: number): number {
  const pasos = nivel === "grande" ? 50 : 2;
  return Math.round(Math.max(0, Math.min(1, sube || 0)) * pasos) / pasos;
}

/** La chica con los brazos a una de sus tres alturas, para la ola: son los dibujos que siguen al de la mano grande. */
function chica(p: Eleccion, sube: number, cara: Expresion): number[][] {
  const g = conAire(p, "chico", cara), medio = (g[0]?.length ?? 0) / 2;
  // Van por detrás de la persona: se pinta solo lo vacío.
  for (const [i, v] of celdas(16, "manos", 1 + sube * 2, tonoDeManga(p))) for (const X of [medio + 6 + (i % 16), medio - 7 - (i % 16)]) {
    const fila = g[AIRE.chico.arriba - 2 + ((i / 16) | 0)] as number[];
    fila[X] ||= conTono(v, color(v));
  }
  return enFilas(g.flat(), 2 * medio, p.lado);
}

/** Alguien con los brazos en movimiento, con sus cuatro tonos. */
export const posar = (p: Eleccion, nivel: Nivel, pose: Pose): number[][] => soloTonos(posarConPartes(p, nivel, pose));

/** Arma a alguien con los brazos en movimiento, en el marco de las poses. */
export function posarConPartes(p: Eleccion, nivel: Nivel, { sube, cara = "rie" }: Pose): number[][] {
  return (nivel === "grande" ? grande : chica)(p, enPasos(nivel, sube), cara);
}
