/**
 * Lo que se ve de un archivo de logo ya armado, y qué apoyo le hace falta en cada pantalla (docs/ux.md, "El logo de la
 * comunidad"). Lo usan la ventana Tu logo, sobre el archivo que exporta, y cada pantalla que muestra el logo, sobre el
 * archivo que le llegó: la muestra y la pantalla no pueden discrepar.
 *
 * Puro salvo `mirarLogo`, que lee los puntos de un lienzo una vez por archivo. No toca la red, no importa `i18n` y no es
 * parte del sorteo. El motor que acomoda una imagen (`logo-motor.ts`) baja aparte, con la ventana.
 */

/** Los puntos de una imagen, como los da `getImageData`. */
export interface Imagen {
  d: Uint8ClampedArray;
  w: number;
  h: number;
}
export type RGB = [number, number, number];
/** Una caja en fracciones de la imagen: x0, y0, x1, y1. */
export type Caja = [number, number, number, number];

export interface Cubo {
  peso: number;
  rgb: RGB;
  luz: number;
  lab: RGB;
}
/** Lo que se sabe de la tinta: colores, contorno, densidad y hasta dónde llega desde el centro. */
export interface Tinta {
  cubos: Cubo[];
  contorno: Cubo[];
  densidad: number;
  radio: number;
  /** Ya es su propia placa: un escudo, el ícono de una aplicación. */
  propia?: boolean;
}

/* ------------------------------------------------------------- color */

export const BLANCO = "#ffffff";
export const OSCURO = "#171126";
/** Un gris sin tinte: no le cambia el color a la marca. Con negro da 4,6 a 1 y con blanco 4,5 a 1. */
export const MEDIO = "#767676";
export const ceñir = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const aRGB = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const aHex = (c: ArrayLike<number>): string =>
  "#" + [0, 1, 2].map((i) => ceñir(Math.round(c[i] ?? 0), 0, 255).toString(16).padStart(2, "0")).join("");
export const lin = (v: number): number => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const luz = (r: number, g: number, b: number): number => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const luzDe = (hex: string): number => luz(...aRGB(hex));
export const contraste = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export function oklab(r0: number, g0: number, b0: number): RGB {
  const r = lin(r0), g = lin(g0), b = lin(b0);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/* ------------------------------------------------------------- la placa */

/** El aire de la placa, en lados cortos: el mismo en los cuatro lados. */
export const AIRE = 0.155;
/** La proporción de la placa libre: la del logo con el mismo aire en los cuatro lados, entre 1 a 3 y 3 a 1. */
export function proporcionLibre(r: number, lleno = false, aire = AIRE): number {
  if (lleno) return ceñir(r, 1 / 3, 3);
  const corto = r >= 1 ? 1 : r, m = (aire * corto) / (1 - 2 * aire);
  return ceñir((r + 2 * m) / (1 + 2 * m), 1 / 3, 3);
}

/* ------------------------------------------------------------- la tinta y su apoyo */

/** Colores, contorno, densidad y hasta dónde llega desde el centro. El contorno manda al elegir el fondo: es lo que toca la placa. */
export function mirarTinta({ d, w, h }: Imagen): Tinta {
  const A = (p: number): number => d[p * 4 + 3]!;
  let llenos = 0, radio = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  const cubos = new Map<number, number[]>(), contorno = new Map<number, number[]>();
  const ancho = Math.max(1, Math.round(Math.max(w, h) / 110));
  const suma = (M: Map<number, number[]>, p: number): void => {
    const i = p * 4, k = ((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4), c = M.get(k) ?? [0, 0, 0, 0];
    c[0]! += 1; c[1]! += d[i]!; c[2]! += d[i + 1]!; c[3]! += d[i + 2]!;
    M.set(k, c);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (A(p) < 128) continue;
      llenos++;
      radio = Math.max(radio, Math.hypot((x + 0.5) / w - 0.5, ((y + 0.5) / h - 0.5) * (h / w)));
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (A(p) < 200) continue;
      suma(cubos, p);
      if (x < ancho || y < ancho || x >= w - ancho || y >= h - ancho || A(p - ancho) < 60 || A(p + ancho) < 60 || A(p - ancho * w) < 60 || A(p + ancho * w) < 60) suma(contorno, p);
    }
  }
  const lista = (M: Map<number, number[]>): Cubo[] => {
    let t = 0;
    for (const c of M.values()) t += c[0]!;
    return [...M.values()]
      .map((c) => {
        const r: RGB = [c[1]! / c[0]!, c[2]! / c[0]!, c[3]! / c[0]!];
        return { peso: c[0]! / (t || 1), rgb: r, luz: luz(...r), lab: oklab(...r) };
      })
      .sort((a, b) => b.peso - a.peso);
  };
  // La densidad se mide en la caja de la tinta: el archivo que viaja trae aire alrededor y un escudo no deja de serlo por eso.
  const C = lista(contorno.size ? contorno : cubos), densidad = x1 < 0 ? 0 : llenos / ((x1 - x0 + 1) * (y1 - y0 + 1)), m = C[0];
  const liso = m ? C.reduce((t, c) => t + (Math.hypot(c.lab[0] - m.lab[0], c.lab[1] - m.lab[1], c.lab[2] - m.lab[2]) < 0.13 ? c.peso : 0), 0) : 0;
  // Un escudo redondo o el ícono de una aplicación ya es su propia placa. Tiene que ser una figura, no una raya.
  const caja = x1 < 0 ? 1 : (x1 - x0 + 1) / (y1 - y0 + 1);
  return { cubos: lista(cubos), contorno: C, densidad, radio: radio || 0.5, propia: densidad > 0.74 && liso > 0.8 && caja > 1 / 8 && caja < 8 };
}
/** Qué parte del contorno se despega del fondo, a 3 a 1 o más. Entre 1,8 y 3 cuenta a medias. */
export function salva(tinta: Pick<Tinta, "contorno">, hex: string): number {
  const L = luzDe(hex);
  let s = 0;
  for (const c of tinta.contorno) s += c.peso * ceñir((contraste(c.luz, L) - 1.8) / 1.2, 0, 1);
  return s;
}

/**
 * Lo que se ve de un archivo ya armado: el color de su placa (una esquina, o arriba al medio si es un círculo) y la caja de
 * la tinta adentro, en fracciones. Sin placa, el color es null y la tinta es lo que no es transparente. Con esto cada
 * pantalla sabe si la placa se pierde en su fondo, y cuánto mide de verdad lo que se ve.
 */
export function placaDe({ d, w, h }: Imagen): { color: string | null; tinta: Caja | null } {
  const en = (x: number, y: number): number => (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
  const L = ([[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2], [w >> 1, Math.round(h * 0.05)], [Math.round(w * 0.05), h >> 1]] as const)
    .map(([x, y]) => en(x, y))
    .filter((i) => d[i + 3]! > 220);
  const i0 = L[0];
  const c = i0 === undefined ? null : [d[i0]!, d[i0 + 1]!, d[i0 + 2]!];
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3]! < 128) continue;
      if (c && Math.max(Math.abs(d[i]! - c[0]!), Math.abs(d[i + 1]! - c[1]!), Math.abs(d[i + 2]! - c[2]!)) < 40) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { color: c && aHex(c), tinta: x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] };
}

