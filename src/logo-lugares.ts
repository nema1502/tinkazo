/**
 * Dónde va el logo de la comunidad, y de qué tamaño. La tabla es una sola: la usan la muestra de la ventana Tu logo y
 * cada pantalla de verdad (docs/ux.md, "El logo de la comunidad").
 *
 * `alto` es el lado de un logo cuadrado en ese lugar y `ancho` el tope de uno apaisado, en puntos de la pantalla de
 * referencia (`ref`). El tamaño de cada proporción sale de una sola ley (`optico`): el alto del cuadrado por la proporción
 * a la -0,3. `superficie` es lo que tiene detrás: `escena` se mueve y lleva apoyo siempre, un color liso lo lleva solo si
 * ahí el logo se pierde. `dpr` es la densidad de la pantalla donde se mira si sale borroso: el celular de quien mira, 3.
 * `sale` dice si esa pantalla ya muestra el logo. La ventana enseña solo lugares que ya salen: la pestaña del celular de
 * quien mira es la página de comprobar, que es lo que abre el QR.
 *
 * Puro: no toca la página. Lo prueba `logo-motor.test.ts`.
 */

export interface Lugar {
  /** La pantalla de referencia, en puntos. */
  ref: readonly [number, number];
  /** El lado de un logo cuadrado. */
  alto: number;
  /** El ancho más grande de uno apaisado. */
  ancho: number;
  /** Lo que tiene detrás: un color, `escena` (se mueve) o `tarjeta`. */
  superficie: string;
  /** Si esa pantalla ya muestra el logo. */
  sale: boolean;
  /** La densidad de la pantalla donde se mira si sale borroso. */
  dpr?: number;
  /** El alto de la banda de arriba del show, donde el juego nunca dibuja un nombre. */
  banda?: number;
}

/**
 * La banda de arriba del show, donde el juego nunca dibuja un nombre: la misma cuenta que hace `top()` en
 * `games/pixi/stage.ts`, 82 px en una pantalla ancha y 100 en una angosta (de 520 px o menos).
 */
export const bandaDelShow = (ancho: number): number => (ancho <= 520 ? 100 : 82);

/** El logo del show usa la banda menos 20: 62 px de alto en una pantalla ancha (8,6 % del alto a 1280 x 720). */
export function showEn(ancho: number): { alto: number; ancho: number } {
  const a = bandaDelShow(ancho) - 20;
  return { alto: a, ancho: Math.round(a * 2.9) };
}

/** El amarillo del cartel de quien gana y de la foto. */
export const AMARILLO = "#ffd24d";
/**
 * En el resultado en grande el logo va en su propio renglón, arriba del nombre: un cuadrado mide hasta 0,9 de la letra del
 * nombre (118 px a 1920 x 1080), que sigue siendo lo más grande porque el nombre ocupa dos renglones a todo lo ancho.
 */
export const LOGO_EN_TARJETA = 0.9;
/** El piso del logo de la tarjeta a 1920 x 1080, aunque el nombre largo achique su letra: desde el fondo de la sala se lee. */
export const PISO_EN_TARJETA = 96;
/** El fondo de la sala, de la espera y de la lista en grande. */
export const OSCURO_SALA = "#171126";

export type NombreDeLugar = "lista" | "espera" | "show" | "showChico" | "gano" | "foto" | "historia" | "celular" | "ganoCel" | "comprobar";

