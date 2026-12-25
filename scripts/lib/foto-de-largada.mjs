/** La foto de un juego hasta que llega su 3D, en un celular parado: la saca `scripts/capturas-largada.mjs`. */
export const LARGADA = {
  /** El celular en que se saca, y qué parte de su alto es el lugar del juego (`.mu-capas`, en `src/ui/mundo/mundo.css`). */
  pantalla: [390, 844],
  lugar: 0.66,
  tam: [1014, 1448],
  tope: 110_000,
  /** Lo que se mueve la escena al aparecer (`VIDA_MS`, en `src/ui/vitrina/cuando.ts`) y lo que puede tardar en terminar un gesto, en ms. */
  reposo: 14_000,
  archivo: (juego, tema) => `src/sitio/mundos/${juego}-largada${tema === "light" ? "-light" : ""}.webp`,
};
