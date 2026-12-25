/**
 * En qué pantallas va cada forma del cuadro de un juego en un celular parado (`cuadro.ts`). Las leen la herramienta y la foto de la portada
 * (`src/sitio/piezas.ts`): con una sola cuenta, quien entra a sortear no baja otra foto y sigue viendo la misma escena.
 */
export const PARADO = "(orientation: portrait) and (max-width: 599px)";
/**
 * Un celular bajo, o casi tan ancho como alto: con la forma baja, los premios taparían más que los pies. Con el zoom al 200 % los botones ocupan
 * todo y esta no se vería.
 */
export const EN_CORTA = "(min-width: 300px) and (max-height: 630px), (min-width: 300px) and (min-aspect-ratio: 5/8)";
export const EN_ALTA = "(max-aspect-ratio: 12/25)";
