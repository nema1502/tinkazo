/**
 * Las personas dibujadas de las páginas de quien participa: una por lienzo, con sus cuadros uno encima del otro para que la hoja los
 * alterne. Se pintan y no se escriben como HTML, así que nada de lo que venga en un nombre llega a la página.
 */
import type { Clave } from "../../personajes/clave";
import { clave } from "../../personajes/clave";
import { figuraDe, LADO, medidas, personaDe, type Grilla, type Momento, type Nivel, type Persona } from "../../personajes/figuras";
import { pintarFigura } from "../../personajes/lienzo";
import { TONOS, TONOS_GANA, type Tonos } from "../../personajes/tonos";

/** Si la página está de noche. Con el tema forzado manda ese, como en la hoja. */
export function deNoche(): boolean {
  const { theme } = document.documentElement.dataset;
  return theme ? theme === "dark" : typeof matchMedia === "function" && !!matchMedia("(prefers-color-scheme: dark)")?.matches;
}

/** Con qué se pinta alguien: en amarillo solo quien ganó. */
export const tonosDe = (gana: boolean): Tonos => (gana ? TONOS_GANA : TONOS)[deNoche() ? "oscuro" : "claro"];

/** Una figura en un lienzo, con los puntos que hacen falta para verse nítida en cualquier celular. */
function lienzo(g: Grilla, tonos: Tonos): HTMLCanvasElement {
  // Quieta, el ala del sombrero llega a los costados: su lienzo es tan ancho como alto.
  const el = document.createElement("canvas"), { ancho, alto } = medidas(g.nivel, g.momento), celda = g.nivel === "grande" ? 8 : 6;
  el.width = Math.max(ancho + 2, LADO[g.nivel]) * celda;
  el.height = (alto + 1) * celda;
  const c = el.getContext("2d");
  if (c) pintarFigura(c, g, (el.width - el.height) / 2, 0, el.height, tonos);
  return el;
}

/** Los dibujos de alguien, uno por cuadro. */
export type Cuadros = readonly Grilla[];

export const cuadrosDe = (quien: Persona | null, nivel: Nivel, ...momentos: (Momento | undefined)[]): Cuadros => momentos.map((m) => figuraDe(quien, nivel, m));
/** Quién es una clave. Sin nombre es el hueco neutro, que no se confunde con nadie. */
export const quienEs = (de: Clave | null): Persona | null => (de === null ? null : personaDe(de));

/** Alguien en la página: sus cuadros apilados, el primero siempre a la vista. */
export function persona(cuadros: Cuadros, clase: string, tonos: Tonos = tonosDe(false)): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = `cara-p ${clase}`;
  el.append(...cuadros.map((g) => lienzo(g, tonos)));
  return el;
}

/** La gente que ya está, sin decir quién es nadie: son figuras de adorno, tantas como personas hay, hasta donde entran. */
const NOMBRES_DE_ADORNO = ["Nora", "Beto", "Rosa Lima", "Hugo", "Ana Sol", "Teo", "Marta Paz", "Raul", "Ines", "Omar", "Luz", "Dino"];
export const ADORNOS = NOMBRES_DE_ADORNO.length;
export const adorno = (n: number, tonos?: Tonos): HTMLSpanElement => persona(cuadrosDe(quienEs(clave(NOMBRES_DE_ADORNO[n % ADORNOS])), "chico", undefined), "cara-otra", tonos);
