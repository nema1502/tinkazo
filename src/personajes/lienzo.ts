/**
 * La figura pintada en un lienzo, para los juegos y la foto. Es el único archivo del módulo que toca el DOM.
 *
 * Se pinta a mano y no con una imagen hecha del SVG, porque una imagen se decodifica cuando el navegador quiere y los primeros
 * cuadros saldrían sin figura. Son las mismas curvas del SVG, así que se ve nítida en cualquier tamaño.
 */

import type { Clave } from "./clave";
import { altoConBorde, colorDe, grilla, LADO, LADO_DE_POSE, llaveDe, LUGAR, medidas, nivelPara, poseDe, tonosDe, type Grilla, type Lugar, type Momento, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { lejos, TONOS, type Tonos } from "./tonos";

type Lienzo = Pick<CanvasRenderingContext2D, "beginPath" | "clip" | "fill" | "fillStyle" | "globalAlpha" | "lineCap" | "lineJoin" | "lineWidth" | "rect" | "restore" | "save" | "scale" | "stroke" | "strokeStyle" | "translate">;

/** Cuánto mide una celda en un cuadrado de `lado` píxeles. */
const celdaEn = (lado: number, nivel: Nivel, momento?: Momento): number => lado / altoConBorde(nivel, momento);

/**
 * Pinta una figura en el cuadrado de lado `lado` que empieza en `x, y`, centrada y apoyada abajo, sin fondo. Devuelve cuántos píxeles mide
 * cada celda. Las medidas van en píxeles del lienzo. Si el lienzo tiene una escala puesta, conviene `lienzoDeFigura`, que no la hereda.
 */
export function pintarFigura(c: Lienzo, g: Grilla, x: number, y: number, lado: number, tonos: Tonos = TONOS.oscuro): number {
  const celda = celdaEn(lado, g.nivel, g.momento), mide = celda * (poseDe(g.momento) ? LADO_DE_POSE : LADO)[g.nivel], k = mide / g.lado;
  // Sin las curvas del navegador (una prueba, un programa) no hay con qué pintar.
  if (typeof Path2D !== "function" || k <= 0) return celda;
  const pinta = (d: string, color: string, ancho = 0, llena = !ancho): void => {
    const p = new Path2D(d);
    if (llena) { c.fillStyle = color; c.fill(p); }
    if (ancho) { c.strokeStyle = color; c.lineWidth = ancho; c.stroke(p); }
  };
  c.save();
  c.translate(x + (lado - mide) / 2, y + lado - mide);
  c.scale(k, k);
  // Está apoyada: de ahí para abajo no se ve nada.
  c.beginPath();
  c.rect(-g.lado, -g.lado, 3 * g.lado, 2 * g.lado);
  c.clip();
  c.lineCap = c.lineJoin = "round";
  tonos.brillo?.forEach((color, i) => { for (const { d, ancho } of g.bordes) pinta(d, color, ancho + g.lado * (0.085 - 0.045 * i), !ancho); });
  for (const { d, tinta, ancho, alfa = 1 } of g.trazos) {
    c.globalAlpha = alfa;
    pinta(d, lejos(colorDe(g, tinta, tonos.oro), tonos), ancho);
  }
  c.restore();
  return celda;
}

/** El lugar entre las manos de quien gana, en los píxeles del cuadrado donde se pintó. */
export function lugarEnLienzo(nivel: Nivel, x: number, y: number, lado: number): Lugar {
  const { ancho, alto } = medidas(nivel, "gana"), celda = celdaEn(lado, nivel, "gana"), lugar = LUGAR[nivel];
  return { x: x + (lado - ancho * celda) / 2 + lugar.x * celda, y: y + lado - alto * celda + lugar.y * celda, lado: lugar.lado * celda };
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