/**
 * ¿Hace falta un apoyo detrás de un logo sin fondo? Solo si en esa superficie se pierde. En el show, que cambia todo el
 * tiempo, va siempre: una placa, o un aro de 2 px si el logo ya es su propia placa (un escudo), claro si su borde es oscuro.
 */
export function apoyo(info: Tinta, superficie: string): string | { aro: string } | null {
  const borde = info.contorno[0];
  if (info.propia && borde) {
    if (superficie === "escena") return { aro: borde.luz < 0.3 ? "#f6efe2" : OSCURO };
    if (contraste(borde.luz, luzDe(superficie)) >= 1.5) return null;
  }
  if (superficie === "escena") return salva(info, BLANCO) >= salva(info, OSCURO) - 0.05 ? BLANCO : OSCURO;
  if (salva(info, superficie) >= 0.8) return null;
  const c = [BLANCO, OSCURO].filter((h) => contraste(luzDe(h), luzDe(superficie)) > 1.25 || h === BLANCO);
  return c.sort((a, b) => salva(info, b) - salva(info, a))[0] ?? BLANCO;
}


/** El aire que el motor deja de cada lado de un disco sin fondo (`caber`, en `logo-motor.ts`), en partes de su lado. */
const AIRE_DEL_DISCO = 0.015;
/**
 * La forma de un archivo ya armado, por lo que ocupa: si llena un rectángulo, con las esquinas rectas o redondas, es una placa, tenga
 * los colores que tenga; si llena un círculo con el borde de un solo color, un círculo; y si no, un logo sin fondo, que se apoya directo
 * en la pantalla. Un sello redondo en Círculo sin fondo llega con el poco de aire que le deja el motor (`AIRE_DEL_DISCO`).
 */
