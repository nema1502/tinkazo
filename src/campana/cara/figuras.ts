/**
 * Las personas dibujadas de las páginas de quien participa: una por lienzo, con sus cuadros uno encima del otro para que la hoja los
 * alterne. Se pintan y no se escriben como HTML, así que nada de lo que venga en un nombre llega a la página.
 */
import type { Clave } from "../../personajes/clave";
import { clave } from "../../personajes/clave";
import { grilla, type Grilla, type Momento, type Nivel } from "../../personajes/figuras";
import { pintarFigura } from "../../personajes/lienzo";
import { TONOS, TONOS_GANA, type Tonos } from "../../personajes/tonos";

/** Si la página está de noche. Con el tema forzado manda ese, como en la hoja. */
export function deNoche(): boolean {
  const { theme } = document.documentElement.dataset;
  return theme ? theme === "dark" : typeof matchMedia === "function" && !!matchMedia("(prefers-color-scheme: dark)")?.matches;
}

/** Con qué se pinta alguien: en amarillo solo quien ganó. */
export const tonosDe = (gana: boolean): Tonos => (gana ? TONOS_GANA : TONOS)[deNoche() ? "oscuro" : "claro"];

/** Una figura en un lienzo. `celda` es cuántos píxeles mide cada cuadrito: con dos o más se ve nítida en cualquier celular. */
function lienzo(g: Grilla, nivel: Nivel, tonos: Tonos): HTMLCanvasElement {
  const el = document.createElement("canvas"), alto = g.length + 1, celda = nivel === "grande" ? 8 : 6;
  // El contorno sale media celda en la chica y una en la grande: entra en la celda de más de cada costado.
  el.width = ((g[0]?.length ?? 0) + 2) * celda;
  el.height = alto * celda;
  const c = el.getContext("2d");
  if (c) pintarFigura(c, g, (el.width - el.height) / 2, 0, el.height, tonos);
  return el;
}

/** Los dibujos de alguien, uno por cuadro. Es lo único que se guarda de una persona: nunca su nombre. */
export type Cuadros = readonly Grilla[];

export const cuadrosDe = (quien: Clave | null, nivel: Nivel, ...momentos: (Momento | undefined)[]): Cuadros => momentos.map((m) => grilla(quien, nivel, m));

/** Alguien en la página: sus cuadros apilados, el primero siempre a la vista. */
export function persona(cuadros: Cuadros, nivel: Nivel, clase: string, tonos: Tonos = tonosDe(false)): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = `cara-p ${clase}`;
  el.append(...cuadros.map((g) => lienzo(g, nivel, tonos)));
  return el;
}

/** La gente que ya está, sin decir quién es nadie: son figuras de adorno, tantas como personas hay, hasta donde entran. */
const NOMBRES_DE_ADORNO = ["Nora", "Beto", "Rosa Lima", "Hugo", "Ana Sol", "Teo", "Marta Paz", "Raul", "Ines", "Omar", "Luz", "Dino"];
export const ADORNOS = NOMBRES_DE_ADORNO.length;
export const adorno = (n: number, tonos?: Tonos): HTMLSpanElement => persona(cuadrosDe(clave(NOMBRES_DE_ADORNO[n % ADORNOS]), "chico", undefined), "chico", "cara-otra", tonos);
