/** Los juegos con su mundo en una imagen (`public/juegos/mundo/`). Los que no están en la lista usan el de la carrera. */
export const MUNDOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas", "salar"] as const;
/** Los que son de noche a toda hora: tienen una sola imagen. */
const DE_NOCHE = /^salar$/;

export const imagenDelMundo = (juego: string, oscuro: boolean): string =>
  `/juegos/mundo/${(MUNDOS as readonly string[]).includes(juego) ? juego : "race"}${oscuro || DE_NOCHE.test(juego) ? "" : "-light"}.webp`;

/** Donde los demás juegos llevan su portada, una edición lleva la foto de su lugar. Null si no es una edición. */
export const fotoDeEdicion = (juego: string): string | null => (DE_NOCHE.test(juego) ? imagenDelMundo(juego, true) : null);

/** El fondo con la foto de este juego, en CSS, o vacío si no tiene. `grande`: su mundo y, si no llegó a bajar, la que ya trajo la tarjeta. */
export const fondoConSuFoto = (juego: string, grande = false): string => {
  const deEdicion = fotoDeEdicion(juego);
  if (deEdicion) return `url("${deEdicion}")`;
  return (MUNDOS as readonly string[]).includes(juego) ? `${grande ? `url("/juegos/mundo/${juego}.webp"), ` : ""}url("/juegos/portada/${juego}.webp")` : "";
};