export const LUGARES: Readonly<Record<NombreDeLugar, Lugar>> = {
  lista: { ref: [1920, 1080], alto: 112, ancho: 270, superficie: OSCURO_SALA, sale: true },
  // En la espera, lo más grande de la franja de arriba, que está sola: el logo y Hecho con Tinkazo a la izquierda, el juego a
  // la derecha. No pasa de 0,8 del cuerpo del nombre del Hola (173 a 1920). Si su placa se pierde en el fondo, ese tope lo
  // cumple la tinta y no la placa.
  espera: { ref: [1920, 1080], alto: 120, ancho: 360, superficie: OSCURO_SALA, sale: true },
  show: { ref: [1920, 1080], ...showEn(1920), banda: bandaDelShow(1920), superficie: "escena", sale: true },
  // La laptop al proyector, donde el show sale más chico: con esta se mide si la letra se lee.
  showChico: { ref: [1280, 720], ...showEn(1280), banda: bandaDelShow(1280), superficie: "escena", sale: true },
  // Adentro de la tarjeta amarilla de quien gana, en su propio renglón arriba del nombre: el momento que se fotografía. Un
  // cuadrado mide 118 (0,9 de la letra del nombre en su tope) y un apaisado no pasa de 300, un cuarto de la tarjeta.
  gano: { ref: [1920, 1080], alto: 118, ancho: 300, superficie: AMARILLO, sale: true },
  // La foto que se comparte (foto.ts): arriba a la izquierda, en el lugar de la marca, sobre su placa blanca. Un cuadrado de
  // 124 y un 3 a 1 de 268 de ancho, con la misma ley.
  foto: { ref: [1080, 1350], alto: 124, ancho: 300, superficie: "#ffffff", sale: true },
  // La misma foto en una historia: entra entera, a todo el ancho de la pantalla parada.
  historia: { ref: [1080, 1920], alto: 124, ancho: 300, superficie: "#ffffff", sale: true },
  // El show y el resultado en grande en un celular (el de quien organiza): el show en la banda de arriba y quien gana con el
  // logo en su renglón de la tarjeta. Con la ley de un solo exponente un 3 a 1 queda en 42 y 40 de alto. La página de quien
  // mira todavía no lleva logo: la muestra no la enseña.
  celular: { ref: [390, 844], alto: 58, ancho: 150, superficie: "escena", sale: true, dpr: 3 },
  ganoCel: { ref: [390, 844], alto: 56, ancho: 150, superficie: AMARILLO, sale: true, dpr: 3 },
  // La página de comprobar (logo-franja.ts), debajo del veredicto.
  comprobar: { ref: [390, 844], alto: 52, ancho: 136, superficie: "tarjeta", sale: true, dpr: 3 },
};

/** La ley de la proporción: el alto es el del cuadrado por la proporción a la -0,3. */
export const OPTICO = -0.3;
/** Un círculo, o un escudo que ya es su placa redonda, suma 8 % de lado: no tiene esquinas, y del mismo lado pesaría menos. */
export const REDONDO = 1.08;

/**
 * El tamaño que se ve, con una sola ley para la proporción `p` (ancho sobre alto): el alto es el del cuadrado por `p` a la
 * -0,3, dentro de los topes de alto y de ancho. Un 3 a 1 sale con 0,72 del alto y 1,55 veces la superficie del cuadrado, y
 * uno alto queda en el tope de alto. `alto` es el lado del cuadrado en ese lugar, ya con el tope del nombre.
 */
export function optico(l: { alto: number; ancho: number }, p: number, redondo = false): { w: number; h: number } {
  const base = l.alto * (redondo ? REDONDO : 1);
  const h = base * Math.pow(p, OPTICO);
  const w = h * p;
  const k = Math.min(1, l.ancho / w, base / h);
  return { w: w * k, h: h * k };
}

/** Lo que cada pantalla le dice a la ventana: qué lugares mira cada pestaña de la muestra. */
export const DE_VISTA = {
  pantalla: ["espera", "show"],
  gana: ["gano"],
  foto: ["foto", "historia"],
  celular: ["comprobar"],
} as const satisfies Record<string, readonly NombreDeLugar[]>;
export type Vista = keyof typeof DE_VISTA;

/** Las pestañas con algún lugar que ya muestra el logo de verdad: las cuatro, porque comprobar ya lo lleva. */
export const vistasQueSalen = (): Vista[] =>
  (Object.keys(DE_VISTA) as Vista[]).filter((v) => DE_VISTA[v].some((l: NombreDeLugar) => LUGARES[l].sale));
