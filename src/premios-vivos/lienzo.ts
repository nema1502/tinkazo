/**
 * El premio pintado en un lienzo, para la foto, el video y el show. La imagen tiene que estar antes: `cargarPremios` la trae, y se la
 * llama donde ya se espera lo demás. Si no llegó, va la silueta de su color.
 */

import type { Pintable } from "./dibujos";
import { CUADRO, imagenDe, LADO, OJOS } from "./imagen";

/** Las imágenes ya listas para pintar, y las que vienen en camino. */
const listas = new Map<Pintable, CanvasImageSource>(), bajando = new Map<Pintable, Promise<void>>();

/** Cuánto más grande es el cuadrado que se pide que el premio que sale: alrededor va el aire de su sombra. */
export const AIRE = 43 / 38;

/** Lo más que se espera, en milisegundos: por un premio no se frena ni la foto ni el anuncio de quien ganó. */
export const PLAZO = 3_000;

const traer = async (cual: Pintable): Promise<void> => {
  const img = new Image();
  img.src = imagenDe(cual).src;
  await img.decode();
  listas.set(cual, img);
};

/** Trae las imágenes de unos premios. Nunca falla: el que no llega a tiempo sale con su silueta, y la próxima vez se vuelve a pedir. */
export async function cargarPremios(cuales: Iterable<Pintable>, plazo = PLAZO): Promise<void> {
  if (typeof Image === "undefined") return;
  const van = [...new Set(cuales)].filter((c) => !listas.has(c)).map((c) => {
    const p = bajando.get(c) ?? traer(c).catch(() => undefined).finally(() => bajando.delete(c));
    bajando.set(c, p);
    return p;
  });
  if (van.length) await Promise.race([Promise.all(van), new Promise((r) => setTimeout(r, plazo))]);
}

/** Si la imagen de un premio ya está para pintarla. */
export const premioListo = (cual: Pintable): boolean => listas.has(cual);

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
  const de = imagenDe(cual), img = listas.get(cual), k = lado / LADO;
  c.save();
  if (img) {
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.drawImage(img, 0, 0, LADO, LADO, x, y, lado, lado);
    if (ojos === "cerrados") c.drawImage(img, 0, OJOS, de.ancho, de.alto, x + de.x * k, y + de.y * k, de.ancho * k, de.alto * k);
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
