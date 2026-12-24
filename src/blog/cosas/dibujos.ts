/**
 * Las cosas de vinilo que hay para el blog, con la silueta de cada una en un cuadro de 64 y la huella de sus imágenes, que va en la dirección
 * para que nadie siga con una vieja guardada. Lo escribe `scripts/cosas-a-imagen.mjs` a partir de `games/tres/cosas/moldes.ts`: no se edita a mano.
 */
export const SILUETAS = {
  lista: "M17 5l25 4 9 12-4 37-34-7z",
  boton: "M13 24l44 6 2 3-1 18-2 5-5 2-43-5-3-4 1-17 1-4z",
  flecha: "M16 6l30 32 0 2-11-1 4 14 2 3-8 2-6-16-4 0-7 5z",
  mano: "M21 5l4 1 2 15 11 1 7 5 1 13-3 6 5 1 1 7-11 4-13-1-1-7 4-2 0-3-5-1-8-11 2-3 5 2z",
  lupa: "M22 5l12 1 10 8 4 14-5 13 11 13-3 4-3-2-9-13-15 0-11-9-3-6 0-10 4-8z",
  aplauso: "M30 16l6 2-1 5 5-1 6 22-1 5 2 0 1 6-12 3-2-9-3-3-4 0 0 8-5 0-8-4 1-4 3-1 0-8 6-17 1-2 5 1z",
  silla: "M26 5l17 1 0 1 3 0 3 4-1 15-2 3-2 0 0 4 4 2-1 2 1 15-2-1-1-10-4 0-1 1 0 16-2-4 0-9 0-3-13-1 0 8-2 1 0-9-4-1-2 15-2 0 1-1 0-11 1 0-1-7 7-5 4 0 0-4-4-2 0-16zM30 28l-1 0 0 4 13 1 1 0 0-4z",
  planilla: "M8 11l48 3 2 6-1 9 2 19 0 8-2 2-47-3-2-2-1-31-2-2 0-7z",
} as const;

export const HUELLA = "d4ace1";
