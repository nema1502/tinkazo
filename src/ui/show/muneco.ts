import type { Clave } from "../../personajes/clave";
import { retratoListo } from "../../personajes/retrato";
import { fondoDelRetrato } from "./gentio";
import { redondo } from "./redondo";

/**
 * Los muñecos dentro de un juego (#773): la cara al lado de cada nombre, la de cada gajo y la del cartel de quien ganó son el retrato
 * del mismo muñeco que se ve jugando. Usan los que la herramienta ya hizo con toda la lista: con un juego a la vista no se pide
 * ninguno, porque los cuadros son suyos y pedir uno solo diría quién ganó.
 */

/** ¿Tienen todos el suyo? Si a alguien le falta, van todos con su figura y nadie se destaca por ser distinto. */
export function vanLosMunecos(claves: readonly (Clave | null)[]): boolean {
  const con = claves.filter((k) => k !== null);
  return con.length > 0 && con.every((k) => retratoListo(k) !== null);
}

/** El muñeco de alguien sobre su color en claro, el mismo de su figura. Con `lienzo`, en ese. Sin su retrato hecho, `null`. */
export function munecoEnSuColor(clave: Clave | null, lado: number, lienzo?: HTMLCanvasElement): HTMLCanvasElement | null {
  const r = retratoListo(clave), donde = r && (lienzo ?? document.createElement("canvas")), c = donde && donde.getContext("2d");
  if (!r || !donde || !c) return null;
  donde.width = donde.height = lado;
  c.fillStyle = fondoDelRetrato(clave);
  c.beginPath();
  redondo(c, 0, 0, lado, lado, lado * 0.2);
  c.fill();
  c.clip();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  // Un poco más grande que el cuadro: lo que importa es la cara, y los hombros llegan al borde.
  c.drawImage(r, -0.08 * lado, 0, 1.16 * lado, 1.16 * lado);
  return donde;
}
