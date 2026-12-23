/**
 * La llama que acompaña: la llama lanuda de la carrera, en cinco poses. Va en las páginas, en el blog y en las ventanas largas. No es el logo:
 * el logo es la silueta, sin cara, y está aparte (`docs/marca.md`).
 *
 * Sale como texto y no toca el DOM, así la usan también las páginas que se escriben al armar. El lugar está reservado desde el principio:
 * mientras la imagen no llegó, o si no llega, se ve su silueta. Va escondida para el lector de pantalla, porque lo que pasa está escrito al lado.
 *
 * Lo que se mueve es `.ll-cuerpo`, con la hoja de cada lugar y solo con `transform`. La sombra queda quieta en el piso.
 */
import { HUELLA, SILUETAS, SOMBRAS } from "./llama-lanuda-datos";

/** Saluda al empezar, anima a tocar algo, espera mientras trabaja otro, festeja al terminar y se preocupa si algo no salió. */
export const POSES = ["saluda", "anima", "espera", "festeja", "preocupa"] as const;
export type PoseDeLlama = (typeof POSES)[number];

/** `chica` alcanza hasta unos 100 píxeles; de ahí para arriba va `grande`. */
export type TamanoDeLlama = "chica" | "grande";

export const imagenDeLlama = (pose: PoseDeLlama, tamano: TamanoDeLlama): string => `/llama/${pose}${tamano === "chica" ? "-chica" : ""}.webp?v=${HUELLA}`;

/** Una mancha blanda: óvalos apenas pintados, cada vez más chicos. Un degradado pediría un nombre único por dibujo. */
const CAPAS = [1, 0.9, 0.79, 0.67, 0.54, 0.4];
function sombra(pose: PoseDeLlama): string {
  const [x, y, ancho, alto, cuanto] = SOMBRAS[pose];
  const uno = (v: number): number => Math.round(v * 10) / 10;
  return `<g class="ll-sombra" fill="#2a1840" fill-opacity="${uno(cuanto * 10) / 100}">${CAPAS.map((k) => `<ellipse cx="${x}" cy="${y}" rx="${uno(ancho * k)}" ry="${uno(alto * k)}"/>`).join("")}</g>`;
}

/** El color de la silueta y el de su borde, que la separa del fondo claro y del oscuro. Los mismos de las hojas que la llevan escrita. */
const LANA = "#ecdfcb", BORDE = "#8f7a5f";

export function svgDeLlama(pose: PoseDeLlama, tamano: TamanoDeLlama): string {
  return (
    `<svg class="llg-svg" viewBox="0 0 64 64" data-pose="${pose}" aria-hidden="true" focusable="false">${sombra(pose)}` +
    `<g class="ll-cuerpo"><path transform="scale(.5)" fill="${LANA}" fill-rule="evenodd" stroke="${BORDE}" stroke-width="2" stroke-linejoin="round" d="${SILUETAS[pose]}"/>` +
    `<image href="${imagenDeLlama(pose, tamano)}" width="64" height="64"/></g></svg>`
  );
}
