/**
 * La carrera sin WebGL: cada persona montada en su llama, en un solo dibujo. La llama es la lanuda de hoy, la imagen en pleno salto que ya
 * acompaña al resto del sitio (`public/llama/`), con el pelaje y el color de manta que esa persona tiene en el 3D.
 *
 * Nada sale del resultado: los colores van por el puesto en la lista, como en la carrera de verdad. No se leen píxeles, porque hay
 * navegadores que los devuelven cambiados: la lana y la manta se tiñen con mezclas del lienzo. Si la imagen no llega, va su silueta.
 */
import { enUnRato } from "../../otra-vez";
import { imagenDeLlama, type TamanoDeLlama } from "../../ui/llama-lanuda";
import { SILUETAS } from "../../ui/llama-lanuda-datos";

/** El lado del cuadro de la imagen: todas las medidas de acá van en esos píxeles. */
const CUADRO = 480;
export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** Lo que se recorta: la llama entera con quien la monta, sin el aire de los costados. Abajo terminan sus patas. */
export const CAJA: Caja = { x: 106, y: 34, w: 268, h: 358 };
/** Lo mismo con el aire que piden los brazos en alto de quien ganó. */
export const CAJA_GANA: Caja = { x: 52, y: -64, w: 322, h: 456 };
/** El cuadrado de quien monta: el medio, dónde apoya y su lado. Lo de abajo queda detrás del lomo: está sentado, no parado encima. */
export const JINETE = { x: 203, y: 270, lado: 216 } as const;

/** Los pelajes de la carrera en 3D (`llamas/llama.ts`), en el mismo orden. Ese archivo trae el dibujo de antes, y acá no se puede. */
const PELAJES = [0xf3ead8, 0xa0683a, 0xe4c99a, 0x7a5140, 0xc2bab0, 0x8a5a3c, 0xefe3cc, 0x6e4a36] as const;
/** El pelaje que ya trae la imagen. */
const CREMA = 0xf3ead8;
/** Los colores de cada persona, los del 3D con la cara nueva: sin el amarillo, que es solo de quien gana. El primero es el de la imagen. */
const MANTAS = ["#ff5cb3", "#ff8b3d", "#17c3b2", "#9b7bff"] as const;

type Punto = readonly [x: number, y: number];
const MANTA: readonly Punto[] = [[173, 239], [182, 229], [260, 221], [257, 231], [251, 239], [247, 262], [251, 314], [172, 322], [166, 286], [165, 262], [169, 246]];
/** Las franjas rosadas de la manta, y la del collar. */
const FRANJAS: readonly (readonly Punto[])[] = [
  [[173, 239], [182, 229], [260, 221], [257, 229]],
  [[170, 244], [253, 235], [247, 256], [166, 263]],
  [[167, 301], [249, 294], [250, 300], [169, 307]],
  [[255, 237], [290, 244], [325, 238], [327, 250], [290, 256], [254, 250]],
];
const COLLAR: readonly Punto[] = [[254, 235], [290, 242], [326, 234], [333, 268], [318, 275], [259, 278]];
/** Los pompones y el brillo de los ojos no son lana. */
const REDONDOS: readonly (readonly [x: number, y: number, r: number])[] = [[251, 74, 15], [261, 91, 7], [301, 62, 15], [273, 114, 4], [331, 103, 4]];

const canal = (c: number, cual: number): number => (c >> (16 - 8 * cual)) & 255;
/** El color que, multiplicado por la lana de la imagen, da ese pelaje. */
const tinte = (pelaje: number): string => `rgb(${[0, 1, 2].map((i) => Math.min(255, Math.round((255 * canal(pelaje, i)) / canal(CREMA, i)))).join(" ")})`;

const contorno = (c: CanvasRenderingContext2D, puntos: readonly Punto[]): void => {
  puntos.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};

/**
 * Pide una imagen. Si no baja, la pide otra vez en el mismo elemento (`otra-vez.ts`): quien esperaba su `load` se entera igual, aunque tarde. La
 * que va en la página se deja de pedir cuando sale de ella.
 */
export function pedirImagen(src: string, enLaPagina?: HTMLImageElement): HTMLImageElement {
  const img = enLaPagina ?? new Image();
  let vez = 0;
  img.addEventListener("error", () => enUnRato(() => (img.src = src), vez++, enLaPagina));
  img.decoding = "async";
  img.src = src;
  return img;
}

/**
 * Pinta algo ya hecho, una imagen o un retrato, y dice si salió. Un lienzo no deja pintar una imagen rota ni un lienzo vacío: lanza, y eso
 * cortaba el juego entero con la sala mirando. Quien llama pone la silueta o la figura en su lugar.
 */
export function sePinto(c: CanvasRenderingContext2D, pintar: () => void): boolean {
  c.save();
  try {
    pintar();
    return true;
  } catch (e) {
    console.warn("[mundo] una imagen no se pudo pintar: va su silueta", e);
    return false;
  } finally {
    c.restore();
  }
}

const imagenes = new Map<TamanoDeLlama, HTMLImageElement>();
/** La imagen de la llama en ese tamaño. Se pide una sola vez por página. */
export function pedirLlama(tamano: TamanoDeLlama): HTMLImageElement {
  let img = imagenes.get(tamano);
  if (!img) {
    img = pedirImagen(imagenDeLlama("anima", tamano));
    imagenes.set(tamano, img);
  }
  return img;
}
const lista = (tamano: TamanoDeLlama): HTMLImageElement | null => {
  const img = pedirLlama(tamano);
  return img.complete && img.naturalWidth > 0 ? img : null;
};

