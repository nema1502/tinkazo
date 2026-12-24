/**
 * El logo de la marca: se elige una imagen cualquiera y la página la achica sola hasta que pese lo que acepta el modelo,
 * en webp o png. El achicado va detrás de dependencias para poder probarlo sin un canvas de verdad.
 */

import type { TipoDeLogo } from "./estado";

/** El mismo número que el tope del logo del modelo. */
export const MAXIMO_DEL_LOGO = 40 * 1024;
/** Una imagen más pesada que esto no se abre: no se puede dibujar sin trabar la página. */
export const MAXIMO_DE_ENTRADA = 15 * 1024 * 1024;
const LADOS = [512, 384, 256, 192, 128, 96];
const CALIDADES = [0.9, 0.75, 0.6];
/** Un dibujo vectorial no tiene tamaño propio que respetar: se dibuja con su lado mayor en este número. */
const LADO_DEL_VECTORIAL = 512;
/** La placa de un logo claro: la noche de los juegos, con este aire alrededor y las puntas redondas, en partes de su lado menor. */
const PLACA_OSCURA = { color: "#171126", aire: 0.14, punta: 0.18 } as const;

export interface DepsDelLogo<I> {
  abrir: (archivo: Blob) => Promise<{ imagen: I; ancho: number; alto: number } | null>;
  /** Dibuja la imagen en ese tamaño y la escribe en ese tipo. Con `blanco` rellena el fondo antes de dibujar. Con `oscuro` va sobre su placa de noche. */
  dibujar: (imagen: I, ancho: number, alto: number, tipo: string, calidad: number, blanco: boolean, oscuro: boolean) => Promise<Blob | null>;
  bytes: (blob: Blob) => Promise<Uint8Array>;
}

export interface LogoAchicado {
  tipo: "image/webp" | "image/png";
  datos: string;
}

/** Los bytes en base64, por tramos para no pasarse del largo que aguanta una sola llamada. */
export function base64DeBytes(bytes: Uint8Array): string {
  let salida = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    salida += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(salida);
}

/** Las medidas de un dibujo vectorial: las de su viewBox y, si no las tiene, las de su ancho y su alto. Null si no hay. */
export function medidasDeVectorial(texto: string): { ancho: number; alto: number } | null {
  const caja = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/iu.exec(texto);
  const [ancho, alto] = caja ? [Number(caja[1]), Number(caja[2])] : [0, 0];
  if (ancho > 0 && alto > 0) return { ancho, alto };
  const w = /\bwidth\s*=\s*["']\s*([\d.]+)/iu.exec(texto);
  const h = /\bheight\s*=\s*["']\s*([\d.]+)/iu.exec(texto);
  const [a, b] = [Number(w?.[1]), Number(h?.[1])];
  return a > 0 && b > 0 ? { ancho: a, alto: b } : null;
}

/**
 * Achica el logo hasta que pese `MAXIMO_DEL_LOGO` o menos. Prueba lados cada vez más chicos, cada uno en webp con tres
 * calidades y después en png, y se queda con el primero que entra. Nunca agranda una imagen común, y siempre la dibuja de
 * nuevo (así no viajan los datos que trae adentro una foto). Un vectorial se dibuja con su lado mayor en 512. Null si no
 * se abre, pesa de más o ninguna medida entra.
 */
export async function achicarLogo<I>(archivo: Blob, deps: DepsDelLogo<I>, opciones: { blanco?: boolean; oscuro?: boolean } = {}): Promise<LogoAchicado | null> {
  if (archivo.size > MAXIMO_DE_ENTRADA) return null;
  const abierta = await deps.abrir(archivo);
  if (!abierta || !(abierta.ancho > 0) || !(abierta.alto > 0)) return null;
  const vectorial = archivo.type === "image/svg+xml";
  const mayor = Math.max(abierta.ancho, abierta.alto);
  const blanco = opciones.blanco === true, oscuro = opciones.oscuro === true;
  for (const lado of LADOS) {
    const escala = vectorial ? lado / mayor : Math.min(1, lado / mayor);
    const ancho = Math.max(1, Math.round(abierta.ancho * escala));
    const alto = Math.max(1, Math.round(abierta.alto * escala));
    const intentos: Array<[string, number]> = [...CALIDADES.map((c): [string, number] => ["image/webp", c]), ["image/png", 1]];
    for (const [tipo, calidad] of intentos) {
      const blob = await deps.dibujar(abierta.imagen, ancho, alto, tipo, calidad, blanco, oscuro);
      // El tipo que vale es el que escribió el navegador: uno que no sabe webp devuelve png.
      if (!blob || (blob.type !== "image/webp" && blob.type !== "image/png") || blob.size > MAXIMO_DEL_LOGO) continue;
      return { tipo: blob.type, datos: base64DeBytes(await deps.bytes(blob)) };
    }
  }
  return null;
}

/** Los bytes de un logo guardado, para volver a dibujarlo (por ejemplo sobre fondo blanco). Null si los datos están rotos. */
export function blobDeLogo(logo: { tipo: TipoDeLogo; datos: string }): Blob | null {
  try {
    const texto = atob(logo.datos);
    const bytes = new Uint8Array(texto.length);
    for (let i = 0; i < texto.length; i += 1) bytes[i] = texto.charCodeAt(i);
    return new Blob([bytes], { type: logo.tipo });
  } catch {
    return null;
  }
}

/** Lo que usa la página: createImageBitmap con respaldo en una imagen común, y un canvas del tamaño pedido. */
export function depsDelNavegador(): DepsDelLogo<CanvasImageSource> {
  return {
    abrir: async (archivo) => {
      const vectorial = archivo.type === "image/svg+xml";
      if (!vectorial) {
        try {
          const mapa = await createImageBitmap(archivo);
          return { imagen: mapa, ancho: mapa.width, alto: mapa.height };
        } catch {
          /* algunos navegadores no abren ciertos tipos así: se prueba con una imagen común */
        }
      }
      const direccion = URL.createObjectURL(archivo);
      try {
        const imagen = new Image();
        imagen.src = direccion;
        await imagen.decode();
        const propias = imagen.naturalWidth > 0 && imagen.naturalHeight > 0;
        const medidas = propias
          ? { ancho: imagen.naturalWidth, alto: imagen.naturalHeight }
          : vectorial
            ? medidasDeVectorial(await archivo.text()) ?? { ancho: LADO_DEL_VECTORIAL, alto: LADO_DEL_VECTORIAL }
            : null;
        return medidas ? { imagen, ...medidas } : null;
      } catch {
        return null;
      } finally {
        URL.revokeObjectURL(direccion);
      }
    },
    dibujar: (imagen, ancho, alto, tipo, calidad, blanco, oscuro) =>
      new Promise((resolver) => {
        const lienzo = document.createElement("canvas");
        const menor = Math.min(ancho, alto), aire = oscuro ? Math.max(2, Math.round(menor * PLACA_OSCURA.aire)) : 0;
        const w = ancho + 2 * aire, h = alto + 2 * aire;
        lienzo.width = w;
        lienzo.height = h;
        const contexto = lienzo.getContext("2d");
        if (!contexto) return resolver(null);
        if (oscuro) {
          // Con arcos: los navegadores de hace unos años no traen `roundRect`.
          const r = Math.round(menor * PLACA_OSCURA.punta);
          contexto.fillStyle = PLACA_OSCURA.color;
          contexto.beginPath();
          contexto.moveTo(r, 0);
          contexto.arcTo(w, 0, w, h, r);
          contexto.arcTo(w, h, 0, h, r);
          contexto.arcTo(0, h, 0, 0, r);
          contexto.arcTo(0, 0, w, 0, r);
          contexto.fill();
        } else if (blanco) {
          contexto.fillStyle = "#ffffff";
          contexto.fillRect(0, 0, w, h);
        }
        contexto.drawImage(imagen, aire, aire, ancho, alto);
        lienzo.toBlob((blob) => resolver(blob), tipo, calidad);
      }),
    bytes: async (blob) => new Uint8Array(await blob.arrayBuffer()),
  };
}

/** El lado del lienzo donde se lee un logo para decidir su placa: alcanza para ver sus píxeles y no traba nada. */
const LADO_DE_LECTURA = 64;

/** Los píxeles de un logo, en chico salvo que se pida otro lado. Null si no se puede leer. */
async function pixelesDe(logo: { tipo: TipoDeLogo; datos: string }, lado = LADO_DE_LECTURA): Promise<ImageData | null> {
  const imagen = new Image();
  imagen.src = ["data:", logo.tipo, ";base64,", logo.datos].join("");
  await imagen.decode();
  const mayor = Math.max(imagen.naturalWidth, imagen.naturalHeight);
  if (!(mayor > 0)) return null;
  const e = Math.min(1, lado / mayor);
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * e));
  lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * e));
  const c = lienzo.getContext("2d", { willReadFrequently: true });
  c?.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  return c?.getImageData(0, 0, lienzo.width, lienzo.height) ?? null;
}

