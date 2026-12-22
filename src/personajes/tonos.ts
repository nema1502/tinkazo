/** Con qué se pinta cada tono de una figura. */
export interface Tonos {
  /** La cara y lo claro. */
  readonly principal: string;
  /** El pelo, la ropa y las sombras. */
  readonly medio: string;
  /** El costado de la cara que no recibe la luz. Es el mismo para todos: sale de la luz y no del nombre. */
  readonly sombra: string;
  /** Los ojos y las líneas. */
  readonly detalle: string;
  /** El contorno, por afuera de la figura. */
  readonly borde: string;
  /** El resplandor de quien ganó, en dos pasos: el de afuera, ancho y tenue, y el de adentro. Sin decirlo no se pinta. */
  readonly brillo?: readonly [afuera: string, adentro: string];
}

/**
 * Los que toma el SVG que va escrito en la página: salen de sus variables, así que siguen al tema. Sin `--fig-borde` no hay
 * contorno, sin `--fig-sombra` la cara queda de un solo tono y sin `--fig-brillo` no hay resplandor.
 */
export const TONOS_DE_LA_PAGINA: Tonos = {
  principal: "var(--fig,currentColor)",
  medio: "var(--fig-medio,#bda98b)",
  sombra: "var(--fig-sombra,var(--fig,currentColor))",
  detalle: "var(--fig-detalle,#171126)",
  borde: "var(--fig-borde,none)",
  brillo: ["var(--fig-brillo,none)", "var(--fig-brillo-2,none)"],
};

/** Colores fijos, para donde no llegan las variables de la página: un lienzo o una imagen aparte. */
export const TONOS: Readonly<Record<"oscuro" | "claro", Tonos>> = {
  oscuro: { principal: "#f6efe2", medio: "#bda98b", sombra: "#dcd0bb", detalle: "#171126", borde: "#171126" },
  claro: { principal: "#fffaf2", medio: "#a48d6f", sombra: "#d6c9b7", detalle: "#1d1729", borde: "#1d1729" },
};

/**
 * Los de quien gana, con el gesto de ganar: la misma figura en amarillo, que en Tinkazo es solo suyo. El detalle y el contorno
 * no cambian, así la cara se lee igual. Los pide quien dibuja, con el resultado a la vista.
 */
export const TONOS_GANA: Readonly<Record<"oscuro" | "claro", Tonos>> = /* @__PURE__ */ (() => ({
  oscuro: { ...TONOS.oscuro, principal: "#ffd24d", medio: "#dd9a22", sombra: "#f0b93a", brillo: ["#665334", "#be9c42"] },
  claro: { ...TONOS.claro, principal: "#ffc629", medio: "#d98e0a", sombra: "#eead1b", brillo: ["#ffe8af", "#ffd872"] },
}) as const)();
