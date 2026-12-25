import type { ColorDeCampana } from "../campana/modelo";
import { type Medidor, type Pieza, base, COLOR, encajar, enElHueco, letraSobre, renglones, suelto, TITULO } from "./medir";

/**
 * La marca de una empresa en sus fotos: su color, sus iniciales o su logo, y dónde va su nombre. Lo usan la foto del resultado y
 * la de la campaña. No toca el lienzo ni la página.
 */

/** Lo que se sabe de una empresa para dibujar su foto. */
export interface MarcaDeEmpresa {
  nombre: string;
  /** Su color, en hexadecimal (`colorDeLaMarca`). */
  color: string;
  /** Su logo: cuánto mide de ancho por cada alto, y si es claro y va sobre una placa oscura. Sin logo van sus iniciales. */
  logo?: { proporcion: number; claro: boolean };
}

/**
 * El color de cada marca en la foto: los del tema oscuro de la página de la campaña (`campana.css`). Con la tinta encima se
 * leen todos (el que menos, el morado, a 5,6 a 1) y sobre el fondo oscuro también.
 */
export const COLORES_DE_LA_MARCA: Readonly<Record<ColorDeCampana, string>> = {
  rojo: "#ff5cb3",
  naranja: "#ff8b3d",
  amarillo: "#ffd24d",
  verde: "#17c3b2",
  azul: "#62c4ff",
  morado: "#9b7bff",
};

/** El color de fondo: el de la marca, o el rosa de la casa si no eligió ninguno. */
export const colorDeLaMarca = (color: ColorDeCampana | null): string => (color ? COLORES_DE_LA_MARCA[color] : COLOR.rosa);

/**
 * Cuándo un píxel se pierde en cada placa: en la blanca si no llega a 3 a 1 contra ella, el contraste mínimo de un dibujo según
 * las pautas de accesibilidad (luminancia relativa de más de 0,3: claro), y en la oscura si no llega a 3 a 1 contra esa (menos
 * de 0,12: oscuro). Un gris de 150 es claro y uno de 148 no. Uno de 96 es oscuro y uno de 99 no.
 */
const PIXEL_CLARO = 0.3;
const PIXEL_OSCURO = 0.12;
/** Lo que manda un logo a la oscura: menos de un 10 % de sus píxeles opacos oscuros y más de la mitad claros. */
const OSCUROS_MAXIMO = 0.1;
const CLAROS_MINIMO = 0.5;

/** De un canal de 0 a 255 a su valor lineal, para la luminancia relativa. */
const LINEAL: readonly number[] = Array.from({ length: 256 }, (_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * Si un logo va sobre la placa oscura: tiene fondo transparente (más de un 2 % de píxeles casi transparentes, como cuenta
 * `elegirPlaca` en `src/logo.ts`), casi ninguno de sus píxeles opacos (los de alfa de más de la mitad) es oscuro y la mayoría es
 * claro. Se decide por proporción y no por la media: un logo mitad negro y mitad blanco queda en la blanca, donde lo negro se
 * ve, y uno blanco con un detalle negro chico va a la oscura. Un logo sin transparencia trae su propio fondo, como el que se subió
 * Con fondo blanco, y queda en la blanca. Sin píxeles opacos, también. `rgba` son los píxeles de `getImageData`.
 */
export function logoClaro(rgba: ArrayLike<number>): boolean {
  let total = 0;
  let transparentes = 0;
  let opacos = 0;
  let claros = 0;
  let oscuros = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    total += 1;
    const alfa = rgba[i + 3] ?? 0;
    if (alfa < 16) transparentes += 1;
    if (alfa <= 127) continue;
    opacos += 1;
    const lineal = (k: number): number => LINEAL[rgba[i + k] ?? 0] ?? 0;
    const luminancia = 0.2126 * lineal(0) + 0.7152 * lineal(1) + 0.0722 * lineal(2);
    if (luminancia > PIXEL_CLARO) claros += 1;
    else if (luminancia < PIXEL_OSCURO) oscuros += 1;
  }
  return transparentes > total * 0.02 && opacos > 0 && oscuros < opacos * OSCUROS_MAXIMO && claros > opacos * CLAROS_MINIMO;
}

/**
 * Lo mismo, con los píxeles leídos en chico y su forma. Uno que ya trae su propia placa, blanca y con las esquinas redondas o en círculo, se
 * lee en todos lados y no necesita otra. Es la decisión de la campaña (`campana/crear/logo.ts`) y la de la foto para compartir
 * (`logo-de-empresa.ts`): si no, el mismo logo saldría de dos formas. Lo que mira la forma baja recién con uno claro.
 */
export async function necesitaLaOscura({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): Promise<boolean> {
  if (!logoClaro(data)) return false;
  // Con la punta transparente, la forma se compara punto por punto: no es un dibujo claro con huecos.
  if ((data[(width + 1) * 4 + 3] ?? 0) > 127) return true;
  const { formaDe } = await import("../logo-apoyo");
  return formaDe({ d: data, w: width, h: height }) === "suelto";
}
/** El lado del lienzo donde se lee un logo para decidir su placa, el mismo en los dos: alcanza para ver sus píxeles y no traba nada. */
export const LADO_DE_LECTURA = 64;

/** Las palabras que no cuentan para las iniciales: Banco de la Plaza es BP. */
const UNIONES = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "o", "en", "the", "of", "and", "&"]);

