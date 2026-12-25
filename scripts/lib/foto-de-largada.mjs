/**
 * Las fotos de un juego hasta que llega su 3D, en un celular parado: las saca `scripts/capturas-largada.mjs`. Hay una por cada forma del
 * cuadro (`src/ui/vitrina/cuadro.ts`), de noche y de día, y la ruleta tiene además las suyas con los adornos de Navidad.
 */
export const LARGADA = {
  /** Cada forma: lo que lleva su nombre, la pantalla en que se saca, el cuadro, dónde estaban las figuras en él y el tamaño de la foto. */
  formas: [
    { foto: "", pantalla: [390, 844], cuadro: [390, 608], figuras: [12, 304, 534], tam: [1014, 1581] },
    { foto: "-baja", pantalla: [390, 664], cuadro: [390, 479], figuras: [26, 283, 426], tam: [1014, 1245] },
    { foto: "-corta", pantalla: [390, 600], cuadro: [390, 500], figuras: [120, 342, 408], tam: [1014, 1300] },
  ],
  conNavidad: ["wheel"],
  tope: 110_000,
  /** Lo que se mueve la escena al aparecer (`VIDA_MS`, en `src/ui/vitrina/cuando.ts`) y lo que puede tardar en terminar un gesto, en ms. */
  reposo: 14_000,
  archivo: (juego, tema, forma, navidad) => `src/sitio/mundos/${juego}-largada${forma.foto}${navidad ? "-navidad" : ""}${tema === "light" ? "-light" : ""}.webp`,
};
/** El dibujo solo, sin el perfil de color que Chrome le agrega: es el de siempre, y así pesa menos. */
export function sinPerfil(webp) {
  const i = webp.indexOf("VP8 ", 12, "latin1"), dibujo = webp.subarray(i, i + 8 + webp.readUInt32LE(i + 4) + (webp.readUInt32LE(i + 4) % 2));
  const cabeza = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
  cabeza.writeUInt32LE(4 + dibujo.length, 4);
  return Buffer.concat([cabeza, dibujo]);
}
/** Todas las fotos de un juego. */
export const fotosDe = (juego) => LARGADA.formas.flatMap((forma) => (LARGADA.conNavidad.includes(juego) ? [false, true] : [false]).flatMap((navidad) => ["dark", "light"].map((tema) => ({ juego, tema, forma, navidad, archivo: LARGADA.archivo(juego, tema, forma, navidad) }))));
