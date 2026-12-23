/** Con qué se pinta una figura, además de los colores de esa persona, que salen de `paleta.ts`. */
export interface Tonos {
  /** El contorno, por afuera de la figura. */
  readonly borde: string;
  /** En dorado, que en Tinkazo es solo de quien ganó. Lo pide quien dibuja, con el resultado a la vista. */
  readonly oro?: boolean;
  /** El resplandor de quien ganó, en dos pasos: el de afuera, ancho y tenue, y el de adentro. Sin decirlo no se pinta. */
  readonly brillo?: readonly [afuera: string, adentro: string];
  /** Quien está lejos se pierde en el aire del lugar: de qué color es, y cuánto, de 0 a 1. Los colores siguen siendo los suyos. */
  readonly aire?: readonly [color: string, cuanto: number | string];
}

/** Los ojos y las líneas, siempre iguales: así la cara se lee igual de día, de noche y en dorado. */
export const LINEA = "#171126";

/** Quien no tiene un nombre que mostrar: una silueta lisa y lila, que no es el color de nadie. */
export const HUECO = "#9d8cc4";

/** La misma silueta cuando ganó: del dorado de la ropa de quien gana. */
export const HUECO_ORO = "#ffcc00";

/**
 * De qué color es el aire de un lugar, de noche y de día: en él se pierden las filas de atrás. Son los únicos dos, para la herramienta,
 * el show, la foto y el video. La hoja del sitio (`src/sitio/piezas.css`) los repite, y una prueba mira que sean estos.
 */
export const AIRE_DEL_LUGAR = { noche: "#171126", dia: "#cbbce4" } as const;

/** Un color corrido hacia otro. */
export const mezclar = (de: string, a: string, cuanto: number): string =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(de.slice(i, i + 2), 16) * (1 - cuanto) + parseInt(a.slice(i, i + 2), 16) * cuanto).toString(16).padStart(2, "0")).join("")}`;

/** Un color, ya perdido en el aire de quien está lejos. */
export const lejos = (color: string, { aire }: Tonos): string => (aire ? mezclar(color, aire[0], +aire[1]) : color);

/**
 * Los que toma el SVG que va escrito en la página: salen de sus variables, así que siguen al tema. Sin `--fig-borde` no hay
 * contorno, y sin `--fig-lejos` nadie se pierde en el aire.
 */
export const TONOS_DE_LA_PAGINA: Tonos = {
  borde: "var(--fig-borde,none)",
  aire: ["var(--fig-aire,none)", "var(--fig-lejos,0)"],
};
/** Los mismos para quien ganó. Con el gesto de ganar suman el resplandor, si la página le da color con `--fig-brillo` y `--fig-brillo-2`. */
export const TONOS_DE_LA_PAGINA_GANA: Tonos = /* @__PURE__ */ (() => ({ ...TONOS_DE_LA_PAGINA, oro: true, brillo: ["var(--fig-brillo,none)", "var(--fig-brillo-2,none)"] }) as const)();

/**
 * Colores fijos, para donde no llegan las variables de la página: un lienzo o una imagen aparte. De noche el contorno es claro: con
 * uno oscuro, el pelo castaño se perdía en el fondo. En el dorado vuelve a ser oscuro, que ahí separa del resplandor.
 */
export const TONOS: Readonly<Record<"oscuro" | "claro", Tonos>> = {
  oscuro: { borde: "#8673bd" },
  claro: { borde: LINEA },
};

/** Los de quien gana, con el gesto de ganar. */
export const TONOS_GANA: Readonly<Record<"oscuro" | "claro", Tonos>> = /* @__PURE__ */ (() => ({
  oscuro: { ...TONOS.claro, oro: true, brillo: ["#665334", "#be9c42"] },
  claro: { ...TONOS.claro, oro: true, brillo: ["#ffe8af", "#ffd872"] },
}) as const)();
