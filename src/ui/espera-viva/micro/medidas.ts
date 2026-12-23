/**
 * Las medidas del micro (#773), en sus unidades: 128 de ancho por 77 de alto. Las usan la página, el video y el guion que saca sus
 * imágenes (`scripts/micro-a-imagen.mjs`): si una cambia, hay que volver a sacarlas, y `micro-imagen.test.ts` lo avisa.
 */
export interface Lugar {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

export const ANCHO_MICRO = 128;
export const ALTO_MICRO = 77;
/** Dónde está cada ventanilla, y cuánto mide. */
export const VENTANILLA = { x: 6.4, y: 20, paso: 17.2, ancho: 14.2, alto: 13 };
/** El vidrio de adelante, donde va quien maneja. */
export const VOLANTE = { x: 92.6, y: 20, ancho: 16, alto: 13 };
/** Los lugares del techo. */
export const TECHO = { x: 7.6, y: -4.2, paso: 16.8, lado: 15, cuantos: 4 };
/** La parrilla que los sostiene. */
export const PARRILLA = { x: 6.6, hasta: 73.6, alto: 4.6 };
/** El letrero del destino, donde se prenden las lucecitas. */
export const LETRERO = { x: 77.4, y: 3.2, ancho: 34, alto: 7.2 };
/** El nombre, con las letras del logo, y la llama de la marca. */
export const NOMBRE = { x: 19.6, y: 38, ancho: 56.2, alto: 10.08 };
export const LLAMA_DE_LA_MARCA = { x: 5.2, y: 36.4, k: 0.55 };
export const FAJA = { x: 78.4, y: 37.6, ancho: 30.6, alto: 10.6 };
/** La placa del logo de quien organiza: en su micro, el lugar de las letras. Si hay un solo micro, el lugar de la faja. */
export const PLACA = { entera: { x: 18.4, y: 36.4, ancho: 93.2, alto: 13.2 }, media: { x: 77.4, y: 36.4, ancho: 34.2, alto: 13.2 } };
/** El cartel de Stellar, y adentro su logo: 511 por 128, la proporción de su archivo. */
export const CARTEL = { x: 42.5, y: 51, ancho: 41, alto: 11.6 };
export const LOGO_STELLAR = { x: 46.5, y: 52.67, ancho: 33, alto: 8.27 };
/** El medio de cada rueda, la fila donde está y su radio, y el del hueco que la cubre. */
export const RUEDAS = [25, 101] as const, SUELO = 68, RADIO = 9, ARCO = 10.6;
/** Cuánto sube en la pantalla lo que está más atrás: se lo mira apenas desde arriba. */
export const MIRADA = 0.2;

/** Los colores de cada micro: la chapa, su panza, lo que contrasta con ella y la cortina. */
export interface Pintura {
  readonly chapa: string;
  readonly panza: string;
  readonly zo: string;
  readonly cortina: string;
}
const pintura = (chapa: string, panza: string, zo: string, cortina: string): Pintura => ({ chapa, panza, zo, cortina });
export const PINTURAS: readonly Pintura[] = [
  pintura("#12c2b0", "#0a8f86", "#ff4fae", "#ff5cb3"),
  pintura("#ff5cb3", "#c23a86", "#ffd24d", "#22cdbb"),
  pintura("#ff8b3d", "#cf5a1c", "#7a2bd6", "#9b7bff"),
  pintura("#9b7bff", "#6a4bd8", "#ffd24d", "#ff8b3d"),
  pintura("#5fcf6c", "#35914a", "#ff5cb3", "#ffd24d"),
];
/** Lo oscuro de adentro, detrás de la gente. */
export const ADENTRO = "#2f2550", CREMA = "#fff0dc";
/** El asiento, que es lo que más se ve detrás de la gente. */
export const ASIENTO = "#7450ea";

/**
 * Las hojas con sus imágenes. Una por color, con todo lo de adelante. Otra para todos, con lo de atrás (el techo y los asientos) y lo suelto:
 * la rueda, su brillo, quien maneja y los tres bultos. Y otra con las placas de quien organiza. Cada recorte dice dónde está en su hoja.
 */
export const HOJA = {
  /** Lo que se ve del micro: arranca un poco antes y termina un poco después que él. */
  ancho: 134, x: -4, y: -1, alto: 71,
  comun: { alto: 53, fondo: { y: 3, alto: 32 }, suelto: 33, rueda: 0, brillo: 20, llama: 40, bultos: [60, 77, 94] },
  placas: { ancho: 98, entera: 0, media: 17.5, alto: 35, aire: 2 },
} as const;
/** Lo que mide cada cosa suelta en su hoja. */
export const LADO_RUEDA = 19, LADO_BULTO = 15, LADO_LLAMA = 15.5;
