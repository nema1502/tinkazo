/**
 * La figura pintada en un lienzo, para los juegos y la foto. Es el único archivo del módulo que toca el DOM.
 *
 * Se pinta a mano y no con una imagen hecha del SVG, porque una imagen se decodifica cuando el navegador quiere y los primeros
 * cuadros saldrían sin figura. Cada celda mide una cantidad entera de píxeles, así que nunca queda borrosa ni con rayas entre
 * celdas: en un cuadro que no es múltiplo justo, sobra aire y no nitidez.
 */

import type { Clave } from "./clave";
import { altoConBorde, grilla, MEDIDAS, nivelPara, rectangulos, type Gesto, type Grilla, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { TONOS, type Tonos } from "./tonos";

/**
 * Pinta una figura en el cuadrado de lado `lado` que empieza en `x, y`, centrada y apoyada abajo, sin fondo. Devuelve cuántos
 * píxeles mide cada celda, o 0 si el cuadrado es tan chico que no entra ni a un píxel por celda: ahí no pinta nada.
 *
 * Las medidas van en píxeles del lienzo. Si el lienzo tiene una escala puesta, conviene `lienzoDeFigura`, que no la hereda.
 */
export function pintarFigura(c: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">, g: Grilla, x: number, y: number, lado: number, tonos: Tonos = TONOS.oscuro): number {
  const ancho = g[0]?.length ?? 0, nivel: Nivel = ancho === MEDIDAS.grande.ancho ? "grande" : "chico";
  const celda = Math.floor(lado / altoConBorde(nivel));
  if (celda < 1) return 0;
  const base = Math.round(y + lado), x0 = Math.round(x + (lado - ancho * celda) / 2), y0 = base - g.length * celda;
  // El contorno mide una celda en la grande y media en la chica. Abajo no va: la figura está apoyada.
  const borde = nivel === "grande" ? celda : Math.ceil(celda / 2);
  c.fillStyle = tonos.borde;
  for (const [i, j, w, h] of rectangulos(g, Boolean)) {
    const arriba = y0 + j * celda - borde;
    c.fillRect(x0 + i * celda - borde, arriba, w * celda + 2 * borde, Math.min(base, y0 + (j + h) * celda + borde) - arriba);
  }
  for (const [valor, color] of [[1, tonos.principal], [3, tonos.medio], [2, tonos.detalle]] as const) {
    c.fillStyle = color;
    for (const [i, j, w, h] of rectangulos(g, (v) => v === valor)) c.fillRect(x0 + i * celda, y0 + j * celda, w * celda, h * celda);
  }
  return celda;
}

/** Lo ya pintado, en bytes: unos mil lienzos de 64 píxeles. Lo que se suelta se vuelve a pintar si hace falta. */
export const LIENZOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement>(16 * 1024 * 1024);

export interface OpcionesDeLienzo {
  /** Sin decirlo, el que corresponde al lado. */
  readonly nivel?: Nivel;
  readonly gesto?: Gesto;
  readonly tonos?: Tonos;
}

/**
 * Un lienzo cuadrado y transparente con la figura, para copiarlo en otro o usarlo de textura. El mismo pedido devuelve el mismo
 * lienzo, así que no se pinta encima ni se cuelga de la página en dos lugares.
 */
export function lienzoDeFigura(clave: Clave | null, lado: number, { nivel, gesto, tonos = TONOS.oscuro }: OpcionesDeLienzo = {}): HTMLCanvasElement {
  const px = Math.max(1, Math.round(lado)), cual = nivel ?? nivelPara(px);
  const llave = [cual, gesto, px, tonos.principal, tonos.medio, tonos.detalle, tonos.borde, clave].join("|");
  return LIENZOS.pedir(llave, () => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = px;
    const c = lienzo.getContext("2d");
    if (c) pintarFigura(c, grilla(clave, cual, gesto), 0, 0, px, tonos);
    return lienzo;
  }, () => px * px * 4);
}
