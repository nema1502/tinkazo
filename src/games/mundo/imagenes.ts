/** Los juegos con su mundo en una imagen (`public/juegos/mundo/`). Los que no están en la lista usan el de la carrera. */
export const MUNDOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"] as const;

export const imagenDelMundo = (juego: string, oscuro: boolean): string =>
  `/juegos/mundo/${(MUNDOS as readonly string[]).includes(juego) ? juego : "race"}${oscuro ? "" : "-light"}.webp${import.meta.env.VITE_FOTOS ?? ""}`;