export function formaDe(im: Imagen): "placa" | "circulo" | "suelto" {
  const { d, w, h } = im;
  const en = (x: number, y: number): number => (Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4;
  const lleno = (i: number): boolean => d[i + 3]! > 220;
  const esquinas = [en(1, 1), en(w - 2, 1), en(1, h - 2), en(w - 2, h - 2)];
  if (esquinas.filter(lleno).length >= 3) return "placa";
  const lados = [en(w / 2, 1), en(w / 2, h - 2), en(1, h / 2), en(w - 2, h / 2)];
  if (!lados.every(lleno)) return "suelto";
  const c0 = lados[0]!;
  const comoC0 = (i: number): boolean => Math.max(Math.abs(d[i]! - d[c0]!), Math.abs(d[i + 1]! - d[c0 + 1]!), Math.abs(d[i + 2]! - d[c0 + 2]!)) < 40;
  // Un rectángulo con esa esquina, o un círculo si la esquina es la mitad del lado, punto por punto: uno que se le aparta es otro dibujo.
  // `aire` es lo que queda libre de cada lado.
  const calza = (r: number, aire = 0): boolean => {
    const R = r + aire;
    let mal = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.max(R - x - 0.5, x + 0.5 - w + R, 0), dy = Math.max(R - y - 0.5, y + 0.5 - h + R, 0);
      if (dx * dx + dy * dy <= r * r !== d[(y * w + x) * 4 + 3]! > 127) mal++;
    }
    return mal <= w * h * 0.02;
  };
  const u = Math.min(w, h), q = esquinaDe(im) ?? 0;
  // Más redonda que esto ya se lee como un círculo.
  if (q <= 0.42) return calza(q * u) ? "placa" : "suelto";
  return lados.every(comoC0) && Math.abs(w / h - 1) < 0.08 && [0, AIRE_DEL_DISCO * u].some((aire) => calza(u / 2 - aire, aire)) ? "circulo" : "suelto";
}

/** Lo más redonda que se hace la esquina de una placa, en partes de su lado corto: más que esto ya parecería un círculo. */
export const ESQUINA_MAXIMA = 0.35;
/**
 * La esquina con que vino dibujada una placa, en partes de su lado corto, o null si llega recta y la redondea cada pantalla. Sale de lo
 * que falta en sus cuatro puntas: a un cuarto de círculo de radio R le faltan 0,2146 por R al cuadrado.
 */
export function esquinaDe({ d, w, h }: Imagen): number | null {
  const u = Math.min(w, h), L = Math.max(1, Math.round(u * 0.4)), faltan: number[] = [];
  for (const [ax, ay] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    let f = 0;
    for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) f += 1 - d[((ay ? h - 1 - y : y) * w + (ax ? w - 1 - x : x)) * 4 + 3]! / 255;
    faltan.push(f);
  }
  faltan.sort((a, b) => a - b);
  const f = (faltan[1]! + faltan[2]!) / 2;
  return f < 0.25 ? null : Math.min(0.5, Math.sqrt(f / 0.2146) / u);
}

/* ------------------------------------------------------------- mirar un archivo que llegó, una vez */

/** Lo que una pantalla necesita saber de un archivo: su tinta (para el apoyo) y su placa (el color y dónde está la tinta). */
export interface Visto {
  tinta: Tinta;
  placa: ReturnType<typeof placaDe>;
  forma: ReturnType<typeof formaDe>;
  /** La esquina con que vino una placa, o null si la redondea la pantalla. */
  esquina?: number | null;
}
const VISTOS = new WeakMap<object, Visto>();
/** Los puntos de un lienzo llevado a `lado` como mucho, para mirarlo sin recorrer un archivo entero. */
function puntos(c: HTMLCanvasElement, lado: number): Imagen {
  const k = Math.min(1, lado / Math.max(c.width, c.height)), w = Math.max(2, Math.round(c.width * k)), h = Math.max(2, Math.round(c.height * k));
  const a = document.createElement("canvas");
  a.width = w;
  a.height = h;
  const x = a.getContext("2d", { willReadFrequently: true });
  if (!x) return { d: new Uint8ClampedArray(w * h * 4), w, h };
  x.imageSmoothingQuality = "high";
  x.drawImage(c, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  a.width = a.height = 0;
  return { d, w, h };
}
/**
 * Mira un archivo ya dibujado en un lienzo: la tinta en una copia de 160 px y la placa en una de 72. Se mira una vez por
 * lienzo y se recuerda: mientras la mano se mueve en la ventana, o con varias piezas del mismo logo, no se vuelve a mirar.
 */
export function mirarLogo(c: HTMLCanvasElement): Visto {
  let v = VISTOS.get(c);
  if (!v) {
    const chica = puntos(c, 72), media = puntos(c, 160), forma = formaDe(chica);
    v = { tinta: mirarTinta(media), placa: placaDe(chica), forma, esquina: forma === "placa" ? esquinaDe(media) : null };
    VISTOS.set(c, v);
  }
  return v;
}
/** Cuántas veces se volvió a usar cada lienzo con otro dibujo: lo que se guardó de uno vale para su versión. */
const VERSIONES = new WeakMap<HTMLCanvasElement, number>();
/** Un lienzo que se vuelve a usar con otro dibujo: lo que se miró de él ya no vale, y cambia de versión. */
export const olvidarVisto = (c: HTMLCanvasElement): void => {
  VISTOS.delete(c);
  VERSIONES.set(c, (VERSIONES.get(c) ?? 0) + 1);
};
/** La versión del dibujo de un lienzo: cambia cada vez que se vuelve a usar (`olvidarVisto`). */
export const versionDe = (c: HTMLCanvasElement): number => VERSIONES.get(c) ?? 0;
