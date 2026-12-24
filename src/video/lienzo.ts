/** Las piezas con que se pinta lo plano del video: la letra, los carteles y la marca. Todo sale de la hora. */

import type { Pintable } from "../premios-vivos/dibujos";
import { pintarPremio, premioListo } from "../premios-vivos/lienzo";
import { acomodar, FUENTE, RENGLON, type Acomodado, type Lugar } from "./letra";
import type { Pincel } from "./tipos";

export const COLOR = {
  noche: "#171126", cielo: "#10142e", tinta: "#191919", crema: "#f6efe2", gris: "#cfc6b4", amarillo: "#ffd24d", canto: "#a87b12",
  magenta: "#ff5cb3", turquesa: "#22cdbb", naranja: "#ff8b3d", lila: "#9b7bff", morado: "#6c4ce0", moradoOscuro: "#3a2490", luzDelCielo: "#9fd8ff",
} as const;

/** Un número de 0 a 1 que parece al azar y es siempre el mismo. */
export function azar(i: number, que = 0): number {
  let h = (Math.imul(i + 1, 0x27d4eb2d) ^ Math.imul(que + 7, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const entre01 = (v: number): number => Math.max(0, Math.min(1, v));
export const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;
/** Arranca rápido y llega suave. */
export const llega = (v: number): number => 1 - (1 - entre01(v)) ** 3;
/** Se pasa un poco y vuelve. */
export const rebota = (v: number): number => {
  const x = entre01(v) - 1;
  return 1 + 2.7 * x * x * x + 1.7 * x * x;
};
export const suave = (v: number): number => {
  const x = entre01(v);
  return x * x * (3 - 2 * x);
};

export function lienzoNuevo(ancho: number, alto: number): { lienzo: HTMLCanvasElement; c: Pincel } {
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("sin lienzo");
  c.imageSmoothingEnabled = false;
  return { lienzo, c };
}

/* ------------------------------------------------------------------- la letra */

const fuente = (px: number, peso: number): string => `${peso} ${px}px ${FUENTE}`;
/** La letra más gruesa, de ese tamaño. */
export const FUENTE_DE = (px: number, peso = 900): string => fuente(px, peso);

/** Lo ya medido y lo ya acomodado: en cada cuadro se pregunta lo mismo, y medir una letra cuesta más que pintarla. */
const anchos = new Map<string, number>(), lugares = new Map<string, Acomodado>();
const recordar = <T>(donde: Map<string, T>, llave: string, hacer: () => T): T => {
  const hay = donde.get(llave);
  if (hay !== undefined) return hay;
  const nuevo = hacer();
  if (donde.size > 2_000) donde.clear();
  donde.set(llave, nuevo);
  return nuevo;
};

/** Lo que mide un texto con la letra a un píxel. Se mide en grande, así no lo cambia el redondeo de un tamaño chico. */
export const medidor = (c: Pincel, peso = 900) => (texto: string): number =>
  recordar(anchos, `${peso} ${texto}`, () => {
    c.font = fuente(100, peso);
    return c.measureText(texto).width / 100;
  });

interface Estilo {
  readonly color?: string;
  readonly peso?: number;
  readonly al?: CanvasTextAlign;
  /** Un borde oscuro alrededor, para la letra que va sobre un dibujo. */
  readonly borde?: string;
}

/** Un renglón. `y` es la línea donde se apoya la letra. */
export function escribir(c: Pincel, texto: string, x: number, y: number, px: number, { color = COLOR.crema, peso = 900, al = "left", borde }: Estilo = {}): void {
  c.font = fuente(px, peso);
  c.textAlign = al;
  c.textBaseline = "alphabetic";
  if (borde) {
    c.lineJoin = "round";
    c.lineWidth = Math.max(4, px * 0.2);
    c.strokeStyle = borde;
    c.strokeText(texto, x, y);
  }
  c.fillStyle = color;
  c.fillText(texto, x, y);
}

export const medirLugar = (c: Pincel, texto: string, lugar: Lugar, peso = 900): Acomodado =>
  recordar(lugares, [peso, lugar.ancho, lugar.max, lugar.renglones, lugar.alto, lugar.entera, texto].join(" "), () => acomodar(texto, lugar, medidor(c, peso)));

/** Varios renglones desde `y`, que es el borde de arriba. Devuelve dónde terminan. `letras`: cuántas ya se ven. */
export function parrafo(c: Pincel, { px, lineas }: Acomodado, x: number, y: number, estilo: Estilo = {}, letras = Infinity): number {
  let faltan = letras;
  lineas.forEach((linea, i) => {
    const visible = faltan >= linea.length ? linea : [...linea].slice(0, Math.max(0, Math.floor(faltan))).join("");
    faltan -= linea.length;
    if (visible) escribir(c, visible, x, y + (i + 0.8) * px * RENGLON, px, estilo);
  });
  return y + lineas.length * px * RENGLON;
}

/* ------------------------------------------------------------------- el premio */

const premios = new Map<string, { readonly lienzo: HTMLCanvasElement; readonly entero: boolean }>();
/**
 * El premio en su propio lienzo, para estirarlo y girarlo sin que se le vean las costuras. Se pinta una vez y, si salió con su silueta
 * porque la imagen no había llegado, otra cuando llega.
 */
export function premioSuelto(cual: Pintable, lado: number, ojos: "abiertos" | "cerrados" = "abiertos"): HTMLCanvasElement {
  const llave = `${cual} ${lado} ${ojos}`, hay = premios.get(llave);
  if (hay && (hay.entero || !premioListo(cual))) return hay.lienzo;
  const { lienzo, c } = lienzoNuevo(lado, lado), entero = pintarPremio(c, cual, 0, 0, lado, ojos);
  if (premios.size > 60) premios.clear();
  premios.set(llave, { lienzo, entero });
  return lienzo;
}

/** Copia un premio donde el dibujo está estirado. Va suave, porque es una imagen: las personas, que son de cuadritos, van netas. */
export function ponerPremio(c: Pincel, premio: HTMLCanvasElement, x: number, y: number): void {
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(premio, x, y);
  c.imageSmoothingEnabled = false;
}

/* ------------------------------------------------------------------- los carteles */

/** Un cartel de esquinas redondas con su canto abajo, como los botones del sitio. */
export function cartel(c: Pincel, x: number, y: number, ancho: number, alto: number, color: string, canto: string, radio = 26, grosor = 12): void {
  for (const [corre, relleno] of [[grosor, canto], [0, color]] as const) {
    c.fillStyle = relleno;
    c.beginPath();
    c.roundRect(x, y + corre, ancho, alto, radio);
    c.fill();
  }
}

/** La llama de la marca, en su cuadro. */
export function llamita(c: Pincel, x: number, y: number, lado: number): void {
  const e = lado / 84;
  c.save();
  c.translate(x, y);
  c.scale(e, e);
  c.rotate(-0.06);
  c.fillStyle = COLOR.magenta;
  c.beginPath();
  c.roundRect(7, 7, 84, 84, 22);
  c.fill();
  c.fillStyle = "#ffc629";
  c.beginPath();
  c.roundRect(0, 0, 84, 84, 22);
  c.fill();
  c.strokeStyle = c.fillStyle = COLOR.tinta;
  c.lineWidth = 5;
  c.stroke();
  c.translate(17, 18);
  c.scale(2.26, 2.26);
  for (const [a, b, w, h] of [[2, 11, 16, 7], [15, 3, 4, 10], [14, 0, 8, 4], [20, -2, 2, 3], [3, 18, 2.5, 6], [8, 18, 2.5, 6], [12.5, 18, 2.5, 6], [16, 18, 2.5, 6], [0, 9, 3, 4]] as const) c.fillRect(a, b, w, h);
  c.restore();
}

/** TINKAZO, con sus dos colores. */
export function marca(c: Pincel, x: number, y: number, px: number, color: string = COLOR.crema): void {
  const tinka = medidor(c)("TINKA") * px;
  escribir(c, "TINKA", x, y, px, { color });
  escribir(c, "ZO", x + tinka, y, px, { color: COLOR.magenta });
}
