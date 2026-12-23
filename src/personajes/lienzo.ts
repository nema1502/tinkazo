/**
 * La figura pintada en un lienzo, para los juegos y la foto. Es el único archivo del módulo que toca el DOM.
 *
 * Se pinta a mano y no con una imagen hecha del SVG, porque una imagen se decodifica cuando el navegador quiere y los primeros
 * cuadros saldrían sin figura. Cada celda mide una cantidad entera de píxeles, así que nunca queda borrosa ni con rayas entre
 * celdas: en un cuadro que no es múltiplo justo, sobra aire y no nitidez.
 */

import type { Clave } from "./clave";
import { colores, grilla, llaveDe, LUGAR, medidas, nivelPara, rectangulos, tonosDe, type Grilla, type Lugar, type Momento, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { lejos, TONOS, type Tonos } from "./tonos";

/** Dónde cae una grilla de `ancho` por `alto` celdas en un cuadrado de `lado` píxeles: centrada y apoyada abajo. */
function encuadre(ancho: number, alto: number, x: number, y: number, lado: number): { celda: number; x0: number; y0: number; base: number } {
  const celda = Math.floor(lado / (alto + 1)), base = Math.round(y + lado);
  return { celda, x0: Math.round(x + (lado - ancho * celda) / 2), y0: base - alto * celda, base };
}

/** El color de cada celda, ya perdido en el aire si está lejos. */
export const coloresEnLienzo = (g: Grilla, tonos: Tonos): string[][] => colores(g, tonos).map((fila) => fila.map((c) => c && lejos(c, tonos)));

/**
 * Pinta una figura en el cuadrado de lado `lado` que empieza en `x, y`, centrada y apoyada abajo, sin fondo. Devuelve cuántos
 * píxeles mide cada celda, o 0 si el cuadrado es tan chico que no entra ni a un píxel por celda: ahí no pinta nada.
 *
 * Las medidas van en píxeles del lienzo. Si el lienzo tiene una escala puesta, conviene `lienzoDeFigura`, que no la hereda.
 */
export function pintarFigura(c: Pick<CanvasRenderingContext2D, "fillStyle" | "fillRect">, g: Grilla, x: number, y: number, lado: number, tonos: Tonos = TONOS.oscuro): number {
  const ancho = g[0]?.length ?? 0, { celda, x0, y0, base } = encuadre(ancho, g.length, x, y, lado);
  if (celda < 1) return 0;
  const pinta = coloresEnLienzo(g, tonos), silueta = rectangulos(pinta), grande = ancho >= medidas("grande").ancho;
  // El contorno mide una celda en la grande y media en la chica, y el resplandor, dos y cuatro veces eso. Abajo no van: la figura está apoyada.
  const alrededor = (color: string, veces: number): void => {
    const borde = grande ? veces * celda : Math.ceil((veces * celda) / 2);
    c.fillStyle = color;
    for (const [i, j, w, h] of silueta) {
      const arriba = y0 + j * celda - borde;
      c.fillRect(x0 + i * celda - borde, arriba, w * celda + 2 * borde, Math.min(base, y0 + (j + h) * celda + borde) - arriba);
    }
  };
  tonos.brillo?.forEach((color, i) => alrededor(color, 4 - 2 * i));
  alrededor(lejos(tonos.borde, tonos), 1);
  for (const color of new Set(pinta.flat())) if (color) {
    c.fillStyle = color;
    for (const [i, j, w, h] of rectangulos(pinta, color)) c.fillRect(x0 + i * celda, y0 + j * celda, w * celda, h * celda);
  }
  return celda;
}

/** El lugar entre las manos de quien gana, en los píxeles del cuadrado donde se pintó. */
export function lugarEnLienzo(nivel: Nivel, x: number, y: number, lado: number): Lugar {
  const { ancho, alto } = medidas(nivel, "gana"), { celda, x0, y0 } = encuadre(ancho, alto, x, y, lado), lugar = LUGAR[nivel];
  return { x: x0 + lugar.x * celda, y: y0 + lugar.y * celda, lado: lugar.lado * celda };
}

/** Lo ya pintado, en bytes: unos mil lienzos de 64 píxeles. Lo que se suelta se vuelve a pintar si hace falta. */
export const LIENZOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement>(16 * 1024 * 1024);

export interface OpcionesDeLienzo {
  /** Sin decirlo, el que corresponde al lado. */
  readonly nivel?: Nivel;
  readonly gesto?: Momento;
  readonly tonos?: Tonos;
}

/**
 * Un lienzo cuadrado y transparente con la figura, para copiarlo en otro o usarlo de textura. El mismo pedido devuelve el mismo
 * lienzo, así que no se pinta encima ni se cuelga de la página en dos lugares.
 */
export function lienzoDeFigura(clave: Clave | null, lado: number, { nivel, gesto, tonos = TONOS.oscuro }: OpcionesDeLienzo = {}): HTMLCanvasElement {
  const px = Math.max(1, Math.round(lado)), cual = nivel ?? nivelPara(px, gesto);
  return LIENZOS.pedir(px + llaveDe(clave, cual, gesto, tonos), () => {
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = px;
    const c = lienzo.getContext("2d");
    if (c) pintarFigura(c, grilla(clave, cual, gesto), 0, 0, px, tonosDe(tonos, gesto));
    return lienzo;
  }, () => px * px * 4);
}
