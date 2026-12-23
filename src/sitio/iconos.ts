/** Los iconos del sitio nuevo. Van aparte de las demás piezas: una página los usa sin bajar los dibujos de la gente ni de los premios. */
const ICONOS = {
  jugar: "M7 4l12 8-12 8z",
  otra: "M19 12a7 7 0 1 1-2-5l3 3M20 4v6h-6",
  mensaje: "M4 4h16v12H10l-5 4v-4H4z",
  listo: "M4.500 12.500l5 5L20 7",
  menos: "M5 12h14",
  mal: "M6 6l12 12M18 6L6 18",
  escudo: "M12 3l7 3v6c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6zM9 12l2 2 4-4",
  copiar: "M8 8h12v12H8zM4 16V4h12",
  hoja: "M5 3h14v18H5zM9 9h6M9 13h6M9 17h3",
  der: "M9 5l7 7-7 7",
  imagen: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 8h2",
} as const;
export type Icono = keyof typeof ICONOS;
export const icono = (cual: Icono): string => `<svg class="s-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONOS[cual]}"/></svg>`;
