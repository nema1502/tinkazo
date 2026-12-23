/**
 * Los dibujos de la espera animada (#626), con su hoja de estilos. Este archivo se baja aparte (`index.ts`) y solo
 * cuando hay una versión elegida: la página de siempre no lo trae.
 *
 * Son marcado fijo, armado una vez: lo que se mueve lo mueve la hoja de estilos, con `transform` y `opacity`. Nada sale
 * al azar: lo que cambia de una pieza a otra (el retraso, el lugar de una chispa) sale de su índice.
 *
 * - `tejido`: una franja de aguayo que se teje hilo por hilo, con la lanzadera adelante. En Ya casi se completa y la
 *   recorre un brillo.
 * - `llama`: la llama lanuda trotando en su lugar sobre un piso que corre. En Ya casi salta de alegría.
 * - `senal`: anillos de luz que bajan hacia una estrella. En Ya casi se aceleran, se juntan y hay un destello.
 */

import "./espera-viva.css";
import "../imagen-caida";
import { imagenDeLlama, svgDeLlama } from "../llama-lanuda";
import type { LugarDeEspera } from "./index";
import { esperaElegida, type VersionDeEspera } from "./eleccion";

/** Cuántos hilos tiene la franja del aguayo. */
export const HILOS = 16;

/** Dónde brillan las chispas de la señal, en porcentaje de la escena: fijas, para que se vea igual cada vez. */
const CHISPAS: ReadonlyArray<readonly [number, number]> = [
  [14, 30],
  [84, 22],
  [26, 74],
  [72, 70],
  [6, 58],
  [94, 52],
];

const veces = (n: number, pieza: (i: number) => string): string => Array.from({ length: n }, (_, i) => pieza(i)).join("");

/* ---------------------------------------------------------------- el aguayo */

const tejido = (): string =>
  `<span class="ea-tejido">` +
  `<span class="ea-telar">${veces(HILOS, (i) => `<i style="--i:${i}"><b></b></i>`)}</span>` +
  `<span class="ea-lanzadera"></span>` +
  `<span class="ea-luz"></span>` +
  `</span>`;

/* ---------------------------------------------------------------- la llama */

// Van las grandes: debajo de la frase de la pantalla grande la llama mide más de 100 píxeles. Se piden junto con este archivo, que se adelanta al abrir la herramienta: en la espera ya están, y nadie ve la silueta.
if (typeof Image === "function" && esperaElegida() === "llama") for (const pose of ["anima", "festeja"] as const) new Image().src = imagenDeLlama(pose, "grande");

const llama = (): string =>
  `<span class="ea-llama">` +
  `<span class="ea-piso"><i></i></span>` +
  `<span class="ea-polvo">${veces(3, (i) => `<i style="--i:${i}"></i>`)}</span>` +
  `<span class="ea-trota">${svgDeLlama("anima", "grande")}</span>` +
  `<span class="ea-salta">${svgDeLlama("festeja", "grande")}</span>` +
  `</span>`;

/* ---------------------------------------------------------------- la señal */

/** La estrella de cinco puntas, con su sombra dura de tinta. */
const PUNTAS = "50,4 61.8,36.2 96,38.2 69,60 78.2,94 50,75 21.8,94 31,60 4,38.2 38.2,36.2";
const ESTRELLA =
  `<svg class="ea-estrella-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">` +
  `<polygon points="${PUNTAS}" transform="translate(5 5)" style="fill:var(--ink,#191919)"/>` +
  `<polygon points="${PUNTAS}" style="fill:var(--yellow,#ffc629);stroke:var(--ink,#191919);stroke-width:6;stroke-linejoin:round"/>` +
  `</svg>`;

const senal = (): string =>
  `<span class="ea-senal">` +
  `<span class="ea-halo"></span>` +
  `<span class="ea-chispas">${CHISPAS.map(([x, y], i) => `<i style="--x:${x}%;--y:${y}%;--i:${i}"></i>`).join("")}</span>` +
  `<span class="ea-aros">${veces(3, (i) => `<i style="--i:${i}"></i>`)}</span>` +
  `<span class="ea-destello"></span>` +
  `<span class="ea-estrella">${ESTRELLA}</span>` +
  `</span>`;

/* ---------------------------------------------------------------- el armado */

/** Las tres versiones de la primera tanda. El viaje y el micro van por su lado (`viaje/index.ts` y `micro/index.ts`). */
const ESCENAS: Readonly<Record<Exclude<VersionDeEspera, "viaje" | "micro">, () => string>> = { tejido, llama, senal };

/**
 * El marcado de adentro de la animación. En el botón lleva además un fondo que brilla detrás de la frase (y, en el
 * aguayo, la franja que se teje por abajo); la escena va antes de la frase.
 */
export function dibujo(version: VersionDeEspera, lugar: LugarDeEspera): string {
  const escena = (Object.prototype.hasOwnProperty.call(ESCENAS, version) ? ESCENAS[version as keyof typeof ESCENAS] : tejido)();
  if (lugar !== "boton") return `<span class="ea-escena">${escena}</span>`;
  // En el botón el aguayo va de fondo, a todo lo ancho: la escena queda vacía para no correr la frase.
  if (version === "tejido") return `<span class="ea-fondo"><span class="ea-brillo"></span>${escena}</span><span class="ea-escena"></span>`;
  return `<span class="ea-fondo"><span class="ea-brillo"></span></span><span class="ea-escena">${escena}</span>`;
}