/**
 * Las iniciales de la marca, para la placa cuando no hay logo: la primera letra (o número) de las dos primeras palabras que
 * cuentan, en mayúscula. Una sola palabra da una sola letra. Un nombre sin letras ni números da su primer signo.
 */
export function iniciales(nombre: string): string {
  const limpio = nombre.normalize("NFC").trim();
  const palabras = limpio.split(/[\s\-_./]+/u).filter((p) => /^[\p{L}\p{N}]/u.test(p));
  const fuertes = palabras.filter((p) => !UNIONES.has(p.toLocaleLowerCase("es")));
  const letras = (fuertes.length ? fuertes : palabras)
    .slice(0, 2)
    .map((p) => Array.from(p)[0] ?? "")
    .join("");
  return letras ? letras.toLocaleUpperCase("es") : (Array.from(limpio)[0] ?? "");
}

/* ------------------------------------------------------------- dónde va */

/** El renglón de los nombres de marca, en partes de la letra. */
const ALTO_DE_LA_MARCA = 1;

/**
 * El logo o las iniciales, en un cuadrado de `lado`. Un logo apaisado usa hasta dos veces y media ese ancho, para que se lea.
 * Devuelve sus piezas y su ancho. `placa` es el color que lleva debajo, o null si va directo sobre el fondo.
 */
function emblema(medir: Medidor, m: MarcaDeEmpresa, x: number, y: number, lado: number, placa: string | null): { piezas: Pieza[]; ancho: number } {
  if (m.logo) {
    const l = enElHueco(m.logo.proporcion, lado * 2.5, lado * 0.82);
    const debajo = m.logo.claro ? COLOR.noche : placa;
    const ancho = Math.max(debajo ? lado : l.w, debajo ? l.w + Math.round(lado * 0.18) : l.w);
    return {
      ancho,
      piezas: [
        ...(debajo ? [{ tipo: "caja", x, y, w: ancho, h: lado, color: debajo } as const] : []),
        { tipo: "logo", x: Math.round(x + (ancho - l.w) / 2), y: Math.round(y + (lado - l.h) / 2), ...l },
      ],
    };
  }
  const color = placa ?? m.color;
  const letras = iniciales(m.nombre);
  const tam = Math.round(lado * 0.5);
  const ancho = medir(letras, TITULO) * tam;
  return {
    ancho: lado,
    piezas: [
      { tipo: "muesca", x, y, w: lado, h: lado, diente: Math.round(lado * 0.07), color },
      suelto(medir, "iniciales", letras, Math.round(x + Math.max(lado * 0.08, (lado - ancho) / 2)), base(y + (lado - tam) / 2, tam, 1), tam, TITULO, letraSobre(color), lado * 0.84),
    ],
  };
}

/** El emblema y el nombre, en un renglón o en dos si así la letra crece, centrados en un alto de `h` desde `y`. */
function marcaEnFila(medir: Medidor, m: MarcaDeEmpresa, x: number, y: number, w: number, h: number, lado: number, tope: number, color: string, placa: string | null): Pieza[] {
  const e = emblema(medir, m, x, Math.round(y + (h - lado) / 2), lado, placa);
  const corrido = e.ancho + Math.round(lado * 0.22);
  const c = encajar(medir, m.nombre, w - corrido, h, { tope, piso: 38, maximo: h > 1.5 * lado ? 3 : 2, alto: ALTO_DE_LA_MARCA, letra: TITULO });
  return [...e.piezas, ...renglones(medir, "marca", c, x + corrido, y + (h - c.renglones.length * c.tam * ALTO_DE_LA_MARCA) / 2, ALTO_DE_LA_MARCA, TITULO, color)];
}

/** La franja blanca de arriba de la cuadrada, de `alto`: separa a la empresa de quien ganó, para que no se lea que ganó ella. */
export function franjaDeLaMarca(medir: Medidor, m: MarcaDeEmpresa, ancho: number, alto: number, margen: number, lado: number, tope: number): Pieza[] {
  return [{ tipo: "caja", x: 0, y: 0, w: ancho, h: alto, color: COLOR.blanco }, ...marcaEnFila(medir, m, margen, 20, ancho - 2 * margen, alto - 40, lado, tope, COLOR.tinta, null)];
}

/** La marca arriba de la vertical, sobre su propio color: el emblema va en una placa blanca. */
export function marcaSobreElColor(medir: Medidor, m: MarcaDeEmpresa, ancho: number, margen: number, arriba: number, lado: number, tope: number): Pieza[] {
  return marcaEnFila(medir, m, margen, arriba, ancho - 2 * margen, lado, lado, tope, letraSobre(m.color), COLOR.blanco);
}

/** La marca arriba de la foto del resultado, sobre la noche: las iniciales en su color, y un logo en su placa. */
export function marcaSobreLaNoche(medir: Medidor, m: MarcaDeEmpresa, x: number, y: number, w: number, h: number, lado: number, tope: number): Pieza[] {
  return marcaEnFila(medir, m, x, y, w, h, lado, tope, COLOR.crema, m.logo ? COLOR.blanco : null);
}
