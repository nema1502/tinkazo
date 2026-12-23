import type { Clave } from "../../personajes/clave";
import { colorDePersona } from "../../personajes/color";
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

/** Un cuadro de esquinas redondeadas con el color de alguien en claro, el mismo de su figura. */
function sobreSuColor(clave: Clave | null, lado: number, donde: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const c = donde.getContext("2d");
  if (!c) return null;
  donde.width = donde.height = lado;
  c.fillStyle = fondoDelRetrato(clave);
  c.beginPath();
  redondo(c, 0, 0, lado, lado, lado * 0.2);
  c.fill();
  c.clip();
  return c;
}

/**
 * Alguien sin su retrato en un juego en 3D: el contorno de un muñeco, liso y en su color. Ahí su muñeco está a la vista, y al lado la
 * figura de cuadritos parecía otra persona. Va sin fondo, para el rótulo, o `conFondo`, para donde el juego dibuja su cara.
 */
export function contornoDe(clave: Clave | null, lado: number, conFondo: boolean, lienzo = document.createElement("canvas")): HTMLCanvasElement | null {
  if (!conFondo) lienzo.width = lienzo.height = lado;
  const c = conFondo ? sobreSuColor(clave, lado, lienzo) : lienzo.getContext("2d");
  if (!c) return null;
  c.fillStyle = colorDePersona(clave);
  c.beginPath();
  c.arc(lado * 0.5, lado * 0.42, lado * 0.27, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  redondo(c, lado * 0.2, lado * 0.75, lado * 0.6, lado * 0.45, lado * 0.2);
  c.fill();
  return lienzo;
}

/** El muñeco de alguien sobre su color en claro. Con `lienzo`, en ese. Sin su retrato hecho, `null`. */
export function munecoEnSuColor(clave: Clave | null, lado: number, lienzo?: HTMLCanvasElement, r = retratoListo(clave)): HTMLCanvasElement | null {
  const donde = r && (lienzo ?? document.createElement("canvas")), c = donde && sobreSuColor(clave, lado, donde);
  if (!r || !donde || !c) return null;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  // Un poco más grande que el cuadro: lo que importa es la cara, y los hombros llegan al borde.
  c.drawImage(r, -0.08 * lado, 0, 1.16 * lado, 1.16 * lado);
  return donde;
}
