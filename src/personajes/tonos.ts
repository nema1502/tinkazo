/** Con qué se pinta cada tono de una figura. */
export interface Tonos {
  /** La cara y lo claro. */
  readonly principal: string;
  /** El pelo, la ropa y las sombras. */
  readonly medio: string;
  /** Los ojos y las líneas. */
  readonly detalle: string;
  /** El contorno, por afuera de la figura. */
  readonly borde: string;
}

/**
 * Los que toma el SVG que va escrito en la página: salen de sus variables, así que siguen al tema. Sin `--fig-borde` no hay
 * contorno.
 */
export const TONOS_DE_LA_PAGINA: Tonos = {
  principal: "var(--fig,currentColor)",
  medio: "var(--fig-medio,#9a8fa8)",
  detalle: "var(--fig-detalle,#171126)",
  borde: "var(--fig-borde,none)",
};

/** Colores fijos, para donde no llegan las variables de la página: un lienzo o una imagen aparte. */
export const TONOS: Readonly<Record<"oscuro" | "claro", Tonos>> = {
  oscuro: { principal: "#f6efe2", medio: "#9a8fa8", detalle: "#171126", borde: "#171126" },
  claro: { principal: "#fffaf2", medio: "#867a95", detalle: "#1d1729", borde: "#1d1729" },
};

/**
 * Los de quien gana, con el gesto de ganar: la misma figura en amarillo, que en Tinkazo es solo suyo. El detalle y el contorno
 * no cambian, así la cara se lee igual. Los pide quien dibuja, con el resultado a la vista.
 */
export const TONOS_GANA: Readonly<Record<"oscuro" | "claro", Tonos>> = {
  oscuro: { principal: "#ffd24d", medio: "#dd9a22", detalle: "#171126", borde: "#171126" },
  claro: { principal: "#ffc629", medio: "#d98e0a", detalle: "#1d1729", borde: "#1d1729" },
};
