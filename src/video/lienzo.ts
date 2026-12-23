/** Las piezas con que se pinta el video: el fondo, los rayos, los papelitos, los carteles y la letra. Todo sale de la hora. */

import type { Pintable } from "../premios-vivos/dibujos";
import { pintarPremio, premioListo } from "../premios-vivos/lienzo";
import { acomodar, FUENTE, RENGLON, type Acomodado, type Lugar } from "./letra";
import type { Medida, Pincel } from "./tipos";

export const COLOR = {
  noche: "#171126", cielo: "#10142e", tinta: "#191919", crema: "#f6efe2", gris: "#cfc6b4", amarillo: "#ffd24d", canto: "#a87b12",
  magenta: "#ff5cb3", turquesa: "#22cdbb", naranja: "#ff8b3d", lila: "#9b7bff", luzDelCielo: "#9fd8ff",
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
  recordar(lugares, [peso, lugar.ancho, lugar.max, lugar.renglones, lugar.alto, texto].join(" "), () => acomodar(texto, lugar, medidor(c, peso)));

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

/* ------------------------------------------------------------------- el fondo */

export interface Fondo {
  /** De dónde sale la luz. */
  readonly x: number;
  readonly y: number;
  readonly noche: string;
  readonly luz: string;
  /** Con el cielo de estrellas, para el USDC. */
  readonly estrellas?: boolean;
}

/** La noche con sus rayos, que giran despacio, y la luz detrás de lo que importa. */
export function pintarFondo(c: Pincel, { ancho, alto }: Medida, { x, y, noche, luz, estrellas }: Fondo, t: number, fuerza = 1): void {
  c.fillStyle = noche;
  c.fillRect(0, 0, ancho, alto);
  const largo = ancho + alto, RAYOS = 14;
  c.save();
  c.translate(x, y);
  c.rotate(t * 0.07);
  c.fillStyle = luz;
  c.globalAlpha = 0.13 * fuerza;
  c.beginPath();
  for (let i = 0; i < RAYOS; i++) {
    const a = (i / RAYOS) * Math.PI * 2, b = a + 0.21;
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * largo, Math.sin(a) * largo);
    c.lineTo(Math.cos(b) * largo, Math.sin(b) * largo);
    c.closePath();
  }
  c.fill();
  c.restore();
  if (estrellas) cieloDeEstrellas(c, ancho, alto, t);
  const radio = Math.max(ancho, alto) * 0.42, halo = c.createRadialGradient(x, y, 0, x, y, radio);
  halo.addColorStop(0, luz);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  c.save();
  c.globalAlpha = (0.36 + 0.05 * Math.sin(t * 2.4)) * fuerza;
  c.fillStyle = halo;
  c.fillRect(0, 0, ancho, alto);
  c.restore();
}

/** Las estrellas que titilan, una constelación que se dibuja y una fugaz. */
function cieloDeEstrellas(c: Pincel, ancho: number, alto: number, t: number): void {
  c.save();
  for (let i = 0; i < 90; i++) {
    const lado = azar(i, 1) < 0.2 ? 6 : 3;
    c.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(t * (0.8 + azar(i, 2)) + i));
    c.fillStyle = azar(i, 3) < 0.3 ? COLOR.luzDelCielo : "#ffffff";
    c.fillRect(Math.round(azar(i, 4) * ancho), Math.round(azar(i, 5) * alto * 0.75), lado, lado);
  }
  const puntos = [[0.06, 0.2], [0.17, 0.12], [0.27, 0.19], [0.21, 0.31], [0.08, 0.34]].map(([a = 0, b = 0]) => [a * ancho, b * alto] as const);
  const lleva = entre01(t / 1.6) * puntos.length;
  c.strokeStyle = COLOR.luzDelCielo;
  c.lineWidth = 3;
  puntos.forEach(([x, y], i) => {
    const [x1, y1] = puntos[(i + 1) % puntos.length] as readonly [number, number], k = entre01(lleva - i);
    if (k <= 0) return;
    c.globalAlpha = 0.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(mezcla(x, x1, k), mezcla(y, y1, k));
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = "#ffffff";
    c.fillRect(Math.round(x) - 5, Math.round(y) - 5, 10, 10);
  });
  const k = (t % 2.3) / 0.6;
  if (k < 1) for (let i = 0; i < 9; i++) {
    c.globalAlpha = (1 - i / 9) * (1 - k * 0.5);
    c.fillStyle = "#ffffff";
    c.fillRect(Math.round(ancho * (0.95 - k * 0.45) + i * 9), Math.round(alto * (0.05 + k * 0.16) - i * 5), 6, 6);
  }
  c.restore();
}

