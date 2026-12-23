/**
 * El premio como SVG, para la página. No toca el DOM: devuelve el texto, que sale entero de la lista de la casa y nunca lleva adentro lo
 * que escribió la persona. Su nombre se escribe al lado, y por eso el dibujo va escondido para el lector de pantalla.
 *
 * El lugar está reservado desde el principio y nada salta: mientras la imagen no llegó, o si no llega, se ve la silueta de su color. Los
 * ojos parpadean y la moneda gira con `premios-vivos.css`. Sin esa hoja, o con menos movimiento, queda quieto y completo.
 */

import type { Dibujo, Pintable } from "./dibujos";
import { CUADRO, imagenDe, LADO, OJOS, type Imagen } from "./imagen";

/**
 * Una imagen quieta, con los ojos abiertos y, encima y escondidos, los ojos cerrados. El recorte de los ojos lleva sus medidas en `style`:
 * la hoja de una pantalla que estira todos sus dibujos (la del viaje en micro) les gana a los atributos y dibujaba la imagen entera encima.
 */
export function svgDe({ src, color, silueta, x, y, ancho, alto }: Imagen, clase = "pv"): string {
  const imagen = `<image href="${src}" width="${LADO}" height="${OJOS + alto}"/>`;
  return `<svg class="${clase}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LADO} ${LADO}" aria-hidden="true">` +
    `<path class="pv-silueta" transform="scale(${LADO / CUADRO})" fill="${color}" fill-rule="evenodd" stroke="${color}" stroke-width="2" stroke-linejoin="round" d="${silueta}"/>${imagen}` +
    `<svg class="pv-parpados" style="width:${ancho}px;height:${alto}px;overflow:hidden" opacity="0" x="${x}" y="${y}" width="${ancho}" height="${alto}" viewBox="0 ${OJOS} ${ancho} ${alto}">${imagen}</svg></svg>`;
}
/** Un premio quieto. */
export const dibujoSvg = (cual: Pintable, clase?: string): string => svgDe(imagenDe(cual), clase);

const ESTRELLA = `<svg class="pv-estrella" viewBox="-5 -5 10 10" aria-hidden="true"><path fill="#fff6e9" stroke="#6c4ce0" stroke-width=".7" stroke-linejoin="round" d="M0-4Q.7-.7 4 0 .7.7 0 4-.7.7-4 0-.7-.7 0-4z"/></svg>`;

/** El premio listo para la página: su dibujo o, si es USDC, la moneda con sus dos caras y tres estrellas alrededor. */
export function premioSvg(cual: Dibujo): string {
  if (cual !== "usdc") return dibujoSvg(cual);
  return `<span class="pv pv-moneda" aria-hidden="true">${dibujoSvg("usdc", "pv-frente")}${dibujoSvg("reverso", "pv-reverso")}${ESTRELLA.repeat(3)}</span>`;
}
