/**
 * Con qué juego vio la sala cada premio, para que el video muestre ese mismo (#748). Queda solo en este navegador, sin ningún nombre:
 * la ronda, cuántas líneas tenía la lista y el juego. Un sorteo del que no se sabe va con el viaje en micro.
 */

import type { Game } from "../../state";

const CLAVE = "tinkazo.video.juegos";
/** Cuántos sorteos se recuerdan: los de unas cuantas noches. */
const TOPE = 80;
/** El show con todos los premios juntos. Los de a uno van por su lugar, contando desde cero. */
export const JUNTOS = "todos";

/** Por lugar (o `JUNTOS`), el juego. */
export type Jugado = Readonly<Record<string, Game>>;

const claveDe = (ronda: number, lineas: number): string => `${ronda}:${lineas}`;

function leer(): [string, Record<string, Game>][] {
  try {
    const todo: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(todo) ? (todo as [string, Record<string, Game>][]).filter((x) => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "object" && x[1] !== null) : [];
  } catch {
    return [];
  }
}

/** Anota el juego de un show. `lugar`: el suyo, contando desde uno, si los premios van de a uno. */
export function anotarLoJugado(ronda: number, lineas: number, juego: Game, lugar?: number): void {
  const clave = claveDe(ronda, lineas), todo = leer(), suyo = todo.find(([k]) => k === clave)?.[1] ?? {};
  const nuevo = [...todo.filter(([k]) => k !== clave), [clave, { ...suyo, [lugar === undefined ? JUNTOS : String(lugar - 1)]: juego }]].slice(-TOPE);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(nuevo));
  } catch {
    /* sin lugar donde guardarlo, ese video va en micro */
  }
}

export const loJugado = (ronda: number, lineas: number): Jugado => leer().find(([k]) => k === claveDe(ronda, lineas))?.[1] ?? {};
