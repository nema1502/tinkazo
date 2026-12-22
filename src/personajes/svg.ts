/**
 * La figura como SVG, para la página. No toca el DOM: devuelve el texto, que también sirve del lado del servidor.
 *
 * Sale en un cuadrado transparente, centrada y apoyada abajo, así entra donde se espera una imagen tan ancha como alta. El nombre
 * no viaja adentro, y quien la usa lo escribe al lado: por eso va escondida para el lector de pantalla.
 */

import type { Clave } from "./clave";
import { grilla, MEDIDAS, rectangulos, type Gesto, type Grilla, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { TONOS_DE_LA_PAGINA, type Tonos } from "./tonos";

/** El lado del cuadrado, en celdas. Los dos tamaños dejan el mismo aire: pasar de uno al otro no mueve la figura. */
export const LADO: Readonly<Record<Nivel, number>> = { chico: 20, grande: 60 };

/** Lo ya armado, en caracteres. Entran las 2.000 chicas de la lista más larga, o unas 1.100 grandes. */
export const SVGS = /* @__PURE__ */ crearMemoria<string>(4_000_000);

export function figuraSvg(clave: Clave | null, nivel: Nivel, gesto?: Gesto, tonos: Tonos = TONOS_DE_LA_PAGINA): string {
  // La clave va al final: es lo único que puede traer cualquier carácter.
  const llave = [nivel, gesto, tonos.principal, tonos.medio, tonos.detalle, tonos.borde, clave].join("|");
  return SVGS.pedir(llave, () => pintar(grilla(clave, nivel, gesto), nivel, tonos), (svg) => svg.length);
}

function pintar(g: Grilla, nivel: Nivel, tonos: Tonos): string {
  const { ancho, alto } = MEDIDAS[nivel], lado = LADO[nivel];
  const trazo = (cumple: (v: number) => boolean): string => rectangulos(g, cumple).map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}H${x}z`).join("");
  const tono = (n: number, color: string): string => `<path d="${trazo((v) => v === n)}" fill="${color}"/>`;
  // El contorno va debajo: la mitad de adentro la tapa la figura.
  return `<svg class="fig" xmlns="http://www.w3.org/2000/svg" viewBox="${(ancho - lado) / 2} ${alto - lado} ${lado} ${lado}" shape-rendering="crispEdges" aria-hidden="true">` +
    `<path d="${trazo(Boolean)}" fill="none" stroke="${tonos.borde}" stroke-width="${nivel === "grande" ? 2 : 1}"/>` +
    `${tono(1, tonos.principal)}${tono(3, tonos.medio)}${tono(2, tonos.detalle)}</svg>`;
}
