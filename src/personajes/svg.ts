/**
 * La figura como SVG, para la página. No toca el DOM: devuelve el texto, que también sirve del lado del servidor.
 *
 * Sale en un cuadrado transparente, centrada y apoyada abajo, así entra donde se espera una imagen tan ancha como alta. El nombre
 * no viaja adentro, y quien la usa lo escribe al lado: por eso va escondida para el lector de pantalla.
 */

import type { Clave } from "./clave";
import { colorDe, grilla, llaveDe, tonosDe, type Grilla, type Momento, type Nivel } from "./figuras";
import { crearMemoria } from "./memoria";
import { TONOS_DE_LA_PAGINA, type Tonos } from "./tonos";
import type { Borde } from "./trazos";

export { LADO, LADO_DE_POSE } from "./figuras";

/** Lo ya armado, en caracteres. Entran las 2.000 chicas de la lista más larga, también con el aire de quien está en una fila, o la mitad de las grandes. */
export const SVGS = /* @__PURE__ */ crearMemoria<string>(9_000_000);

export function figuraSvg(clave: Clave | null, nivel: Nivel, momento?: Momento, tonos: Tonos = TONOS_DE_LA_PAGINA): string {
  return SVGS.pedir(llaveDe(clave, nivel, momento, tonos), () => pintar(grilla(clave, nivel, momento), tonosDe(tonos, momento)), (svg) => svg.length);
}

function pintar(g: Grilla, tonos: Tonos): string {
  // El recorte es por abajo: la figura está apoyada, y hay páginas que muestran lo que se sale del cuadro.
  const { lado, trazos, bordes } = g, linea = (color: string, ancho = 0): string => (ancho ? ` stroke="${color}" stroke-width="${ancho}"` : ""), relleno = (color: string): string => ` fill="${color}"`;
  // El resplandor va por detrás: cada forma, más ancha. El aire va encima de todo y tapa de a poco: quien está lejos pierde fuerza, y sus colores siguen siendo los suyos.
  const alrededor = (color: string, mas: number, van: readonly Borde[] = bordes): string => van.map(({ d, ancho }) => `<path d="${d}"${ancho ? "" : relleno(color)}${linea(color, ancho + mas)}/>`).join("");
  return `<svg class="fig" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" fill="none" stroke-linecap="round" stroke-linejoin="round" clip-path="inset(-30% -30% 0)" aria-hidden="true">` +
    (tonos.brillo ?? []).map((color, i) => alrededor(color, lado * (0.085 - 0.045 * i))).join("") +
    trazos.map(({ d, tinta, ancho, alfa }) => { const c = colorDe(g, tinta, tonos.oro); return `<path d="${d}"${ancho ? linea(c, ancho) : relleno(c)}${alfa ? ` opacity="${alfa}"` : ""}/>`; }).join("") +
    `${tonos.aire ? `<g opacity="${tonos.aire[1]}">${alrededor(tonos.aire[0], 0, todoLoQueSeVe(g))}</g>` : ""}</svg>`;
}

/**
 * Lo que tapa el aire: las formas y también cada línea, por fina que sea. La luz de atrás del pelo, el pulgar o el cordón del gorro asoman
 * de las formas, y sin esto quedarían brillando en quien está lejos. Lo de un mismo grosor va junto, en un solo trazo.
 */
function todoLoQueSeVe({ bordes, trazos }: Grilla): Borde[] {
  const van = new Map<number, string>(), suma = (d: string, ancho: number): unknown => van.set(ancho, (van.get(ancho) ?? "") + d);
  for (const { d, ancho } of bordes) if (!ancho) suma(d, 0);
  for (const { d, ancho } of trazos) if (ancho) suma(d, ancho);
  return [...van].map(([ancho, d]) => ({ d, ancho }));
}
