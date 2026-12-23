/**
 * El premio pintado en un lienzo, para la foto, el video y el show. La imagen tiene que estar antes: `cargarPremios` la trae, y se la
 * llama donde ya se espera lo demás. Si no llegó, va la silueta de su color.
 */

import type { Pintable } from "./dibujos";
import { CUADRO, DOBLE, imagenDe, LADO, OJOS } from "./imagen";

/** Una imagen que viene en camino: cuándo llega (o falla), y hasta cuándo se la espera. */
interface EnCamino {
  readonly llega: Promise<boolean>;
  readonly alcanza: Promise<unknown>;
}
/** Cuál de las dos imágenes de un premio: la de siempre o la grande. */
type Cual = "src" | "grande";
/** Las imágenes ya listas para pintar, y las que vienen en camino, por su dirección. */
const listas = new Map<string, CanvasImageSource>(), bajando = new Map<string, EnCamino>();

/** Cuánto más grande es el cuadrado que se pide que el premio que sale: alrededor va el aire de su sombra. */
export const AIRE = 43 / 38;

/** Lo más que se espera, en milisegundos: por un premio no se frena ni la foto ni el anuncio de quien ganó. */
export const PLAZO = 3_000;

const traer = async (cual: Pintable, de: Cual): Promise<void> => {
  const img = new Image();
  img.src = imagenDe(cual)[de];
  await img.decode();
  listas.set(imagenDe(cual)[de], img);
};

function pedir(cual: Pintable, plazo: number, de: Cual = "src"): EnCamino {
  const donde = imagenDe(cual)[de], ya = bajando.get(donde);
  if (ya) return ya;
  const llega = traer(cual, de).then(() => true, () => false).finally(() => bajando.delete(donde)), nueva = { llega, alcanza: Promise.race([llega, new Promise((r) => setTimeout(r, plazo))]) };
  bajando.set(donde, nueva);
  return nueva;
}

/**
 * Trae las imágenes de unos premios. Nunca falla: el que no llega a tiempo sale con su silueta. El plazo de cada una corre desde que se la
 * pidió, así quien la espera después no lo espera entero otra vez, y si falló la próxima vez se vuelve a pedir. Con `grandes` trae también
 * la del doble de lado: es para el video y el show, donde el premio se pinta más grande que su imagen.
 */
export async function cargarPremios(cuales: Iterable<Pintable>, plazo = PLAZO, grandes = false): Promise<void> {
  if (typeof Image === "undefined") return;
  const van = [...new Set(cuales)].flatMap((c) => (grandes ? (["src", "grande"] as const) : (["src"] as const)).map((de) => [c, de] as const));
  await Promise.all(van.filter(([c, de]) => !listas.has(imagenDe(c)[de])).map(([c, de]) => pedir(c, plazo, de).alcanza));
}

/** Cuando la imagen de un premio llega de verdad, tarde lo que tarde. Da `false` si no llegó. Para completar una silueta que ya se ve. */
export function cuandoLlegue(cual: Pintable): Promise<boolean> {
  if (premioListo(cual)) return Promise.resolve(true);
  return typeof Image === "undefined" ? Promise.resolve(false) : pedir(cual, PLAZO).llega;
}

/** Si la imagen de un premio ya está para pintarla. */
export const premioListo = (cual: Pintable): boolean => listas.has(imagenDe(cual).src);

type Pincel = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "scale" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke" | "drawImage" | "fillStyle" | "strokeStyle" | "lineWidth" | "lineJoin" | "imageSmoothingEnabled" | "imageSmoothingQuality">;

/** El camino de una silueta: rondas de pasos, `M12 4l3 5-2 8z`. */
function trazar(c: Pincel, silueta: string): void {
  for (const ronda of silueta.split("z").filter(Boolean)) {
    const n = (ronda.match(/-?\d+/g) ?? []).map(Number);
    let [x = 0, y = 0] = n;
    c.moveTo(x, y);
    for (let i = 2; i < n.length; i += 2) c.lineTo((x += n[i] ?? 0), (y += n[i + 1] ?? 0));
    c.closePath();
  }
}

/**
 * Pinta un premio en el cuadrado de lado `lado` que empieza en `x, y`, sin fondo y con un poco de aire alrededor. Con `ojos: "cerrados"`
 * sale parpadeando. Para el video, `reverso` es la otra cara de la moneda del USDC. Dice si salió con su imagen.
 */
export function pintarPremio(c: Pincel, cual: Pintable, x: number, y: number, lado: number, ojos: "abiertos" | "cerrados" = "abiertos"): boolean {
  if (lado <= 0) return false;
  // La grande solo si está y hace falta: achicada no se ve mejor.
  const de = imagenDe(cual), grande = lado > LADO ? listas.get(de.grande) : undefined, img = grande ?? listas.get(de.src), k = lado / LADO, g = grande ? DOBLE : 1;
  c.save();
  if (img) {
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(img, 0, 0, LADO * g, LADO * g, x, y, lado, lado);
    if (ojos === "cerrados") c.drawImage(img, 0, OJOS * g, de.ancho * g, de.alto * g, x + de.x * k, y + de.y * k, de.ancho * k, de.alto * k);
  } else {
    c.translate(x, y);
    c.scale(lado / CUADRO, lado / CUADRO);
    c.fillStyle = c.strokeStyle = de.color;
    c.lineWidth = 2;
    c.lineJoin = "round";
    c.beginPath();
    trazar(c, de.silueta);
    c.fill("evenodd");
    c.stroke();
  }
  c.restore();
  return img !== undefined;
}
