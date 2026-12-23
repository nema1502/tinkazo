import { colorDePersona, COLORES } from "../../personajes/color";
import type { Clave } from "../../personajes/clave";
import { lienzoDeFigura } from "../../personajes/lienzo";
import { mezclar, TONOS } from "../../personajes/tonos";
import { modesVisible } from "../../modos/bandera";
import { contar, nombreDePersona } from "../../participaciones";
import { clavesDeLaGente } from "../mundo/claves";
import { redondo } from "./redondo";

/**
 * Quién es quién en el show (#773): el personaje de cada nombre de la lista, el mismo que tenía parado en el mundo mientras se
 * armaba el sorteo. Con varias participaciones, una persona tiene un solo personaje.
 *
 * Lo arma la lista entera y en su orden, así que no dice nada de quién gana.
 */
export interface Gentio {
  /** La persona de una línea, sin el número de cada vez. */
  persona(nombre: string): string;
  clave(nombre: string): Clave | null;
  /** ¿Está en esta lista? */
  tiene(nombre: string): boolean;
  /** Una por persona, en el orden de la lista. */
  readonly todos: readonly { readonly nombre: string; readonly clave: Clave | null }[];
}

export function crearGentio(nombres: readonly string[], porPersona = modesVisible()): Gentio {
  const varias = porPersona && contar(nombres, true).personas !== nombres.length;
  const persona = (n: string): string => (varias ? nombreDePersona(n) : n);
  const unicos = [...new Set(nombres.map(persona))], claves = clavesDeLaGente(unicos);
  const de = new Map(unicos.map((n, i) => [n, claves[i] ?? null]));
  return {
    persona,
    clave: (n) => de.get(persona(n)) ?? de.get(n) ?? null,
    tiene: (n) => de.has(persona(n)) || de.has(n),
    todos: unicos.map((nombre, i) => ({ nombre, clave: claves[i] ?? null })),
  };
}

/** Lo que hay que esperar por celda para que la figura llene el cuadro sin quedar borrosa. */
const CELDAS = 19;

/** La figura sola, para el rótulo. */
export const figuraDe = (clave: Clave | null, lado: number): HTMLCanvasElement =>
  lienzoDeFigura(clave, Math.max(1, Math.round(lado / CELDAS)) * CELDAS, { nivel: "chico", tonos: TONOS.oscuro });

/** Su color, muy claro: lejos de la piel, del pelo y de su ropa, que es del mismo color. El naranja se aclara más que los otros, porque a medio camino es la piel, y el morado menos, para no parecerse al rosa. */
export function fondoDelRetrato(clave: Clave | null): string {
  const color = colorDePersona(clave);
  return mezclar(color, "#ffffff", [0.7, 0.8, 0.7, 0.6][COLORES.indexOf(color)] ?? 0.7);
}

/**
 * La figura sobre su color en claro, para que su ropa no se pierda en él, para donde el juego dibuja la cara de alguien: un gajo, una
 * flor, un caramelo. Nunca en amarillo. Con `lienzo`, la pinta en ese y no crea otro: la rueda tiene uno solo para todos sus gajos.
 */
export function retratoDe(clave: Clave | null, lado: number, lienzo: HTMLCanvasElement = document.createElement("canvas")): HTMLCanvasElement | null {
  const c = lienzo.getContext("2d");
  if (!c) return null;
  lienzo.width = lienzo.height = lado;
  c.fillStyle = fondoDelRetrato(clave);
  c.beginPath();
  redondo(c, 0, 0, lado, lado, lado * 0.2);
  c.fill();
  // Un poco más grande que el cuadro y corrida: lo que importa es la cara, y los hombros llegan al borde.
  c.clip();
  c.imageSmoothingEnabled = false;
  const figura = lienzoDeFigura(clave, CELDAS * 8, { nivel: "chico", tonos: TONOS.claro }), grande = lado * 1.16;
  c.drawImage(figura, (lado - grande) / 2, lado - grande * 0.98, grande, grande);
  return lienzo;
}