/** Hasta cuántos píxeles de alto alcanza la imagen chica. */
const ALCANZA_LA_CHICA = 170;
const vestidas = new Map<string, HTMLCanvasElement>();

/** La llama de esa persona, con su pelaje y su manta, recortada a `CAJA`. Hay treinta y dos distintas como mucho: cada una se hace una vez. */
function vestida(tamano: TamanoDeLlama, img: HTMLImageElement, persona: number): HTMLCanvasElement | null {
  const lana = persona % PELAJES.length, manta = persona % MANTAS.length, cual = `${tamano} ${lana} ${manta}`, ya = vestidas.get(cual);
  if (ya) return ya;
  const k = img.naturalWidth / CUADRO, l = document.createElement("canvas");
  l.width = Math.round(CAJA.w * k);
  l.height = Math.round(CAJA.h * k);
  const c = l.getContext("2d");
  if (!c) return null;
  const enCuadro = (): void => c.setTransform(k, 0, 0, k, -CAJA.x * k, -CAJA.y * k);
  const tenir = (modo: GlobalCompositeOperation, color: string, donde: () => void, regla?: CanvasFillRule): void => {
    c.save();
    c.beginPath();
    donde();
    c.clip(regla);
    c.globalCompositeOperation = modo;
    c.fillStyle = color;
    c.fillRect(0, 0, CUADRO, CUADRO);
    c.restore();
  };
  enCuadro();
  c.drawImage(img, 0, 0, CUADRO, CUADRO);
  if (lana) {
    tenir("multiply", tinte(PELAJES[lana] ?? CREMA), () => {
      c.rect(0, 0, CUADRO, CUADRO);
      contorno(c, MANTA);
      contorno(c, COLLAR);
      for (const [x, y, r] of REDONDOS) {
        c.moveTo(x + r, y);
        c.arc(x, y, r, 0, 2 * Math.PI);
      }
    }, "evenodd");
  }
  if (manta) tenir("hue", MANTAS[manta] ?? MANTAS[0], () => FRANJAS.forEach((f) => contorno(c, f)));
  // Lo teñido también pintó alrededor: queda solo lo que tapa la llama.
  c.globalCompositeOperation = "destination-in";
  c.drawImage(img, 0, 0, CUADRO, CUADRO);
  vestidas.set(cual, l);
  return l;
}

/** Quien monta tiene una pierna de este lado, sobre la manta: sin ella parecía asomado detrás de la llama. */
function pierna(c: CanvasRenderingContext2D): void {
  const trazo = (color: string, ancho: number, puntos: readonly Punto[]): void => {
    c.strokeStyle = color;
    c.lineWidth = ancho;
    c.beginPath();
    puntos.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  c.lineCap = c.lineJoin = "round";
  trazo("#2c2348", 25, [[206, 236], [229, 262], [221, 292]]);
  trazo("#473a75", 17, [[206, 235], [229, 261], [221, 290]]);
  trazo("#1d1729", 20, [[220, 303], [235, 305]]);
  trazo("#f6efe2", 6, [[214, 311], [239, 312]]);
}

/**
 * Pinta a alguien en su llama en un lienzo de `alto` píxeles que muestra `caja`. `persona` es su puesto en la lista. `jinete` pinta su figura
 * en el cuadrado que se le da: va primero, así el lomo tapa lo de abajo y el cuello pasa por delante.
 */
export function pintarEnLlama(c: CanvasRenderingContext2D, alto: number, persona: number, jinete: (x: number, y: number, lado: number) => void, caja: Caja = CAJA): void {
  const k = alto / caja.h, lado = JINETE.lado * k;
  c.imageSmoothingQuality = "high";
  jinete((JINETE.x - caja.x) * k - lado / 2, (JINETE.y - caja.y) * k - lado, lado);
  const quiere: TamanoDeLlama = CAJA.h * k > ALCANZA_LA_CHICA ? "grande" : "chica", otra: TamanoDeLlama = quiere === "grande" ? "chica" : "grande";
  const suya = lista(quiere), va = suya ? quiere : otra, img = suya ?? lista(otra);
  let salio = false;
  if (img) {
    sePinto(c, () => {
      const dibujo = vestida(va, img, persona);
      if (!dibujo) return;
      c.drawImage(dibujo, (CAJA.x - caja.x) * k, (CAJA.y - caja.y) * k, CAJA.w * k, CAJA.h * k);
      salio = true;
    });
  }
  c.save();
  c.setTransform(k, 0, 0, k, -caja.x * k, -caja.y * k);
  if (!salio && typeof Path2D === "function") {
    c.save();
    c.scale(CUADRO / 128, CUADRO / 128);
    c.fillStyle = "#ecdfcb";
    c.fill(new Path2D(SILUETAS.anima), "evenodd");
    c.restore();
    c.fillStyle = MANTAS[persona % MANTAS.length] ?? MANTAS[0];
    c.beginPath();
    contorno(c, MANTA);
    c.fill();
  }
  pierna(c);
  c.restore();
}

/** Avisa cuando llega cada imagen que falta, para volver a pintar a la gente. Devuelve cómo dejar de esperar. */
export function alLlegarLaLlama(f: () => void): () => void {
  const faltan = (["chica", "grande"] as const).filter((t) => !lista(t)).map(pedirLlama);
  for (const img of faltan) img.addEventListener("load", f);
  return () => {
    for (const img of faltan) img.removeEventListener("load", f);
  };
}
