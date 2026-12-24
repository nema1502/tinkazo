/**
 * La figura de cada persona: su muñeco de los juegos, dibujado, que sale de su nombre sin azar y sin red.
 *
 * El nombre elige una pieza de cada grupo (la cabeza, el pelo o el gorro, la cara, la ropa) y con ellas se dibuja (`trazos.ts`). El SVG
 * y el lienzo solo lo pintan, cada parte de su color (`paleta.ts`). La piel es una sola y el cuerpo es el mismo para todos. El nombre
 * solo evita un pelo que confunda (`genero.ts`). No mira quién más está en la lista ni qué salió.
 */

import { VESTIDOR, type Clave } from "./clave";
import { elegir } from "./motor";
import { paleta, paletaDeCuerpoEntero, TINTA } from "./paleta";
import { AIRE, enPasos, type Gesto, type Nivel, type Pose } from "./poses";
import { semilla } from "./semilla";
import { HUECO, HUECO_ORO, mezclar, type Tonos } from "./tonos";
import { dibujar, dibujarHueco, MEDIA, SOMBRA, type Dibujo, type Rasgos } from "./trazos";

export { elegir, PIEZAS, type Eleccion } from "./motor";
export { EN_ALTO, LUGAR, TROFEO, type Gesto, type Lugar, type Nivel, type Pose } from "./poses";

/** Alguien, ya sin su nombre: lo que hace falta para dibujarlo y sus colores, los de siempre y los de quien ganó. */
export interface Persona extends Rasgos { readonly colores: readonly [siempre: readonly string[], oro: readonly string[]] }
/** Una figura lista para pintar. Sin persona es el hueco neutro. */
export interface Grilla extends Dibujo { readonly persona: Persona | null; readonly nivel: Nivel; readonly momento?: Momento }

/** Las medidas de cada tamaño, en celdas. */
export const MEDIDAS: Readonly<Record<Nivel, { readonly ancho: number; readonly alto: number }>> = { chico: { ancho: 16, alto: 18 }, grande: { ancho: 48, alto: 54 } };
/** El lado del cuadrado donde entra, en celdas. Los dos tamaños dejan el mismo aire: pasar de uno al otro no mueve la figura. */
export const LADO: Readonly<Record<Nivel, number>> = { chico: 20, grande: 60 };
/** El de una pose, que necesita lugar para los brazos y para lo que sostienen. La celda queda más chica en el mismo cuadrado. */
export const LADO_DE_POSE: Readonly<Record<Nivel, number>> = { chico: 36, grande: 94 };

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

/** El lado del cuadrado donde cada celda mide uno: quieta ocupa el lugar de su retrato, y en una pose entra justo su marco, con un poco de aire arriba. */
export const altoConBorde = (nivel: Nivel, momento?: Momento): number => (poseDe(momento) ? medidas(nivel, momento).alto + 1 : LADO[nivel]);

/** Qué dibujo va en un cuadro de tantos píxeles: el grande recién cuando cada una de sus celdas mide dos píxeles enteros. */
export const nivelPara = (lado: number, momento?: Momento): Nivel => (lado >= 2 * altoConBorde("grande", momento) ? "grande" : "chico");

/** Con qué se pinta un momento: quien gana va en dorado, y sin eso no hay resplandor. */
export const tonosDe = (tonos: Tonos, momento?: Momento): Tonos => {
  const gana = poseDe(momento)?.brillo;
  return { ...tonos, oro: gana || tonos.oro, brillo: gana ? tonos.brillo : undefined };
};

/** Lo que hace falta de alguien para dibujarlo. El paso es el mismo que mueve a su muñeco. */
export function personaDe(clave: Clave): Persona {
  const p = elegir(clave), suyos = (oro: boolean): string[] => [...paleta(clave, p, oro), ...paletaDeCuerpoEntero(clave, oro)];
  return { p, paso: semilla(`paso ${clave}`) % 997, colores: [VESTIDOR.viste(suyos(false), clave), suyos(true)] };
}

/** La figura de alguien en un momento. Sin nadie, el hueco neutro: no tiene brazos, pero ocupa el mismo marco. */
export function figuraDe(persona: Persona | null, nivel: Nivel, momento?: Momento): Grilla {
  const pose = poseDe(momento), dibujo = persona ? dibujar(persona, nivel, pose ? (pose.cara ?? "rie") : (momento as Exclude<Gesto, "gana"> | undefined), pose) : dibujarHueco(nivel, !!pose);
  return { ...dibujo, persona, nivel, momento };
}
/** La figura de una clave. Se llama así porque sus medidas van en celdas (`medidas`). */
export const grilla = (clave: Clave | null, nivel: Nivel, momento?: Momento): Grilla => figuraDe(clave === null ? null : personaDe(clave), nivel, momento);

/**
 * El color de un trazo. En el muñeco los colores salen un poco más apagados que en la paleta, por la luz de su lugar, y acá van igual:
 * así no cambian cuando llega su retrato. La línea, los ojos y lo blanco quedan como están.
 */
export function colorDe({ persona }: Grilla, tinta: number, oro?: boolean): string {
  if (!persona) return oro ? HUECO_ORO : HUECO;
  const van = persona.colores[oro ? 1 : 0], cual = tinta % SOMBRA, c = van[cual] as string, piel = mezclar(van[TINTA.piel] as string, van[TINTA.pielSombra] as string, 0.55);
  if (cual === TINTA.tinta || cual === TINTA.blanco) return c;
  const suyo = cual === TINTA.piel ? piel : cual === TINTA.rubor ? mezclar(c, piel, 0.3) : mezclar(c, "#70635a", oro ? 0 : cual === TINTA.pelo || cual === TINTA.peloSombra ? 0.16 : 0.08);
  return tinta < SOMBRA ? suyo : mezclar(suyo, oro ? "#a8480a" : cual === TINTA.piel ? "#9a4a3c" : "#4a1f4a", tinta < MEDIA ? 0.27 : 0.13);
}
