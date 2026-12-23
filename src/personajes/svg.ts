/**
 * La figura como SVG, para la página. No toca el DOM: devuelve el texto, que también sirve del lado del servidor.
 *
 * Sale en un cuadrado transparente, centrada y apoyada abajo, así entra donde se espera una imagen tan ancha como alta. El nombre
 * no viaja adentro, y quien la usa lo escribe al lado: por eso va escondida para el lector de pantalla.
 */

import type { Clave } from "./clave";
import { colores, grilla, llaveDe, medidas, poseDe, rectangulos, tonosDe, type Grilla, type Momento, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { TONOS_DE_LA_PAGINA, type Tonos } from "./tonos";

/** El lado del cuadrado, en celdas. Los dos tamaños dejan el mismo aire: pasar de uno al otro no mueve la figura. */
export const LADO: Readonly<Record<Nivel, number>> = { chico: 20, grande: 60 };
/** El de una pose, que necesita lugar para los brazos y para lo que sostienen. La celda queda más chica en el mismo cuadrado. */
export const LADO_DE_POSE: Readonly<Record<Nivel, number>> = { chico: 36, grande: 94 };

/** Lo ya armado, en caracteres. Entran las 2.000 chicas de la lista más larga, o unas 900 grandes. */
export const SVGS = /* @__PURE__ */ crearMemoria<string>(4_000_000);

export function figuraSvg(clave: Clave | null, nivel: Nivel, momento?: Momento, tonos: Tonos = TONOS_DE_LA_PAGINA): string {
  return SVGS.pedir(llaveDe(clave, nivel, momento, tonos), () => pintar(grilla(clave, nivel, momento), nivel, tonosDe(tonos, momento), momento), (svg) => svg.length);
}

function pintar(g: Grilla, nivel: Nivel, tonos: Tonos, momento?: Momento): string {
  const { ancho, alto } = medidas(nivel, momento), lado = (poseDe(momento) ? LADO_DE_POSE : LADO)[nivel], pinta = colores(g, tonos);
  const trazo = (color?: string): string => rectangulos(pinta, color).map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}H${x}z`).join("");
  // El contorno y el resplandor van debajo y pisan también lo de adentro, así que la figura entera se pinta encima, con sus líneas.
  const silueta = trazo(), grosor = nivel === "grande" ? 2 : 1;
  const alrededor = (color: string, veces: number, adentro = "none", mas = ""): string => `<path d="${silueta}" fill="${adentro}" stroke="${color}" stroke-width="${veces * grosor}"${mas}/>`;
  const partes = [...new Set(pinta.flat())].filter(Boolean).map((color) => `<path d="${trazo(color)}" fill="${color}"/>`).join("");
  return `<svg class="fig" xmlns="http://www.w3.org/2000/svg" viewBox="${(ancho - lado) / 2} ${alto - lado} ${lado} ${lado}" shape-rendering="crispEdges" aria-hidden="true">` +
    (tonos.brillo ?? []).map((color, i) => alrededor(color, 4 - 2 * i)).join("") +
    // El aire va encima de todo y tapa de a poco: quien está lejos pierde fuerza, y los colores siguen siendo los suyos.
    `${alrededor(tonos.borde, 1)}${partes}${tonos.aire ? alrededor(tonos.aire[0], 1, tonos.aire[0], ` opacity="${tonos.aire[1]}"`) : ""}</svg>`;
}