/**
 * Si el logo es claro sobre transparente y por eso va sobre la placa oscura, con la misma decisión de la foto para compartir
 * (`logoClaro`). Uno que ya trae su propia placa, blanca y con las esquinas redondas o en círculo, se lee en todos lados y no necesita otra.
 * Si no se puede leer, no lo es: va sobre la placa blanca. Esos módulos se traen recién ahora.
 */
export async function logoEsClaro(logo: { tipo: TipoDeLogo; datos: string }): Promise<boolean> {
  try {
    const { logoClaro } = await import("../../foto/marca"), leido = await pixelesDe(logo);
    if (leido === null || !logoClaro(leido.data)) return false;
    const { formaDe } = await import("../../logo-apoyo"), { data: d, width: w, height: h } = leido;
    // Con la punta transparente, la forma se comparó punto por punto: no es un dibujo claro con huecos.
    return d[(w + 1) * 4 + 3]! > 127 || formaDe({ d, w, h }) === "suelto";
  } catch {
    return false;
  }
}

/** Si esos píxeles ya son un logo sobre su placa de noche: la punta transparente, y el medio de dos de sus bordes de ese color. */
export function traePlaca({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): boolean {
  const en = (x: number, y: number): number[] => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)], noche = [1, 3, 5].map((i) => parseInt(PLACA_OSCURA.color.slice(i, i + 2), 16));
  const esDeNoche = (p: number[]): boolean => (p[3] ?? 0) > 230 && noche.every((v, i) => Math.abs(v - (p[i] ?? 0)) < 16);
  return (en(0, 0)[3] ?? 255) < 128 && esDeNoche(en(width >> 1, 0)) && esDeNoche(en(0, height >> 1));
}
/** Se mira a tamaño real: en chico, a uno muy ancho la punta redonda le quedaba en un solo píxel y no se notaba. Los guardados miden menos de 700. */
export const logoConPlaca = (logo: { tipo: TipoDeLogo; datos: string }): Promise<boolean> => pixelesDe(logo, 1_024).then((p) => p !== null && traePlaca(p), () => false);