const PAPELES = [COLOR.amarillo, "#fff6e9", COLOR.amarillo, COLOR.magenta, COLOR.turquesa, COLOR.lila, COLOR.naranja];

/** Los papelitos. Primero salen todos de un golpe desde `x, y`, y después siguen cayendo de arriba. Cerca de `libre`, donde hay algo para leer, se apagan. */
export function papelitos(c: Pincel, { ancho, alto }: Medida, t: number, desde: { x: number; y: number }, libre?: { readonly x: number; readonly y: number; readonly ancho: number; readonly alto: number }): void {
  c.save();
  const papel = (i: number, x: number, y: number): void => {
    const lejos = libre ? Math.hypot(Math.max(libre.x - x, 0, x - libre.x - libre.ancho), Math.max(libre.y - y, 0, y - libre.y - libre.alto)) : Infinity;
    if (lejos < 14) return;
    c.globalAlpha = Math.min(1, (lejos - 14) / 40);
    const vuelta = t * (3 + azar(i, 11) * 5) + i, lado = 10 + azar(i, 12) * 12;
    c.setTransform(1, 0, 0, 1, Math.round(x), Math.round(y));
    c.rotate(azar(i, 13) * 3 + t * (azar(i, 14) - 0.5) * 3);
    c.fillStyle = PAPELES[i % PAPELES.length] as string;
    c.fillRect(-lado / 2, (-lado / 2) * Math.cos(vuelta), lado, Math.max(3, Math.abs(lado * 0.8 * Math.cos(vuelta))));
  };
  const escala = alto / 1280 + ancho / 1440;
  for (let i = 0; i < 90; i++) {
    const a = -Math.PI / 2 + (azar(i, 15) - 0.5) * 2.6, v = (500 + azar(i, 16) * 900) * escala;
    // El aire los frena enseguida, y después bajan flotando.
    const x = desde.x + Math.cos(a) * v * (1 - Math.exp(-2.6 * t)) * 0.42 + Math.sin(t * 2 + i) * 14, y = desde.y + Math.sin(a) * v * (1 - Math.exp(-2.6 * t)) * 0.5 + t * t * 26 + t * 80;
    if (y < alto + 30) papel(i, x, y);
  }
  for (let i = 90; i < 130; i++) {
    const cae = 190 + azar(i, 17) * 170, y = ((azar(i, 18) * (alto + 200) + t * cae) % (alto + 200)) - 100;
    // Los de arriba entran cayendo: al principio no hay ninguno en el medio.
    if (y < t * cae - 40) papel(i, azar(i, 19) * ancho + Math.sin(t * 1.6 + i) * 24, y);
  }
  c.restore();
}

/** El polvo en cuadritos que salta cuando algo cae. `k` va de 0 a 1. */
export function polvo(c: Pincel, x: number, y: number, ancho: number, k: number, celda: number, color: string = COLOR.crema): void {
  if (k <= 0 || k >= 1) return;
  c.save();
  c.fillStyle = color;
  for (let i = 0; i < 26; i++) {
    const lado = i % 2 ? 1 : -1, lejos = (0.46 + azar(i, 21) * 0.6 * llega(k)) * ancho, alto = azar(i, 22) * 190 * k * (1 - k) * 2, d = Math.max(1, Math.round(celda * (1 - k) * (0.5 + azar(i, 23))));
    c.globalAlpha = 1 - k * 0.6;
    c.fillRect(Math.round((x + lado * lejos) / 4) * 4, Math.round((y - alto) / 4) * 4, d, d);
  }
  c.restore();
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

/** La pantalla se cierra en cuadritos (`k` de 0 a 1) o se abre (`k` de 1 a 0), desde el medio para afuera. */
export function telon(c: Pincel, { ancho, alto }: Medida, k: number, color: string = COLOR.noche): void {
  if (k <= 0) return;
  const lado = 80, columnas = Math.ceil(ancho / lado), filas = Math.ceil(alto / lado), lejos = Math.hypot(columnas, filas) / 2;
  c.fillStyle = color;
  for (let j = 0; j < filas; j++) for (let i = 0; i < columnas; i++) {
    const d = Math.hypot(i + 0.5 - columnas / 2, j + 0.5 - filas / 2) / lejos, mio = entre01(k * 1.9 - d * 0.9);
    const m = mio > 0.94 ? lado : Math.ceil(lado * mio);
    if (m > 0) c.fillRect(i * lado + Math.floor((lado - m) / 2), j * lado + Math.floor((lado - m) / 2), m, m);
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
