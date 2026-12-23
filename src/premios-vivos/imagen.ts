/**
 * La imagen de un premio: dónde está y qué hay adentro. Sale de su modelo en 3D (`scripts/premios-a-imagen.mjs`) y es la misma en la
 * página, en la foto y en el video.
 *
 * Arriba va el premio, en un cuadro de `LADO`, y debajo el pedacito que cambia al cerrar los ojos. Así parpadea sin bajar otra imagen.
 */

import { DIBUJOS, DORSO, HUELLA, type Pintable } from "./dibujos";

/** Lo que mide el premio en su imagen, y a qué altura empieza el pedacito de los ojos. */
export const LADO = 256, OJOS = LADO + 4;
/** Cuántas veces más grande es cada medida en la imagen grande. */
export const DOBLE = 2;
/** El lado del cuadro en que está escrita la silueta. */
export const CUADRO = 64;

export interface Imagen {
  /** Con la huella de las imágenes: las medidas de acá abajo son de esa imagen y no de una que quedó guardada. */
  readonly src: string;
  /** El color y la forma de lo que se ve mientras la imagen no está. */
  readonly color: string;
  readonly silueta: string;
  /** Dónde van los ojos cerrados. */
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}
/** Un premio tiene además la misma imagen del doble de lado, que bajan solo el video y el show en una pantalla grande. */
export interface ImagenDePremio extends Imagen {
  readonly grande: string;
}

/** Lo que dice un renglón de la lista, con la dirección de su imagen. */
export function leerImagen(src: string, renglon: string): Imagen {
  const [datos = "", silueta = ""] = renglon.split("|"), [color = "", ...ojos] = datos.split(" "), [x = 0, y = 0, ancho = 0, alto = 0] = ojos.map(Number);
  return { src, color, silueta, x, y, ancho, alto };
}
export const imagenDe = (cual: Pintable): ImagenDePremio => ({
  ...leerImagen(`/premios/${cual}.webp?v=${HUELLA}`, { ...DIBUJOS, ...DORSO }[cual]),
  grande: `/premios-grandes/${cual}.webp?v=${HUELLA}`,
});
