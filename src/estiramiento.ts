/**
 * Hasta dónde se deja estirar o acortar un juego con el selector de duración: un segundo de juego dura de `MIN_STRETCH`
 * a `MAX_STRETCH` segundos reales (`paceFactor` en `state.ts`). Puro y sin DOM, para que también lo lean los tramos de
 * los juegos que se prueban en Node (`wheel-beats.ts`).
 *
 * Más que esto no es más emoción, es cámara lenta. La ruleta tenía dos segundos de crucero en los que la imagen es un
 * borrón: multiplicarlos por tres y medio son ocho segundos de nada. Un juego que topa acá necesita más contenido, no ir
 * más despacio.
 */
export const MAX_STRETCH = 2.2;
export const MIN_STRETCH = 0.55;
