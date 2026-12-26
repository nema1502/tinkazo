/**
 * El premio pintado en un lienzo, para la foto, el video y el show. La imagen tiene que estar antes: `cargarPremios` la trae, y se la
 * llama donde ya se espera lo demás. Si no llegó, va la silueta de su color.
 */

import { enUnRato } from "../otra-vez";
import type { Pintable } from "./dibujos";
import { CUADRO, DOBLE, imagenDe, LADO, OJOS } from "./imagen";

/** Una imagen que viene en camino: cuándo llega (o falla), y hasta cuándo se la espera. */
interface EnCamino {
  readonly llega: Promise<boolean>;
  readonly alcanza: Promise<unknown>;
}
/** Las imágenes ya listas para pintar, y las que vienen en camino, por su dirección. */
const listas = new Map<string, CanvasImageSource>(), bajando = new Map<string, EnCamino>();

/** Cuánto más grande es el cuadrado que se pide que el premio que sale: alrededor va el aire de su sombra. */
export const AIRE = 43 / 38;

/** Lo más que se espera, en milisegundos: por un premio no se frena ni la foto ni el anuncio de quien ganó. */
export const PLAZO = 3_000;

const traer = async (donde: string): Promise<void> => {
  const img = new Image();
  img.src = donde;
  await img.decode();
  listas.set(donde, img);
};

function pedir(donde: string, plazo: number): EnCamino {
  const ya = bajando.get(donde);
  if (ya) return ya;
  const llega = traer(donde).then(() => true, () => false).finally(() => bajando.delete(donde)), nueva = { llega, alcanza: Promise.race([llega, new Promise((r) => setTimeout(r, plazo))]) };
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
  const van = [...cuales].map(imagenDe).flatMap((i) => (grandes ? [i.src, i.grande] : [i.src]));
  await Promise.all(van.filter((donde) => !listas.has(donde)).map((donde) => pedir(donde, plazo).alcanza));
}

/**
 * Cuando la imagen de un premio llega de verdad, tarde lo que tarde: si no baja se pide otra vez (`otra-vez.ts`), mientras `lugar` siga en la
 * página. Para completar una silueta que ya se ve. Si nunca llega, no contesta.
 */
export async function cuandoLlegue(cual: Pintable, lugar?: Node, vez = 0): Promise<void> {
  while (!premioListo(cual) && !(await pedir(imagenDe(cual).src, PLAZO).llega)) await new Promise<void>((r) => enUnRato(r, vez++, lugar));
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
