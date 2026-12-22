/**
 * El premio como SVG, para la página. No toca el DOM: devuelve el texto, que sale entero de los dibujos y nunca lleva adentro lo
 * que escribió la persona. Su nombre se escribe al lado, y por eso el dibujo va escondido para el lector de pantalla.
 *
 * Los ojos parpadean y la moneda gira con `premios-vivos.css`. Sin esa hoja, o con movimiento reducido, el dibujo queda quieto y
 * completo.
 */

import { BORDE, PALETA, type Dibujo } from "./dibujos";
import { LADO, trazos, type Pintable, type Tramo } from "./grilla";

const camino = (tramos: readonly Tramo[], paso = 1, desde = 0): string => tramos.map(([x, y, ancho]) => `M${desde + x * paso} ${desde + y * paso}h${ancho * paso}v${paso}h-${ancho * paso}z`).join("");
const capa = (tramos: readonly Tramo[]): string => Object.entries(PALETA).map(([letra, color]) => [color, camino(tramos.filter((t) => t[3] === letra))]).map(([color, d]) => (d ? `<path fill="${color}" d="${d}"/>` : "")).join("");

/** Un dibujo quieto con sus dos capas: los ojos abiertos y, encima, los párpados. El borde sale medio cuadrito del marco. */
export function dibujoSvg(cual: Pintable, clase = "pv"): string {
  const t = trazos(cual);
  return `<svg class="${clase}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LADO} ${LADO}" overflow="visible" shape-rendering="crispEdges" aria-hidden="true">` +
    `<path fill="${BORDE}" d="${camino(t.borde, 0.5, -1)}"/>${capa(t.dibujo)}<g class="pv-parpados" opacity="0">${capa(t.parpados)}</g></svg>`;
}

const ESTRELLA = `<svg class="pv-estrella" viewBox="0 0 5 5" shape-rendering="crispEdges" aria-hidden="true"><path fill="${PALETA.w}" stroke="${BORDE}" stroke-width=".5" d="M2 0h1v2h2v1h-2v2h-1v-2h-2v-1h2z"/></svg>`;

/** El premio listo para la página: su dibujo o, si es USDC, la moneda con sus dos caras y tres estrellas alrededor. */
export function premioSvg(cual: Dibujo): string {
  if (cual !== "usdc") return dibujoSvg(cual);
  return `<span class="pv pv-moneda" aria-hidden="true">${dibujoSvg("usdc", "pv-frente")}${dibujoSvg("reverso", "pv-reverso")}${ESTRELLA.repeat(3)}</span>`;
}
