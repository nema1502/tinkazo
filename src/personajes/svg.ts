/**
 * La figura como SVG, para la página. No toca el DOM: devuelve el texto, que también sirve del lado del servidor.
 *
 * Sale en un cuadrado transparente, centrada y apoyada abajo, así entra donde se espera una imagen tan ancha como alta. El nombre
 * no viaja adentro, y quien la usa lo escribe al lado: por eso va escondida para el lector de pantalla.
 */

import type { Clave } from "./clave";
import { grilla, medidas, poseDe, rectangulos, type Grilla, type Momento, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { TONOS_DE_LA_PAGINA, type Tonos } from "./tonos";

/** El lado del cuadrado, en celdas. Los dos tamaños dejan el mismo aire: pasar de uno al otro no mueve la figura. */
export const LADO: Readonly<Record<Nivel, number>> = { chico: 20, grande: 60 };
/** El de una pose, que necesita lugar para los brazos y para lo que sostienen. La celda queda más chica en el mismo cuadrado. */
export const LADO_DE_POSE: Readonly<Record<Nivel, number>> = { chico: 36, grande: 94 };

/** Lo ya armado, en caracteres. Entran las 2.000 chicas de la lista más larga, o unas 900 grandes. */
export const SVGS = /* @__PURE__ */ crearMemoria<string>(4_000_000);

export function figuraSvg(clave: Clave | null, nivel: Nivel, momento?: Momento, tonos: Tonos = TONOS_DE_LA_PAGINA): string {
  // La clave va al final: es lo único que puede traer cualquier carácter.
  const llave = [nivel, JSON.stringify(momento), JSON.stringify(tonos), clave].join("|");
  return SVGS.pedir(llave, () => pintar(grilla(clave, nivel, momento), nivel, tonos, momento), (svg) => svg.length);
}

function pintar(g: Grilla, nivel: Nivel, tonos: Tonos, momento?: Momento): string {
  const { ancho, alto } = medidas(nivel, momento), pose = poseDe(momento), lado = (pose ? LADO_DE_POSE : LADO)[nivel];
  const trazo = (cumple: (v: number) => boolean): string => rectangulos(g, cumple).map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}H${x}z`).join("");
  const tono = (n: number, color: string): string => {
    const d = trazo((v) => v === n);
    return d && `<path d="${d}" fill="${color}"/>`;
  };
  // El contorno y el resplandor van debajo: la mitad de adentro la tapa la figura.
  const silueta = trazo(Boolean), grosor = nivel === "grande" ? 2 : 1;
  const alrededor = (color: string, veces: number): string => `<path d="${silueta}" fill="none" stroke="${color}" stroke-width="${veces * grosor}"/>`;
  return `<svg class="fig" xmlns="http://www.w3.org/2000/svg" viewBox="${(ancho - lado) / 2} ${alto - lado} ${lado} ${lado}" shape-rendering="crispEdges" aria-hidden="true">` +
    (pose?.brillo && tonos.brillo ? alrededor(tonos.brillo[0], 4) + alrededor(tonos.brillo[1], 2) : "") +
    `${alrededor(tonos.borde, 1)}${tono(1, tonos.principal)}${tono(4, tonos.sombra)}${tono(3, tonos.medio)}${tono(2, tonos.detalle)}</svg>`;
}
