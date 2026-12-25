import { AIRE, BLANCO, ESQUINA_MAXIMA, MEDIO, OSCURO, aHex, aRGB, ceñir, contraste, lin, luz, luzDe, mirarLogo, mirarTinta, oklab, olvidarVisto, placaDe, proporcionLibre, salva, type Caja, type Cubo, type Imagen, type RGB, type Tinta } from "./logo-apoyo";
export { AIRE, BLANCO, ESQUINA_MAXIMA, MEDIO, OSCURO, aHex, aRGB, apoyo, ceñir, contraste, luz, luzDe, mirarTinta, oklab, placaDe, salva } from "./logo-apoyo";
export type { Caja, Cubo, Imagen, Tinta } from "./logo-apoyo";
import { LUGARES, optico, type Lugar } from "./logo-lugares";
import { LOGO_LADO, LOGO_MAX_BYTES, LOGO_PROPORCION } from "./logo";

/**
 * El motor del logo: acomoda solo cualquier imagen que traiga quien organiza (docs/ux.md, "El logo de la comunidad").
 *
 * Encuentra el fondo (transparente, cuadriculado, liso aunque la luz no sea pareja, o ninguno si es una foto), lo saca sin
 * halo, recorta sobre la imagen grande, elige la placa que deja leer el contorno, mira las letras para saber si se van a
 * leer y busca un símbolo aparte, arma la placa con su forma y exporta el archivo que viaja (hasta 512 px y 48 KB, la misma
 * validación que el enlace).
 *
 * Todo lo que mira puntos recibe `{ d, w, h }` (los de `getImageData`), así que se prueba en Node sin navegador
 * (`logo-motor.test.ts`). Lo que necesita un lienzo está al final. Nada de esto toca la red ni la página, y nada de esto es
 * parte del sorteo. Baja recién al abrir la ventana: no lo importa ninguna pantalla que se carga siempre.
 *
 * Los bucles que recorren puntos usan el arreglo local con una aserción (`d[i]!`): el índice ya está dentro del arreglo.
 */

/* ------------------------------------------------------------- tipos */

/** Algo con medidas: un lienzo, o su reemplazo en una prueba. */
export interface ConMedidas {
  width: number;
  height: number;
}
/** Cómo se mide la distancia de un punto al fondo. */
interface Fondo {
  /** Los dos grises de un cuadriculado, si lo es. */
  dos?: [number, number];
  /** La superficie suave del fondo: seis números por canal. */
  m?: number[][];
  T: number;
  sigma?: number;
  color: string;
  en: (x: number, y: number) => number[];
  dist: (r: number, g: number, b: number, x: number, y: number) => number;
}

/** Una fila de letras, en fracciones de la imagen. */
export interface Fila {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  alto: number;
  n: number;
  costado: number;
}
export type Forma = "libre" | "cuadrado" | "circulo" | "simbolo";
/** Cómo se ve: la forma, el fondo (`sin`, `vino` o un color), el giro en cuartos, el zoom y lo que se movió en lados cortos. */
export interface Receta {
  forma: Forma;
  fondo: string;
  giro: number;
  zoom: number;
  x: number;
  y: number;
  /** El aire alrededor del logo, en partes del lado corto de su placa. Sin decirlo, `AIRE`. */
  aire?: number;
  /** Lo redondo de las esquinas de la placa, en partes de su lado corto. Sin decirlo, `ESQUINAS`: la pone cada pantalla. */
  esquinas?: number;
}
/** Entre cuánto y cuánto aire se elige. */
export const AIRES = { min: 0.04, max: 0.3 } as const;
/** Las esquinas de siempre, y entre cuáles se elige. La más recta lleva una punta mínima: así cada pantalla sabe que se eligió. */
export const ESQUINAS = 0.12;
export const LAS_ESQUINAS = { min: 0.03, max: ESQUINA_MAXIMA } as const;
export type TipoDeImagen = "foto" | "transparente" | "cuadricula" | "recuadro" | "liso";

/** La imagen acomodada: todo lo que hace falta para editarla y dibujarla. */
export interface Preparado<C extends ConMedidas = ConMedidas> {
  tipo: TipoDeImagen;
  /** La imagen entera, a 1200 px como mucho. */
  entera: C;
  /** La tinta recortada, sin el fondo. */
  tinta: C;
  /** Dónde estaba la tinta en la imagen entera. */
  caja: Caja;
  /** Los puntos verdaderos de la tinta y de la imagen entera, para saber si sale borroso. */
  nativo: [number, number];
  nativoEntera?: [number, number];
  vectorial: boolean;
  info: Tinta;
  colores: string[];
  fondoOriginal: string | null;
  placa: string;
  letras: Fila[];
  simbolo?: { tinta: C; caja: Caja; info: Tinta } | null;
  giro: number;
  foco?: { cx: number; cy: number; lado: number };
}

/* ------------------------------------------------------------- color */

/** En un aparato táctil el tope de puntos es más bajo: Safari limita el lienzo y un Android de 2 GB cierra la pestaña. */
export const LIMITE = { bytes: 25 * 1048576, svg: 3 * 1048576, pixeles: 64e6, tactil: 36e6, trabajo: 640, fino: 1200, original: 2048, letras: 480 } as const;
/**
 * En un aparato táctil, lo que pasa de esto se abre ya achicado a 2048 de lado aunque entre en el tope: un PNG de 6000 x 6000
 * pesa poco y entero pide 144 MB. El logo no usa más de 2048 de lado.
 */
const ENTERA_TACTIL = 16e6;

const deLin = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
function deOklab(L: number, a: number, b: number): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [deLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), deLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), deLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}
/** El mismo tono, con otra claridad y como mucho esa viveza: los muy vivos encandilan en un proyector. */
function tono(hex: string, L: number, C: number): string {
  const [, a, b] = oklab(...aRGB(hex)), c = Math.hypot(a, b) || 1e-9, k = Math.min(c, C) / c;
  for (let q = 1; q > 0.05; q -= 0.08) {
    const r = deOklab(L, a * k * q, b * k * q);
    if (r.every((v) => v > -1.5 && v < 256.5)) return aHex(r);
  }
  return aHex(deOklab(L, 0, 0));
}
/**
 * ¿Dos fondos se ven como el mismo? Cerca en color (0,09 en Oklab), o casi sin contraste entre sí (menos de 1,25 a 1).
 * Entre dos muy oscuros el tono casi no se ve: con menos de 1,7 a 1 cuentan como uno.
 */
export function parecidos(a: string, b: string): boolean {
  const A = aRGB(a), B = aRGB(b), x = oklab(...A), y = oklab(...B), la = luz(...A), lb = luz(...B), k = contraste(la, lb);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 0.09 || k < 1.25 || (Math.max(la, lb) < 0.06 && k < 1.7);
}

/* ------------------------------------------------------------- el fondo, aunque la luz no sea pareja */

const BASE = (x: number, y: number): number[] => [1, x, y, x * x, y * y, x * y];
function resolver(M: number[][], v: number[]): number[] {
  const n = v.length, A = M.map((f, i) => [...f, v[i]!]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j]![i]!) > Math.abs(A[p]![i]!)) p = j;
    [A[i], A[p]] = [A[p]!, A[i]!];
    const d = A[i]![i]! || 1e-9;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const f = A[j]![i]! / d;
      for (let k = i; k <= n; k++) A[j]![k]! -= f * A[i]![k]!;
    }
  }
  return A.map((f, i) => f[n]! / (f[i]! || 1e-9));
}
type Punto = [number, number, number, number, number];
/** Ajusta una superficie suave a los puntos [x, y, r, g, b]. La regularización evita que se curve donde no hay datos. */
function ajustar(puntos: Punto[], cual?: boolean[]): number[][] {
  const n = 6;
  const M = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j && i ? (i > 2 ? 6 : 0.5) : 0)));
  const V = [0, 1, 2].map(() => new Array<number>(n).fill(0));
  for (let q = 0; q < puntos.length; q++) {
    if (cual && !cual[q]) continue;
    const p = puntos[q]!, e = BASE(p[0], p[1]);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) M[i]![j]! += e[i]! * e[j]!;
      for (let c = 0; c < 3; c++) V[c]![i]! += e[i]! * p[2 + c]!;
    }
  }
  return V.map((v) => resolver(M, v));
}
const enModelo = (m: number[][], x: number, y: number): number[] =>
  m.map((c) => ceñir(c[0]! + c[1]! * x + c[2]! * y + c[3]! * x * x + c[4]! * y * y + c[5]! * x * y, 0, 255));
/** Lo mismo que lejos(r, g, b, enModelo(m, x, y)), sin crear nada: corre una vez por punto. */
function lejosDe(m: number[][], r: number, g: number, b: number, x: number, y: number): number {
  const A = m[0]!, B = m[1]!, C = m[2]!, xx = x * x, yy = y * y, xy = x * y;
  const p = Math.abs(r - (A[0]! + A[1]! * x + A[2]! * y + A[3]! * xx + A[4]! * yy + A[5]! * xy));
  const q = Math.abs(g - (B[0]! + B[1]! * x + B[2]! * y + B[3]! * xx + B[4]! * yy + B[5]! * xy));
  const s = Math.abs(b - (C[0]! + C[1]! * x + C[2]! * y + C[3]! * xx + C[4]! * yy + C[5]! * xy));
  return (p > q ? (p > s ? p : s) : q > s ? q : s) * 0.6 + (p + q + s) * 0.1333;
}
const lejos = (r: number, g: number, b: number, c: ArrayLike<number>): number => {
  const p = Math.abs(r - c[0]!), q = Math.abs(g - c[1]!), s = Math.abs(b - c[2]!);
  return Math.max(p, q, s) * 0.6 + (p + q + s) * 0.1333;
};
const mediana = (a: number[]): number => {
  const b = Float64Array.from(a).sort();
  return b.length ? b[b.length >> 1]! : 0;
};

/** El cuadriculado de un PNG que parecía transparente: dos grises parejos que se alternan en el borde. */
function cuadricula({ d, w, h }: Imagen): [number, number] | null {
  const g = (x: number, y: number): number => {
    const i = (y * w + x) * 4;
    return Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!) > 14 ? -1 : d[i]!;
  };
  const borde: number[] = [];
  for (let x = 0; x < w; x++) borde.push(g(x, 1), g(x, h - 2));
  for (let y = 0; y < h; y++) borde.push(g(1, y), g(w - 2, y));
  const hist = new Uint32Array(256);
  let n = 0;
  for (const v of borde) if (v >= 0) { hist[v]!++; n++; }
  if (n < borde.length * 0.8) return null;
  // Al achicar, cada gris queda con un poco de onda alrededor: se junta lo que cae a 8 pasos y se toma su centro.
  const masa = (c: number): number => { let t = 0; for (let i = Math.max(0, c - 8); i <= Math.min(255, c + 8); i++) t += hist[i]!; return t; };
  const eje = (c: number): number => { let t = 0, v = 0; for (let i = Math.max(0, c - 8); i <= Math.min(255, c + 8); i++) { t += hist[i]!; v += i * hist[i]!; } return t ? Math.round(v / t) : c; };
  let A = 0;
  for (let i = 1; i < 256; i++) if (masa(i) > masa(A)) A = i;
  A = eje(A);
  let B = -1;
  for (let i = 0; i < 256; i++) if (Math.abs(i - A) >= 14 && (B < 0 || masa(i) > masa(B))) B = i;
  if (B >= 0) B = eje(B);
  if (B < 0 || Math.abs(A - B) < 9 || masa(A) < n * 0.26 || masa(B) < n * 0.2 || masa(A) + masa(B) < n * 0.72) return null;
  const cerca = Math.min(14, Math.abs(A - B) / 2);
  let cambios = 0, antes = 0;
  for (let x = 0; x < w; x++) {
    const v = g(x, 1), k = Math.abs(v - A) < cerca ? 1 : Math.abs(v - B) < cerca ? 2 : 0;
    if (k && antes && k !== antes) cambios++;
    if (k) antes = k;
  }
  return cambios >= 6 ? [Math.min(A, B), Math.max(A, B)] : null;
}

/** ¿Hay un fondo liso? Devuelve cómo medir la distancia de un punto al fondo, o null si los bordes no se parecen (es una foto). */
export function medirFondo(im: Imagen): Fondo | null {
  const { d, w, h } = im, g = Math.max(2, Math.round(Math.min(w, h) * 0.02)), dos = cuadricula(im);
  if (dos) {
    const medio = (dos[0] + dos[1]) / 2, medioAncho = (dos[1] - dos[0]) / 2;
    return {
      dos, T: 20, color: BLANCO, en: () => [dos[1], dos[1], dos[1]],
      dist: (r, gg, b) => Math.max(Math.abs((r + gg + b) / 3 - medio) - medioAncho, 0) + (Math.max(r, gg, b) - Math.min(r, gg, b)),
    };
  }
  const pts: Punto[] = [], salto = Math.max(1, Math.round(((w + h) * 2 * g) / 5000));
  let c = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x += y < g || y >= h - g ? 1 : x < g - 1 ? 1 : x < w - g ? w - g - x : 1) {
      if (c++ % salto) continue;
      const i = (y * w + x) * 4;
      pts.push([x / w - 0.5, y / h - 0.5, d[i]!, d[i + 1]!, d[i + 2]!]);
    }
  }
  const centro = [2, 3, 4].map((k) => mediana(pts.map((p) => p[k]!)));
  let cual = pts.map((p) => lejos(p[2], p[3], p[4], centro) < 46), m: number[][] = [], sigma = 0, T = 0, dentro = 0;
  if (cual.filter(Boolean).length < pts.length * 0.6) return null;
  for (let v = 0; v < 4; v++) {
    m = ajustar(pts, cual);
    const r = pts.map((p) => lejos(p[2], p[3], p[4], enModelo(m, p[0], p[1])));
    sigma = mediana(r.filter((_, i) => cual[i])) * 1.48;
    T = ceñir(3 * sigma + 9, 12, 44);
    cual = r.map((x) => x < T);
    dentro = cual.filter(Boolean).length / pts.length;
  }
  if (dentro < 0.7 || sigma > 13) return null;
  return conModelo({ T, sigma, color: "", en: () => [], dist: () => 0 }, m);
}
/** Le pone a un fondo su superficie: el color del medio, el de cada punto y la distancia. */
function conModelo(F: Fondo, m: number[][]): Fondo {
  F.m = m;
  F.color = aHex(enModelo(m, 0, 0));
  F.en = (x, y) => enModelo(m, x, y);
  F.dist = (r, g, b, x, y) => lejosDe(m, r, g, b, x, y);
  return F;
}

const vecinos = (p: number, w: number): [number, number, number, number] => {
  const x = p % w;
  return [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w];
};

/**
 * Si un hueco tiene entradas, como una K, una C o una M blancas: en alguna fila o columna se corta y vuelve a empezar. El
 * centro de una O, de una B o de una A no las tiene, tampoco en la letra más gruesa.
 */
function conEntradas(grupo: number[], w: number): boolean {
  const filas = new Map<number, [number, number]>(), columnas = new Map<number, [number, number]>();
  const sumar = (m: Map<number, [number, number]>, k: number, v: number): void => {
    const r = m.get(k);
    if (!r) m.set(k, [v, v]);
    else if (v < r[0]) r[0] = v;
    else if (v > r[1]) r[1] = v;
  };
  for (const p of grupo) { sumar(filas, (p / w) | 0, p % w); sumar(columnas, p % w, (p / w) | 0); }
  const largo = (m: Map<number, [number, number]>): number => { let t = 0; for (const [a, b] of m.values()) t += b - a + 1; return t; };
  return grupo.length < 0.85 * Math.max(largo(filas), largo(columnas));
}

/**
 * Inunda desde los bordes. 1 es fondo. Los huecos encerrados del color del fondo también son fondo (el centro de una O),
 * salvo que sean letras caladas: una mancha de tinta con tres huecos o más es un sello con letras blancas adentro, y esos
 * huecos se quedan. Una letra tiene dos huecos como mucho (la B, el 8). Con uno o dos también se quedan si la mancha es una
 * figura llena (un cuadrado, un disco) y lo de adentro tiene entradas: es el ícono de una marca con su inicial. Y lo que está
 * adentro de un hueco que se queda, también se queda.
 *
 * `abierta`: la figura principal quedó con un hueco abierto. Puede ser su dibujo (un triángulo, una cruz) y no el centro de
 * una letra gruesa, y por la forma no se distinguen: `vestir` la deja sobre el color con que vino.
 */
export function inundar(im: Imagen, F: Fondo): { M: Uint8Array; D: Float32Array; abierta: boolean } {
  const { d, w, h } = im, N = w * h, D = new Float32Array(N), M = new Uint8Array(N), cola = new Int32Array(N);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x, i = p * 4;
      D[p] = F.dist(d[i]!, d[i + 1]!, d[i + 2]!, x / w - 0.5, y / h - 0.5);
    }
  }
  let a = 0, b = 0;
  const T = F.T;
  // Un poco más lejos del fondo también vale, si se llega sin ningún salto: es la luz que cambia de a poco, no un trazo.
  const paso = (p: number, q: number): number => Math.max(Math.abs(d[p * 4]! - d[q * 4]!), Math.abs(d[p * 4 + 1]! - d[q * 4 + 1]!), Math.abs(d[p * 4 + 2]! - d[q * 4 + 2]!));
  const suave = (p: number, q: number, corte: number): boolean => D[p]! < corte || (!F.dos && D[p]! < T * 1.8 && paso(p, q) < 4);
  const meter = (p: number, q = p): void => {
    if (!M[p] && (q === p ? D[p]! < T : suave(p, q, T))) { M[p] = 1; cola[b++] = p; }
  };
  for (let x = 0; x < w; x++) { meter(x); meter(N - w + x); }
  for (let y = 0; y < h; y++) { meter(y * w); meter(y * w + w - 1); }
  while (a < b) {
    const p = cola[a++]!, x = p % w;
    if (x) meter(p - 1, p);
    if (x < w - 1) meter(p + 1, p);
    if (p >= w) meter(p - w, p);
    if (p < N - w) meter(p + w, p);
  }
  const T2 = T * 0.75, piso = Math.max(6, N * 0.00004);
  const hueco = new Int32Array(N);
  const grupos: Array<{ grupo: number[]; claros: number; vale: boolean; de?: number }> = [];
  for (let s = 0; s < N; s++) {
    if (M[s] || hueco[s] || D[s]! >= T2) continue;
    const id = grupos.length + 1, grupo = [s];
    hueco[s] = id;
    let claros = 0;
    for (let q = 0; q < grupo.length; q++) {
      const p = grupo[q]!;
      if (F.dos && d[p * 4]! > (F.dos[0] + F.dos[1]) / 2) claros++;
      for (const v of vecinos(p, w)) if (v >= 0 && v < N && !M[v] && !hueco[v] && suave(v, p, T2)) { hueco[v] = id; grupo.push(v); }
    }
    grupos.push({ grupo, claros, vale: grupo.length >= piso });
  }
  // La tinta, en manchas: lo que no es fondo ni un hueco que cuenta.
  const tinta = new Int32Array(N);
  const cuenta = (v: number): boolean => !!hueco[v] && grupos[hueco[v]! - 1]!.vale;
  // La primera no es ninguna: un hueco que no toca tinta cuenta en ella. `adentro` es el hueco que rodea a cada una, o 0.
  const manchas: Mancha[] = [{ x0: 0, y0: 0, x1: 0, y1: 0, n: 0 }], adentro = [0];
  let n = 0;
  if (!F.dos && grupos.length) {
    const pila: number[] = [];
    for (let s = 0; s < N; s++) {
      if (M[s] || tinta[s] || cuenta(s)) continue;
      const c: Mancha = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
      manchas.push(c);
      adentro.push(s >= w ? hueco[s - w]! : 0);
      tinta[s] = ++n;
      pila.push(s);
      while (pila.length) {
        const p = pila.pop()!, x = p % w, y = (p / w) | 0;
        c.n++;
        if (x < c.x0) c.x0 = x;
        if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y;
        if (y > c.y1) c.y1 = y;
        for (const v of vecinos(p, w)) if (v >= 0 && v < N && !M[v] && !tinta[v] && !cuenta(v)) { tinta[v] = n; pila.push(v); }
      }
    }
  }
  const suyos = new Map<number, typeof grupos>();
  const de = (g: { grupo: number[] }): number => {
    for (const p of g.grupo) for (const v of vecinos(p, w)) if (v >= 0 && v < N && tinta[v]) return tinta[v]!;
    return 0;
  };
  for (const g of grupos) {
    if (!g.vale || F.dos) continue;
    const L = suyos.get((g.de = de(g)));
    if (L) L.push(g);
    else suyos.set(g.de, [g]);
  }
  // De afuera hacia adentro: la mancha que rodea a otra empieza más arriba, así que su número es menor.
  const quedan = new Set<number>(), toda = manchas.reduce((t, c) => t + c.n, 0);
  let abierta = false;
  for (const [id, L] of [...suyos].sort((x, y) => x[0] - y[0])) {
    const c = manchas[id]!, afuera = adentro[id]!, llena = L.reduce((t, g) => t + g.grupo.length, c.n);
    // Con sus huecos llena casi toda su caja (un hexágono, 0,75) y es más tinta que hueco: un aro con el nombre adentro no lo es.
    const figura = id > 0 && llena > 0.7 * (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) && c.n > 0.7 * llena;
    if (L.length > 2 || (afuera && quedan.has(grupos[afuera - 1]!.de ?? 0)) || (figura && L.some((g) => conEntradas(g.grupo, w)))) quedan.add(id);
    else if (figura && c.n > toda / 2) abierta = true;
  }
  for (const g of grupos) {
    if (!g.vale) continue;
    if (F.dos) {
      const q = g.claros / g.grupo.length;
      if (q < 0.2 || q > 0.8) continue;
    } else if (quedan.has(g.de ?? 0)) continue;
    for (const p of g.grupo) M[p] = 1;
  }
  return { M, D, abierta };
}

interface Mancha { x0: number; y0: number; x1: number; y1: number; n: number }
/** Las manchas de tinta, con lo suelto afuera: motas de la compresión y, en una captura, la barra de la hora y la de abajo. */
export function bloques(fondo: Uint8Array, w: number, h: number, soltar: boolean): { caja: { x0: number; y0: number; x1: number; y1: number }; muerta: (p: number) => boolean } | null {
  const N = w * h, de = new Int32Array(N), L: Mancha[] = [{ x0: 0, y0: 0, x1: 0, y1: 0, n: 0 }];
  for (let s = 0; s < N; s++) {
    if (fondo[s] || de[s]) continue;
    const id = L.length, c: Mancha = { x0: w, y0: h, x1: 0, y1: 0, n: 0 }, pila = [s];
    de[s] = id;
    while (pila.length) {
      const p = pila.pop()!, x = p % w, y = (p / w) | 0;
      c.n++;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy, q = Y * w + X;
          if (X >= 0 && X < w && Y >= 0 && Y < h && !fondo[q] && !de[q]) { de[q] = id; pila.push(q); }
        }
      }
    }
    L.push(c);
  }
  let vivos = L.map((_, i) => i).filter((i) => i && L[i]!.n >= Math.max(3, N * 0.00003));
  if (soltar && vivos.length > 1) {
    const cerca = Math.max(w, h) * 0.05, grupo = new Map(vivos.map((i) => [i, i]));
    const raizDe = (i: number): number => { while (grupo.get(i) !== i) i = grupo.get(i)!; return i; };
    const orden = vivos.length > 900 ? vivos.sort((a, b) => L[b]!.n - L[a]!.n).slice(0, 900) : vivos;
    for (const i of orden) {
      for (const j of orden) {
        if (i >= j) continue;
        const a = L[i]!, b = L[j]!;
        if (Math.max(a.x0 - b.x1, b.x0 - a.x1) < cerca && Math.max(a.y0 - b.y1, b.y0 - a.y1) < cerca) grupo.set(raizDe(i), raizDe(j));
      }
    }
    const G = new Map<number, Mancha & { ids: number[] }>();
    for (const i of orden) {
      const r = raizDe(i), c = L[i]!, g = G.get(r) ?? { x0: w, y0: h, x1: 0, y1: 0, n: 0, ids: [] };
      g.x0 = Math.min(g.x0, c.x0); g.y0 = Math.min(g.y0, c.y0); g.x1 = Math.max(g.x1, c.x1); g.y1 = Math.max(g.y1, c.y1);
      g.n += c.n;
      g.ids.push(i);
      G.set(r, g);
    }
    const gs = [...G.values()].sort((a, b) => b.n - a.n), P = gs[0]!;
    const queda = gs.filter((g) => g === P || !(g.n < P.n * 0.14 && (g.y1 < h * 0.09 || g.y0 > h * 0.91 || g.x1 < w * 0.07 || g.x0 > w * 0.93 || g.n < N * 0.0002)));
    vivos = queda.flatMap((g) => g.ids);
  }
  if (!vivos.length) return null;
  const caja = { x0: w, y0: h, x1: 0, y1: 0 };
  for (const i of vivos) {
    const c = L[i]!;
    caja.x0 = Math.min(caja.x0, c.x0); caja.y0 = Math.min(caja.y0, c.y0); caja.x1 = Math.max(caja.x1, c.x1); caja.y1 = Math.max(caja.y1, c.y1);
  }
  const queda = new Uint8Array(L.length);
  for (const i of vivos) queda[i] = 1;
  return { caja, muerta: (p) => !!de[p] && !queda[de[p]!] };
}

/* ------------------------------------------------------------- lo que se sabe de la tinta */

/** Los colores que salen del propio logo, y solo los que lo dejan ver. */
export function coloresDe(tinta: Tinta, fondoOriginal: string | null, cuantos = 3): string[] {
  const grupos: Cubo[] = [];
  for (const c of tinta.cubos) {
    const C = Math.hypot(c.lab[1], c.lab[2]);
    if (C < 0.045 || c.lab[0] > 0.97 || c.lab[0] < 0.16) continue;
    const g = grupos.find((q) => Math.hypot(q.lab[1] - c.lab[1], q.lab[2] - c.lab[2]) < 0.085);
    if (g) g.peso += c.peso;
    else grupos.push({ ...c });
  }
  grupos.sort((a, b) => b.peso - a.peso);
  const buenos: string[] = [], usados = [BLANCO, OSCURO];
  // Uno que se parece a otro ya ofrecido no entra: tampoco al blanco ni al oscuro de Tinkazo.
  const probar = (hex: string): void => {
    if (buenos.length >= cuantos || salva(tinta, hex) < 0.86 || usados.some((u) => parecidos(u, hex))) return;
    usados.push(hex);
    buenos.push(hex);
  };
  if (fondoOriginal) probar(fondoOriginal);
  const gs = grupos.filter((g) => g.peso > 0.03).slice(0, 3).map((g) => aHex(g.rgb));
  for (const h of gs) {
    const [L, a, b] = oklab(...aRGB(h));
    probar(Math.hypot(a, b) > 0.2 || L > 0.9 ? tono(h, ceñir(L, 0.3, 0.88), 0.17) : h);
  }
  for (const h of gs) { probar(tono(h, 0.91, 0.05)); probar(tono(h, 0.3, 0.075)); }
  return buenos;
}
/** La placa que sale sola. Blanco si alcanza, oscuro si no, después un color del logo y al final un gris medio. */
export function elegirPlaca(tinta: Tinta, colores: string[], fondoOriginal: string | null, conColor: boolean): string {
  if (conColor && fondoOriginal) return fondoOriginal;
  const b = salva(tinta, BLANCO), o = salva(tinta, OSCURO);
  // Si vino sobre un fondo claro, quien lo hizo ya lo eligió así: con un tercio del contorno a la vista alcanza.
  if (b >= (fondoOriginal ? 0.34 : 0.86)) return BLANCO;
  if (o >= 0.86) return OSCURO;
  const c = colores.find((h) => salva(tinta, h) >= 0.86);
  if (c && Math.max(b, o) < 0.75) return c;
  if (Math.max(b, o) < 0.75 && salva(tinta, MEDIO) >= 0.8) return MEDIO;
  return b >= o ? BLANCO : OSCURO;
}
/**
 * La tinta, sus colores y la placa con que sale sola. Una figura que quedó con un hueco abierto (`inundar`) va sobre el color
 * con que vino: sin fondo, o sobre otra placa, lo blanco de adentro tomaría el color de lo que pasa por detrás.
 */
export function vestir(tinta: Tinta, fondoOriginal: string | null, conColor: boolean, abierta: boolean): Pick<Preparado, "info" | "colores" | "placa"> {
  const colores = coloresDe(tinta, conColor ? fondoOriginal : null);
  if (!abierta || !fondoOriginal) return { info: tinta, colores, placa: elegirPlaca(tinta, colores, fondoOriginal, conColor) };
  return { info: { ...tinta, propia: false }, colores, placa: conColor || !parecidos(fondoOriginal, BLANCO) ? fondoOriginal : BLANCO };
}
export type ClaseDeFondo = "sin" | "blanco" | "oscuro" | "gris" | "color" | "vino";
/**
 * Los fondos que se ofrecen, en el orden en que se ven: sin fondo, blanco, oscuro, los del logo y al final como vino.
 * Solo los que dejan ver el logo, y ninguno se parece a otro: si dos se parecen queda el que sale solo, después el blanco,
 * el oscuro y los del logo. Como vino es el color con que llegó la imagen: si ya está en la fila, no se repite.
 * `info` es la tinta de lo que se dibuja: el logo entero o, con el Símbolo, el símbolo solo, que puede pedir otra placa.
 */
export function fondos(p: Pick<Preparado, "tipo" | "info" | "placa" | "colores" | "fondoOriginal">, info: Pick<Tinta, "contorno"> = p.info): Array<[string, ClaseDeFondo]> {
  if (p.tipo === "foto") return [];
  const propia = info === p.info ? p.placa : null, deja = (c: string): boolean => c === propia || salva(info, c) >= 0.7, quedan: string[] = [];
  for (const c of [p.placa, BLANCO, OSCURO, ...p.colores]) if (deja(c) && !quedan.some((q) => q === c || parecidos(q, c))) quedan.push(c);
  const clase = (c: string): ClaseDeFondo => (c === BLANCO ? "blanco" : c === OSCURO ? "oscuro" : c === MEDIO ? "gris" : "color");
  const orden = [BLANCO, OSCURO].filter((c) => quedan.includes(c)).concat(quedan.filter((c) => c !== BLANCO && c !== OSCURO));
  const L: Array<[string, ClaseDeFondo]> = [["sin", "sin"], ...orden.map((c): [string, ClaseDeFondo] => [c, clase(c)])];
  const vino = p.fondoOriginal;
  if (p.tipo !== "transparente" && vino && !quedan.some((q) => parecidos(q, vino))) L.push(["vino", "vino"]);
  return L;
}

/* ------------------------------------------------------------- las letras: qué tan chica es la más chica */

const prom = (a: number[]): number => a.reduce((s, v) => s + v, 0) / (a.length || 1);
const desvio = (a: number[]): number => { const m = prom(a); return Math.sqrt(prom(a.map((v) => (v - m) ** 2))); };
/**
 * Las filas de letras de una imagen: manchas parecidas, una cerca de la otra, que se despegan del fondo. Sirve para un texto
 * en renglón, en columna o en un anillo. Devuelve cada fila con su caja y el alto de su letra, en fracciones de la imagen.
 * `costado` dice si es una columna de letras acostadas (una imagen sacada de costado) y qué cuarto de vuelta la endereza:
 * 1 si la base de las letras mira a la derecha, 3 si mira a la izquierda.
 */
export function letras({ d, w, h }: Imagen, fondo = 255): Fila[] {
  const N = w * h, v = new Uint8Array(N), hist = new Uint32Array(64);
  for (let p = 0; p < N; p++) {
    const i = p * 4, a = d[i + 3]! / 255;
    v[p] = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) * a + fondo * (1 - a);
    hist[v[p]! >> 2]!++;
  }
  // El fondo se mira dos veces: el tono de la placa y el que más se repite (el disco de un escudo, el ícono de una
  // aplicación). El centro de una O es del tono del fondo y no cuenta, y las letras claras sobre un disco oscuro sí.
  let moda = 0;
  for (let i = 1; i < 64; i++) if (hist[i]! > hist[moda]!) moda = i;
  const bases = [fondo];
  if (Math.abs(moda * 4 + 2 - fondo) > 40) bases.push(moda * 4 + 2);
  return bases.flatMap((base) => {
    const M = new Uint8Array(N);
    for (let p = 0; p < N; p++) M[p] = Math.abs(v[p]! - base) > 40 ? 1 : 0;
    return filasDe(M, w, h);
  });
}
interface Letra extends Mancha { bw: number; bh: number; t: number; cx: number; cy: number }
/** Las manchas de tinta de M, juntadas en filas de letras parecidas. */
function filasDe(M: Uint8Array, w: number, h: number): Fila[] {
  const N = w * h, de = new Int32Array(N), L: Mancha[] = [], pila: number[] = [];
  for (let s = 0; s < N; s++) {
    if (!M[s] || de[s]) continue;
    const k = M[s], id = L.length + 1, c: Mancha = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    de[s] = id;
    pila.push(s);
    while (pila.length) {
      const p = pila.pop()!, x = p % w, y = (p / w) | 0;
      c.n++;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X;
          if (M[q] === k && !de[q]) { de[q] = id; pila.push(q); }
        }
      }
    }
    L.push(c);
  }
  const corto = Math.min(w, h);
  let G: Letra[] = [];
  for (const c of L) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, t = Math.max(bw, bh);
    if (t >= 3 && t <= corto * 0.95 && c.n >= 5 && c.n / (bw * bh) >= 0.1 && Math.min(bw, bh) / t >= 0.12) G.push({ ...c, bw, bh, t, cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2 });
  }
  if (G.length > 1500) G = G.sort((a, b) => b.n - a.n).slice(0, 1500);
  // Se juntan las parecidas que están cerca: así se arma un renglón, una columna o un arco.
  G.sort((a, b) => a.cx - b.cx);
  const raizDe = G.map((_, i) => i);
  const r0 = (i: number): number => { while (raizDe[i] !== i) i = raizDe[i] = raizDe[raizDe[i]!]!; return i; };
  const tMax = Math.max(0, ...G.map((c) => c.t));
  for (let i = 0; i < G.length; i++) {
    for (let j = i + 1; j < G.length; j++) {
      const a = G[i]!, b = G[j]!;
      if (b.cx - a.cx > 1.7 * tMax) break;
      const t = Math.max(a.t, b.t);
      if (t / Math.min(a.t, b.t) > 1.8 || Math.hypot(b.cx - a.cx, b.cy - a.cy) > 1.7 * t) continue;
      raizDe[r0(i)] = r0(j);
    }
  }
  const juntas = new Map<number, Letra[]>();
  G.forEach((c, i) => {
    const k = r0(i), m = juntas.get(k);
    if (m) m.push(c);
    else juntas.set(k, [c]);
  });
  const filas: Fila[] = [];
  for (const m of juntas.values()) {
    if (m.length < 3) continue;
    const x0 = Math.min(...m.map((c) => c.x0)), y0 = Math.min(...m.map((c) => c.y0)), x1 = Math.max(...m.map((c) => c.x1)) + 1, y1 = Math.max(...m.map((c) => c.y1)) + 1;
    // El alto de la letra es el de su caja, el del medio de la fila: una a minúscula y una d dan la medida que se lee.
    const alto = m.map((c) => c.t).sort((a, b) => a - b)[m.length >> 1]!;
    // Una columna de letras derechas tiene el mismo alto y cambia el ancho. Acostadas, al revés: el ancho parejo es su alto.
    let costado = 0;
    if (m.length >= 4 && y1 - y0 > 2.2 * (x1 - x0)) {
      const cw = desvio(m.map((c) => c.bw)) / prom(m.map((c) => c.bw)), ch = desvio(m.map((c) => c.bh)) / prom(m.map((c) => c.bh));
      if (cw < ch * 0.75) {
        const iz = desvio(m.map((c) => c.x0)), der = desvio(m.map((c) => c.x1));
        costado = der < iz * 0.7 ? 1 : iz < der * 0.7 ? 3 : 0;
      }
    }
    filas.push({ x0: x0 / w, y0: y0 / h, x1: x1 / w, y1: y1 / h, alto: alto / h, n: m.length, costado });
  }
  return filas;
}
/** Si la imagen vino de costado: una columna de letras acostadas que es casi todo el logo. 0 si no está claro. */
export function girarSolo(filas: Fila[], w: number, h: number): number {
  if (h < w * 1.5) return 0;
  const f = filas.filter((q) => q.costado && q.y1 - q.y0 > 0.4).sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0))[0];
  return f ? f.costado : 0;
}

/** Dónde tiene más detalle una foto: el cuadrado de `lado` (en lados cortos) con más bordes adentro, un poco atraído al centro. */
export function foco({ d, w, h }: Imagen, lado = 0.62): { cx: number; cy: number; lado: number } {
  const n = 20, E = new Float64Array(n * n), l = (k: number): number => d[k]! * 0.3 + d[k + 1]! * 0.59 + d[k + 2]! * 0.11;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      E[Math.min(n - 1, ((y * n) / h) | 0) * n + Math.min(n - 1, ((x * n) / w) | 0)]! += Math.abs(l(i + 4) - l(i - 4)) + Math.abs(l(i + w * 4) - l(i - w * 4));
    }
  }
  const S = Math.min(w, h) * lado, kx = Math.max(1, Math.round((S / w) * n)), ky = Math.max(1, Math.round((S / h) * n));
  let mejor = -1, cx = 0.5, cy = 0.5;
  for (let j = 0; j + ky <= n; j++) {
    for (let i = 0; i + kx <= n; i++) {
      let t = 0;
      for (let b = j; b < j + ky; b++) for (let a = i; a < i + kx; a++) t += E[b * n + a]!;
      const x = (i + kx / 2) / n, y = (j + ky / 2) / n;
      t *= 1 - 0.5 * Math.hypot(x - 0.5, y - 0.5);
      if (t > mejor) { mejor = t; cx = x; cy = y; }
    }
  }
  return { cx, cy, lado };
}

/* ------------------------------------------------------------- geometría: la forma, el aire y el tamaño que se ve */

const CHICA = 1 / LOGO_PROPORCION, GRANDE = LOGO_PROPORCION;
export const proporcion = (forma: Forma, r: number, lleno: boolean, aire = AIRE): number => (forma === "libre" || forma === "simbolo" ? proporcionLibre(r, lleno, aire) : 1);
interface OpcionesDeCaber { lleno?: boolean; densidad?: number; radio?: number; sin?: boolean; aire?: number }
/** Cuánto mide el logo adentro de una placa de W x H con el zoom en 1. `radio` es el de la tinta, en anchos del logo. */
export function caber(forma: Forma, r: number, W: number, H: number, { lleno, densidad = 0.5, radio = 0.6, sin, aire = AIRE }: OpcionesDeCaber = {}): { w: number; h: number } {
  if (lleno) { const e = Math.max(W / r, H); return { w: e * r, h: e }; }
  // Sin fondo el círculo no tiene placa que pintar: un escudo redondo ocupa casi todo su lugar, como en Como es.
  if (forma === "circulo") { const w = ((Math.min(W, H) / 2) * (sin ? 0.97 : Math.min(0.98, (densidad > 0.74 ? 0.9 : 0.84) * ((1 - 2 * aire) / (1 - 2 * AIRE))))) / radio; return { w, h: w / r }; }
  // Un logo macizo se achica hasta 6 % y uno de trazo fino crece hasta 4 %: a la vista pesan igual. Crecer nunca come el
  // aire: un apaisado que ya llena el ancho de su placa queda con el mismo aire a los costados que arriba y abajo.
  const m = (sin ? 0.03 : aire) * Math.min(W, H), peso = sin ? 1 : ceñir(1.03 - (densidad - 0.35) * 0.14, 0.94, 1.04);
  const e = Math.min(Math.min((W - 2 * m) / r, H - 2 * m) * peso, (W - 2 * m) / r, H - 2 * m);
  return { w: e * r, h: e };
}

/**
 * El símbolo de un logo con letras chicas aparte: el árbol de un vivero, el sol de una marca, el círculo de arriba de un
 * teatro. Son las manchas de tinta que no tocan ninguna fila de letras, juntadas si están cerca. Vale el grupo más grande si
 * pesa una parte del logo, es más alto que dos letras y no es el logo entero. Una mancha que toca una fila es parte del
 * texto: un escudo con el nombre en anillo no tiene símbolo aparte. Devuelve la caja en fracciones, o null.
 */
export function simbolo({ d, w, h }: Imagen, filas: Fila[] | null | undefined): Caja | null {
  if (!filas || !filas.length) return null;
  const N = w * h, R = new Uint8Array(N);
  let total = 0, altoMax = 0;
  for (const f of filas) {
    altoMax = Math.max(altoMax, f.alto * h);
    const x0 = Math.max(0, Math.floor(f.x0 * w)), x1 = Math.min(w, Math.ceil(f.x1 * w)), y0 = Math.max(0, Math.floor(f.y0 * h)), y1 = Math.min(h, Math.ceil(f.y1 * h));
    for (let y = y0; y < y1; y++) R.fill(1, y * w + x0, y * w + x1);
  }
  const de = new Uint8Array(N), L: Array<Mancha & { letra: boolean }> = [], pila: number[] = [];
  for (let s = 0; s < N; s++) {
    if (d[s * 4 + 3]! < 128 || de[s]) continue;
    const c = { x0: w, y0: h, x1: 0, y1: 0, n: 0, letra: false };
    de[s] = 1;
    pila.push(s);
    while (pila.length) {
      const p = pila.pop()!, x = p % w, y = (p / w) | 0;
      c.n++;
      if (R[p]) c.letra = true;
      if (x < c.x0) c.x0 = x;
      if (x > c.x1) c.x1 = x;
      if (y < c.y0) c.y0 = y;
      if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X;
          if (!de[q] && d[q * 4 + 3]! >= 128) { de[q] = 1; pila.push(q); }
        }
      }
    }
    total += c.n;
    L.push(c);
  }
  const G = L.filter((c) => !c.letra && c.n >= total * 0.004).map((c) => ({ ...c }));
  if (!G.length) return null;
  // Las piezas cercanas son un solo símbolo: un ícono de varias partes.
  const cerca = Math.max(w, h) * 0.04;
  for (let junto = true; junto; ) {
    junto = false;
    for (let i = 0; i < G.length; i++) {
      for (let j = i + 1; j < G.length; j++) {
        const a = G[i]!, b = G[j]!;
        if (Math.max(a.x0 - b.x1, b.x0 - a.x1) >= cerca || Math.max(a.y0 - b.y1, b.y0 - a.y1) >= cerca) continue;
        a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1);
        a.n += b.n;
        G.splice(j, 1);
        j--;
        junto = true;
      }
    }
  }
  const g = G.sort((a, b) => b.n - a.n)[0]!, gw = g.x1 - g.x0 + 1, gh = g.y1 - g.y0 + 1;
  if (g.n < total * 0.12 || Math.max(gw, gh) < 2 * altoMax || gw * gh > 0.85 * w * h) return null;
  const m = 0.03 * Math.max(gw, gh);
  return [Math.max(0, g.x0 - m) / w, Math.max(0, g.y0 - m) / h, Math.min(w, g.x1 + 1 + m) / w, Math.min(h, g.y1 + 1 + m) / h];
}

/** El ancho y el alto que dicen los primeros bytes de un PNG, un GIF o un WebP (las tres variantes). null si no los dice. */
export function cabecera(b: DataView): [number, number] | null {
  const n = b.byteLength, u8 = (i: number): number => b.getUint8(i);
  if (n > 24 && b.getUint32(0) === 0x89504e47) return [b.getUint32(16), b.getUint32(20)];
  if (n > 10 && b.getUint32(0) === 0x47494638) return [b.getUint16(6, true), b.getUint16(8, true)];
  if (n > 30 && b.getUint32(0) === 0x52494646 && b.getUint32(8) === 0x57454250) {
    const t = b.getUint32(12);
    if (t === 0x56503858) return [1 + (u8(24) | (u8(25) << 8) | (u8(26) << 16)), 1 + (u8(27) | (u8(28) << 8) | (u8(29) << 16))];
    if (t === 0x5650384c) { const v = b.getUint32(21, true); return [1 + (v & 0x3fff), 1 + ((v >>> 14) & 0x3fff)]; }
    if (t === 0x56503820) return [b.getUint16(26, true) & 0x3fff, b.getUint16(28, true) & 0x3fff];
  }
  return null;
}
/**
 * Lo mismo que `validarLogo` de `logo.ts`: PNG o WebP de verdad (los primeros bytes dicen lo mismo que el tipo), hasta 48 KB,
 * hasta 512 px de lado y hasta 3 a 1 con 1 px de tolerancia. Listo pasa cada intento por acá: lo que se guarda es lo que el
 * enlace va a aceptar. Devuelve las medidas, o null.
 */
export function validar(u8: Uint8Array | null | undefined, t: string): [number, number] | null {
  if ((t !== "image/webp" && t !== "image/png") || !u8 || !u8.length || u8.length > LOGO_MAX_BYTES) return null;
  const b = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const png = u8.length > 8 && b.getUint32(0) === 0x89504e47, webp = u8.length > 12 && b.getUint32(0) === 0x52494646 && b.getUint32(8) === 0x57454250;
  if (t === "image/png" ? !png : !webp) return null;
  const m = cabecera(b);
  if (!m) return null;
  const [w, h] = m;
  if (w < 1 || h < 1 || w > LOGO_LADO || h > LOGO_LADO || w > LOGO_PROPORCION * h + 1 || h > LOGO_PROPORCION * w + 1) return null;
  return m;
}

/** La versión del análisis. Una receta guardada con otra versión se descarta y la imagen se acomoda sola otra vez. */
export const VERSION = 3;

/* ------------------------------------------------------------- lo que se dibuja, sin dibujar */

/** Qué se dibuja: la tinta, la imagen entera (Como vino) o el símbolo solo, y en qué proporción de placa. */
export function plano<C extends ConMedidas>(p: Preparado<C>, s: Receta): { f: C; r: number; lleno: boolean; sim: boolean; sin: boolean; op: OpcionesDeCaber; p: number } {
  const sim = s.forma === "simbolo" && p.simbolo ? p.simbolo : null, lleno = s.fondo === "vino" && !sim;
  const f = sim ? sim.tinta : lleno ? p.entera : p.tinta, r0 = f.width / f.height, r = s.giro % 2 ? 1 / r0 : r0;
  const info = sim ? sim.info : p.info, radio = lleno ? 0.7 : info.radio * (s.giro % 2 ? r0 : 1), libre = s.forma === "libre" || !!sim;
  const sin = s.fondo === "sin", aire = s.aire ?? AIRE;
  return { f, r, lleno, sim: !!sim, sin, op: { lleno, densidad: info.densidad, radio, sin, aire }, p: sin && libre ? ceñir(r, CHICA, GRANDE) : proporcion(libre ? "libre" : s.forma, r, lleno, aire) };
}
/** Dónde cae el logo en una placa de W x H: centro y medidas, ya con el zoom y lo que se movió. */
export function lugar<C extends ConMedidas>(p: Preparado<C>, s: Receta, W: number, H: number): ReturnType<typeof plano<C>> & { w: number; h: number; cx: number; cy: number } {
  const g = plano(p, s), b = caber(s.forma, g.r, W, H, g.op), u = Math.min(W, H);
  return { ...g, w: b.w * s.zoom, h: b.h * s.zoom, cx: W / 2 + s.x * u, cy: H / 2 + s.y * u };
}
/**
 * Hasta dónde se puede mover. Mientras no se acercó más de lo que salió sola (`z0`), la tinta nunca toca el borde de la
 * placa: le queda un aire de 4 % del lado corto, y si se empuja más vuelve sola. Recortar a propósito se puede solo después
 * de acercar: ahí llega hasta el borde, y si es más grande que la placa, hasta no dejar un hueco.
 */
export function tope(p: Preparado, s: Receta, z0 = 1): { x: number; y: number } {
  const q = plano(p, s).p, W = q >= 1 ? q : 1, H = q >= 1 ? 1 : 1 / q, g = lugar(p, { ...s, x: 0, y: 0 }, W, H), u = Math.min(W, H), aire = g.lleno ? 0 : (s.aire ?? AIRE) * u;
  const guarda = !g.lleno && s.zoom <= z0 + 1e-3 ? 0.04 * u : 0;
  // En un círculo manda el punto de la tinta más lejos del centro, no la caja.
  if (guarda && s.forma === "circulo") { const m = Math.max(0, u / 2 - guarda - (g.op.radio ?? 0.6) * g.w) / u; return { x: m, y: m }; }
  const eje = (a: number, L: number): number => (a > L ? (a - L) / 2 + aire : Math.max((L - a) / 2 - guarda, 0));
  return { x: eje(g.w, W) / u, y: eje(g.h, H) / u };
}
/**
 * Puntos verdaderos del logo por cada punto que ocupa en un lugar. Con `lado`, el del archivo que viaja, cuenta también lo
 * que ese archivo puede dar: si para entrar en 48 KB bajó a 300 px, no da más que eso. Un lugar con `dpr` (el celular de
 * quien mira, de densidad 3) pide esa cantidad de puntos por cada punto de la pantalla.
 */
export function nitidez(p: Preparado, s: Receta, donde: Pick<Lugar, "alto" | "ancho" | "dpr">, lado?: number): number {
  const g = plano(p, s), t = optico(donde, g.p), l = lugar(p, s, t.w, t.h), d = donde.dpr ?? 1, c = g.sim && p.simbolo ? p.simbolo.caja : null;
  const real = c ? [p.nativo[0] * (c[2] - c[0]), p.nativo[1] * (c[3] - c[1])] : g.lleno ? (p.nativoEntera ?? p.nativo) : p.nativo;
  let n = p.vectorial ? 9 : (s.giro % 2 ? real[1]! : real[0]!) / (l.w * d);
  if (lado) n = Math.min(n, (g.p >= 1 ? lado : lado * g.p) / (t.w * d));
  return n;
}
/**
 * El alto en puntos de la letra más chica que se ve en un lugar, con este arreglo. Una fila que quedó afuera de la placa no
 * cuenta. null si no hay letras a la vista.
 */
export function letraEn(p: Preparado, s: Receta, donde: Pick<Lugar, "alto" | "ancho">): number | null {
  if (!p.letras.length) return null;
  const g = plano(p, s), t = optico(donde, g.p), l = lugar(p, s, t.w, t.h), c = g.lleno ? p.caja : [0, 0, 1, 1], sc = g.sim && p.simbolo ? p.simbolo.caja : null;
  const iw = s.giro % 2 ? l.h : l.w, ih = s.giro % 2 ? l.w : l.h;
  let min = Infinity;
  for (const q of p.letras) {
    // Con el símbolo solo, cuentan las letras que quedaron adentro de su caja: las demás ya no salen.
    let ux = (q.x0 + q.x1) / 2, uy = (q.y0 + q.y1) / 2, alto = q.alto;
    if (sc) {
      ux = (ux - sc[0]) / (sc[2] - sc[0]);
      uy = (uy - sc[1]) / (sc[3] - sc[1]);
      alto /= sc[3] - sc[1];
      if (ux < 0 || ux > 1 || uy < 0 || uy > 1) continue;
    }
    const fx = c[0]! + ux * (c[2]! - c[0]!), fy = c[1]! + uy * (c[3]! - c[1]!);
    let dx = (fx - 0.5) * iw, dy = (fy - 0.5) * ih;
    for (let k = 0; k < s.giro; k++) [dx, dy] = [-dy, dx];
    const X = l.cx + dx, Y = l.cy + dy;
    const adentro = s.forma === "circulo" ? Math.hypot((X - t.w / 2) / (t.w / 2), (Y - t.h / 2) / (t.h / 2)) < 0.95 : X > 0 && Y > 0 && X < t.w && Y < t.h;
    if (adentro) min = Math.min(min, alto * (c[3]! - c[1]!) * ih);
  }
  return min === Infinity ? null : min;
}
/**
 * Un escudo redondo que ya es su propia placa: un sello con letras caladas, el ícono redondo de una aplicación. Sale en
 * Círculo y entero, sin buscarle otro fondo: el disco es la placa.
 */
export function redondoPropio(p: Pick<Preparado, "tipo" | "info" | "tinta">): boolean {
  // Un disco: casi tan ancho como alto, y nada de tinta más lejos del centro que la mitad del ancho (un cuadrado llega a 0,71).
  const r = p.tinta.width / Math.max(1, p.tinta.height);
  return p.tipo !== "foto" && !!p.info.propia && p.info.radio < 0.56 && r > 0.88 && r < 1.14;
}
/**
 * Si con este arreglo la tinta pasa el borde de la placa: algo del logo se corta. Una foto, o la imagen entera (Como vino),
 * se recorta a propósito y no cuenta. Medio punto por cada mil del lado corto de tolerancia, por el redondeo.
 */
export function seCorta(p: Preparado, s: Receta): boolean {
  const g = plano(p, s);
  if (p.tipo === "foto" || g.lleno) return false;
  const W = g.p >= 1 ? g.p : 1, H = g.p >= 1 ? 1 : 1 / g.p, l = lugar(p, s, W, H), u = Math.min(W, H), m = 0.005 * u;
  if (s.forma === "circulo") return Math.hypot(l.cx - W / 2, l.cy - H / 2) + (g.op.radio ?? 0.6) * l.w > u / 2 + m;
  return l.cx - l.w / 2 < -m || l.cy - l.h / 2 < -m || l.cx + l.w / 2 > W + m || l.cy + l.h / 2 > H + m;
}
/**
 * Si Cuadrado y Círculo sirven para un logo de proporción `r`: uno más apaisado que 3 a 1 (o más alto que 1 a 3) adentro
 * de un cuadrado deja la letra de cuatro puntos. Ahí no se ofrecen.
 */
export const entraEnCuadrado = (r: number): boolean => r <= LOGO_PROPORCION + 1e-6 && r >= 1 / LOGO_PROPORCION - 1e-6;
/**
 * Cómo sale sola. Un escudo redondo, en Círculo y sin otro fondo. Una foto, recortada en cuadrado sobre la parte con más detalle. Una imagen sacada de costado, derecha.
 * Un logo apenas borroso, un poco más chico dentro de su placa hasta que se ve nítido, si con eso alcanza.
 */
export function nuevo(p: Preparado): Receta {
  const s: Receta = { forma: redondoPropio(p) ? "circulo" : "libre", fondo: p.tipo === "foto" ? "vino" : p.info.propia ? "sin" : p.placa, giro: p.giro || 0, zoom: 1, x: 0, y: 0 };
  if (p.tipo === "foto" && p.foco && p.foco.lado < 1) {
    const f = p.foco, r = p.entera.width / p.entera.height, e = Math.max(1 / r, 1), z = 1 / f.lado;
    Object.assign(s, { forma: "cuadrado", zoom: z, x: -(f.cx - 0.5) * r * e * z, y: -(f.cy - 0.5) * e * z });
    const t = tope(p, s);
    s.x = ceñir(s.x, -t.x, t.x);
    s.y = ceñir(s.y, -t.y, t.y);
  }
  if (!p.vectorial && p.tipo !== "foto") {
    const n = Math.min(...(["espera", "gano", "foto", "celular"] as const).map((k) => nitidez(p, s, LUGARES[k])));
    if (n < 0.72 && n >= 0.54) s.zoom = Math.floor((n / 0.72) * 100) / 100;
  }
  // Un logo altísimo (1 a 3 o más angosto) con su letra que no se lee en el show, y con un símbolo aparte: arranca en el
  // Símbolo. Quien toca Listo sin editar se lleva algo que se ve desde el fondo. Como es queda a un toque.
  const r = s.giro % 2 ? p.tinta.height / p.tinta.width : p.tinta.width / p.tinta.height;
  if (p.simbolo && r <= 1 / LOGO_PROPORCION + 1e-6) {
    const a = letraEn(p, s, LUGARES.showChico);
    if (a !== null && a < LETRA_LEGIBLE) Object.assign(s, { forma: "simbolo", zoom: 1, x: 0, y: 0 });
  }
  return s;
}
/** La letra más chica que se lee en el show de una laptop al proyector, que está todo el sorteo, en puntos. */
export const LETRA_LEGIBLE = 7;
/** Si una receta es igual a otra. El aire y las esquinas sin decir son los de siempre. */
export const igual = (a: Receta, b: Receta): boolean =>
  (["forma", "fondo", "giro", "zoom", "x", "y"] as const).every((k) => a[k] === b[k]) && (a.aire ?? AIRE) === (b.aire ?? AIRE) && (a.esquinas ?? ESQUINAS) === (b.esquinas ?? ESQUINAS);
/** Si esta receta tiene una placa a la que ponerle aire: sin fondo, o con la imagen entera, no hay. */
export const conAire = (s: Pick<Receta, "fondo" | "forma">): boolean => s.fondo !== "sin" && !(s.fondo === "vino" && s.forma !== "simbolo");
/** Si las esquinas de esta receta se eligen: un círculo no tiene, y sin fondo no hay placa. */
export const conEsquinas = (s: Pick<Receta, "fondo" | "forma">): boolean => s.fondo !== "sin" && s.forma !== "circulo";

/* ------------------------------------------------------------- con el navegador: abrir, acomodar, dibujar y exportar */

/** Por qué no se pudo: la ventana lo dice con un ícono y dos palabras. `tarde` es que llegó otra imagen. */
export type Motivo = "no-abre" | "pesada" | "vacia" | "tarde" | "pdf";
export class LogoError extends Error {
  constructor(readonly motivo: Motivo) {
    super(`logo-${motivo}`);
  }
}

export type Lienzo = HTMLCanvasElement;
type Origen = CanvasImageSource & ConMedidas;

export function lienzo(w: number, h: number): Lienzo {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export function pluma(c: Lienzo, leer = false): CanvasRenderingContext2D {
  const x = c.getContext("2d", leer ? { willReadFrequently: true } : undefined);
  if (!x) throw new LogoError("pesada");
  x.imageSmoothingQuality = "high";
  return x;
}
export const datos = (c: Lienzo): Imagen => ({ d: pluma(c, true).getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
/** Suelta la memoria de un lienzo que ya no se usa: Safari la cuenta aparte y tarda en devolverla. */
export const soltar = (c: Lienzo | null | undefined): void => {
  if (c) { c.width = 0; c.height = 0; }
};
/** Achica de a mitades: un logo de 1400 px llevado a 40 de un solo golpe queda lleno de dientes. */
export function achicar(src: Origen, sx: number, sy: number, sw: number, sh: number, w: number, h: number): Lienzo {
  let c: Origen = src, x = sx, y = sy, a = sw, b = sh;
  while (a / 2 > w && b / 2 > h && a > 4 && b > 4) {
    const n = lienzo(a / 2, b / 2);
    pluma(n).drawImage(c, x, y, a, b, 0, 0, n.width, n.height);
    if (c !== src) soltar(c as Lienzo);
    c = n; x = y = 0; a = n.width; b = n.height;
  }
  const r = lienzo(w, h);
  pluma(r).drawImage(c, x, y, a, b, 0, 0, r.width, r.height);
  if (c !== src) soltar(c as Lienzo);
  return r;
}
/** Una esquina redondeada donde el navegador no trae `roundRect` (Safari anterior al 16). */
export function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  if (typeof c.roundRect === "function") { c.roundRect(x, y, w, h, r); return; }
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
/** ¿Este navegador devuelve los puntos tal cual? Uno que protege el lienzo contra huellas (Brave, Firefox estricto) los cambia o no los da. */
let leeBien: boolean | null = null;
function lienzoFiel(): boolean {
  if (leeBien !== null) return leeBien;
  try {
    const c = lienzo(2, 1), x = pluma(c, true);
    x.fillStyle = "#ff0000"; x.fillRect(0, 0, 1, 1);
    x.fillStyle = "#0000ff"; x.fillRect(1, 0, 1, 1);
    const d = x.getImageData(0, 0, 2, 1).data;
    leeBien = d[0]! > 235 && d[2]! < 20 && d[6]! > 235 && d[4]! < 20;
    soltar(c);
  } catch {
    leeBien = false;
  }
  return leeBien;
}

/**
 * El ancho y el alto que dice la cabecera, antes de abrir nada: una imagen lisa de 12000 x 9000 pesa 3 MB y abrirla pide
 * 430. PNG, GIF, WebP y JPG. En un JPG las medidas pueden venir después de una foto chica y los datos de la cámara: se
 * sigue leyendo de a 256 KB, hasta 8 MB.
 */
export async function medidas(archivo: Blob | Uint8Array): Promise<[number, number] | null> {
  const leer = async (a: number, b: number): Promise<DataView> => {
    if (!(archivo instanceof Uint8Array)) return new DataView(await archivo.slice(a, b).arrayBuffer());
    const u = archivo.subarray(a, b);
    return new DataView(u.buffer, u.byteOffset, u.byteLength);
  };
  const tam = archivo instanceof Uint8Array ? archivo.byteLength : archivo.size;
  let b = await leer(0, 256 * 1024);
  const c = cabecera(b);
  if (c) return c;
  if (b.byteLength > 4 && b.getUint16(0) === 0xffd8) {
    const fin = Math.min(tam, 8 * 1048576);
    let base = 0, i = 2;
    while (i + 9 < fin) {
      if (i + 9 >= base + b.byteLength) {
        base = i;
        b = await leer(i, Math.min(fin, i + 256 * 1024));
        if (b.byteLength < 10) break;
      }
      const at = (k: number): number => b.getUint8(k - base);
      if (at(i) !== 0xff) { i++; continue; }
      const t = at(i + 1);
      if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) return [(at(i + 7) << 8) | at(i + 8), (at(i + 5) << 8) | at(i + 6)];
      i += t === 0xff ? 1 : (t >= 0xd0 && t <= 0xd9) || t === 0x01 ? 2 : 2 + ((at(i + 2) << 8) | at(i + 3));
    }
  }
  return null;
}
/**
 * Las medidas de una imagen cuya cabecera no se sabe leer (AVIF, HEIC, BMP, ICO, TIFF, o un JPG raro), sin decodificarla: una
 * etiqueta de imagen conoce su ancho y su alto al cargar, y los puntos se decodifican recién al dibujarla, cosa que acá no pasa.
 * Así un archivo chico que dice medir decenas de miles de puntos de lado se frena antes de pedir la memoria. Null si el
 * navegador tampoco la sabe abrir así.
 */
export async function medidasDelNavegador(archivo: Blob): Promise<[number, number] | null> {
  if (typeof Image === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(archivo), im = new Image();
  im.decoding = "async";
  try {
    await new Promise<void>((ok, mal) => {
      im.onload = () => ok();
      im.onerror = () => mal(new Error("no abre"));
      im.src = url;
    });
    return im.naturalWidth > 0 && im.naturalHeight > 0 ? [im.naturalWidth, im.naturalHeight] : null;
  } catch {
    return null;
  } finally {
    im.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}
const topePuntos = (): number => (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? LIMITE.tactil : LIMITE.pixeles);

/**
 * Si este navegador achica una imagen al abrirla (`resizeWidth` de `createImageBitmap`), sin pedir antes la memoria de la
 * imagen entera. Se prueba una vez con un lienzo de 2 x 2: el que no sabe devuelve el tamaño de siempre.
 */
let achicaAlAbrir: Promise<boolean> | null = null;
function sabeAchicarAlAbrir(): Promise<boolean> {
  return (achicaAlAbrir ??= (async () => {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return false;
    const c = lienzo(2, 2);
    try {
      const b = await createImageBitmap(c, { resizeWidth: 1, resizeHeight: 1 });
      const si = b.width === 1 && b.height === 1;
      b.close?.();
      return si;
    } catch {
      return false;
    } finally {
      soltar(c);
    }
  })());
}
const esSvg = (a: Blob): boolean => /svg/i.test(a.type) || /\.svg$/i.test((a as File).name ?? "");

/** Un `url(...)` de CSS, con o sin comillas. */
const URL_CSS = /url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi;
/** Saca de un texto de CSS las imágenes incrustadas: se decodificarían enteras sin pasar por el tope de puntos. */
const sinIncrustadas = (css: string): string => css.replace(URL_CSS, (u) => (/data:/i.test(u) ? "none" : u));
/**
 * Lo que puede traer una imagen incrustada sin escribir `url(data:` tal cual: `image-set("data:...")` con una cadena, `src(`,
 * o un escape del CSS (`u\72l(`, `d\61ta:`). Un logo no necesita nada de eso: el estilo o el atributo que lo tenga sale entero.
 */
const RARO_CSS = /data:|\\|image-set|src\(/i;

/**
 * Deja un SVG listo para dibujarse adentro de una etiqueta de imagen. La seguridad viene de la etiqueta y de validarLogo: lo
 * que sigue es prolijidad y memoria. Lo que pide algo de afuera no carga y dejaría un ícono roto, así que sale. Una imagen
 * incrustada se queda solo si su cabecera dice cuánto mide y entra en el `tope` de puntos: un PNG liso de decenas de miles
 * de puntos de lado pesa poco comprimido y se decodificaría entero antes de achicarse. Lo que no se puede medir (otro SVG
 * adentro, una imagen sin cabecera legible) sale, y también lo incrustado en un estilo. Si dibujaría más de `topeFiguras`
 * figuras, es pesado: el sitio usa siempre TOPE_FIGURAS, y una prueba puede pasar uno chico para no armar miles de etiquetas.
 */
export async function limpiarSvg(doc: Document, tope: number, topeFiguras = TOPE_FIGURAS): Promise<void> {
  // El tope cuenta todas las imágenes juntas: el navegador las decodifica a todas para dibujar el SVG, y muchas chicas
  // pesan en memoria lo mismo que una enorme.
  let suma = 0;
  for (const e of [...doc.querySelectorAll("script, foreignObject, image, use, feImage")]) {
    const h = (e.getAttribute("href") ?? e.getAttribute("xlink:href") ?? e.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "").trim();
    if (e.localName === "script" || e.localName === "foreignObject") e.remove();
    else if (h.startsWith("#")) continue;
    else if (!/^data:image\//i.test(h)) e.remove();
    else {
      const m = /^data:image\/([a-z0-9.+-]+)[^,]*;base64,/i.exec(h);
      let medida: [number, number] | null = null;
      if (m && !/svg/i.test(m[1] ?? "")) {
        try {
          const crudo = atob(h.slice(m[0].length).replace(/\s+/g, ""));
          medida = await medidas(Uint8Array.from(crudo, (c) => c.charCodeAt(0)));
        } catch {
          medida = null;
        }
      }
      if (!medida) e.remove();
      else if ((suma += medida[0] * medida[1]) > tope) throw new LogoError("pesada");
    }
  }
  for (const s of doc.querySelectorAll("style")) {
    const css = sinIncrustadas(s.textContent ?? "");
    if (RARO_CSS.test(css)) s.remove();
    else s.textContent = css;
  }
  for (const e of doc.querySelectorAll("*")) {
    for (const a of [...e.attributes]) {
      // La imagen incrustada de un `image` o un `feImage` ya se midió arriba.
      if ((e.localName === "image" || e.localName === "feImage") && /^(xlink:)?href$/i.test(a.name)) continue;
      const v = /url\(/i.test(a.value) && /data:/i.test(a.value) ? sinIncrustadas(a.value) : a.value;
      if (RARO_CSS.test(v)) e.removeAttributeNode(a);
      else if (v !== a.value) e.setAttribute(a.name, v);
    }
  }
  if (figurasDe(doc, topeFiguras) > topeFiguras) throw new LogoError("pesada");
}

/**
 * Lo más que puede dibujar un SVG, contando cada copia que hace un `use`. Un logo complejo, uno calcado de una foto, no llega
 * a unas miles. Uno chico que se copia a sí mismo (diez grupos de diez copias del de abajo) pide miles de millones, y
 * dibujarlo traba la pestaña antes de que ningún otro tope pueda cortarlo.
 */
export const TOPE_FIGURAS = 20000;
/** Cuántas figuras dibujaría el SVG con sus copias. Se deja de contar pasado el tope. Una copia de sí misma no se dibuja. */
function figurasDe(doc: Document, tope: number): number {
  const porId = new Map<string, Element>(), hechas = new Map<Element, number>(), abiertas = new Set<Element>();
  for (const e of doc.querySelectorAll("[id]")) if (!porId.has(e.id)) porId.set(e.id, e);
  const contar = (e: Element): number => {
    const ya = hechas.get(e);
    if (ya !== undefined) return ya;
    if (abiertas.has(e)) return 0;
    abiertas.add(e);
    let n = 1;
    if (e.localName === "use") {
      const h = (e.getAttribute("href") ?? e.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "").trim();
      const a = h.startsWith("#") ? porId.get(h.slice(1)) : undefined;
      if (a) n += contar(a);
    }
    for (const c of e.children) {
      if (n > tope) break;
      n += contar(c);
    }
    abiertas.delete(e);
    hechas.set(e, n);
    return n;
  };
  try {
    return contar(doc.documentElement);
  } catch {
    // Tan anidado que la cuenta no entra: tampoco entraría al dibujarlo.
    return Infinity;
  }
}

/** Una imagen abierta: lo que se dibuja, sus medidas y si es un dibujo vectorial. */
export interface Abierta { src: Origen; w: number; h: number; vectorial: boolean }
/** Suelta lo que ocupa una imagen abierta. */
export const cerrar = (a: Abierta | null): void => {
  if (a && "close" in a.src && typeof a.src.close === "function") a.src.close();
  // Un SVG se abre como un lienzo de 1200 px: se suelta ya, sin esperar al recolector.
  else if (a && typeof HTMLCanvasElement !== "undefined" && a.src instanceof HTMLCanvasElement) soltar(a.src);
};

/**
 * Abre lo que trajo la persona. Frena antes de abrir lo que pesa o mide de más. Un SVG se dibuja adentro de una etiqueta de
 * imagen, a 1200 px: ahí no corre código ni sale a buscar nada, y desde ese momento es una imagen más (nunca viaja como
 * SVG). `createImageBitmap` endereza sola una foto según el dato de giro de la cámara.
 */
export async function abrir(archivo: Blob): Promise<Abierta> {
  const svg = esSvg(archivo);
  if (archivo.size > (svg ? LIMITE.svg : LIMITE.bytes)) throw new LogoError("pesada");
  // Lo que no trae una cabecera que se sepa leer se mide igual antes de abrirlo: el tope corre antes de pedir la memoria.
  const m = svg ? await medidas(archivo) : ((await medidas(archivo)) ?? (await medidasDelNavegador(archivo))), tope = topePuntos();
  // Una foto de cámara pasa el tope de un celular (48 millones de puntos y más): si el navegador sabe achicarla al abrirla,
  // se abre ya achicada a 2048 de lado, sin pedir la memoria de la foto entera. Más que el tope de una computadora, no.
  const achicar = tope === LIMITE.tactil ? ENTERA_TACTIL : tope;
  const achicada = !svg && !!m && m[0] * m[1] > achicar && m[0] * m[1] <= LIMITE.pixeles && (await sabeAchicarAlAbrir());
  if (m && m[0] * m[1] > tope && !achicada) throw new LogoError("pesada");
  let src: Origen | null = null;
  try {
    if (svg) {
      // La seguridad viene de la etiqueta de imagen y de validarLogo. `limpiarSvg` saca lo que pide algo de afuera y frena
      // una imagen incrustada que pase el tope de puntos.
      const doc = new DOMParser().parseFromString(await archivo.text(), "image/svg+xml");
      if (doc.querySelector("parsererror") || doc.documentElement.nodeName !== "svg") throw new LogoError("no-abre");
      await limpiarSvg(doc, tope);
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: "image/svg+xml" })), im = new Image();
      im.src = url;
      try {
        await im.decode();
      } finally {
        URL.revokeObjectURL(url);
      }
      const r = (im.naturalWidth || 300) / (im.naturalHeight || 300), w = r >= 1 ? LIMITE.fino : LIMITE.fino * r, h = w / r;
      im.width = w;
      im.height = h;
      const c = lienzo(w, h);
      pluma(c).drawImage(im, 0, 0, c.width, c.height);
      src = c;
    } else {
      if (achicada && m) {
        src = await createImageBitmap(archivo, m[0] >= m[1] ? { resizeWidth: LIMITE.original, resizeQuality: "high" } : { resizeHeight: LIMITE.original, resizeQuality: "high" });
        if (src.width * src.height > tope) throw new LogoError("pesada");
      }
      // Sin medidas por ningún lado, uno grande se pide ya achicado a 2048 por su lado largo: decodificarlo entero pediría
      // cientos de MB en un celular. Una copia de 64 de ancho dice antes si es ancha o alta: pedirla por el ancho a una muy
      // alta y angosta la agrandaría. Donde el navegador no sabe achicar al abrir, se abre entero y se mide después.
      if (!src && !m && archivo.size > 4 * 1048576 && (await sabeAchicarAlAbrir())) {
        try {
          const muestra = await createImageBitmap(archivo, { resizeWidth: 64, resizeQuality: "low" });
          const alta = muestra.height > muestra.width;
          muestra.close?.();
          src = await createImageBitmap(archivo, alta ? { resizeHeight: LIMITE.original, resizeQuality: "high" } : { resizeWidth: LIMITE.original, resizeQuality: "high" });
        } catch {
          src = null;
        }
      }
      src ??= await createImageBitmap(archivo);
      if (!m && src.width * src.height > tope) throw new LogoError("pesada");
    }
    if (!src.width || !src.height) throw new LogoError("no-abre");
  } catch (e) {
    if (src) cerrar({ src, w: 0, h: 0, vectorial: svg });
    throw e instanceof LogoError ? e : new LogoError("no-abre");
  }
  return { src, w: src.width, h: src.height, vectorial: svg };
}

/** Saca el fondo en grande. En el contorno la transparencia es gradual y al color se le quita lo que tenía de fondo: sin halo. */
function sacar(c: Lienzo, F: Fondo, M: Uint8Array, D: Float32Array, B: NonNullable<ReturnType<typeof bloques>>, im: Imagen, x0: number, y0: number, x1: number, y1: number): void {
  const ctx = pluma(c, true), img = ctx.getImageData(0, 0, c.width, c.height), d = img.data, W = c.width, H = c.height, w = im.w, h = im.h;
  // En la imagen chica: 0 es todo tinta, 1 es todo fondo, y lo demás es contorno, con la distancia de la tinta de al lado.
  const es = new Float32Array(w * h), fuera = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || !!M[y * w + x] || B.muerta(y * w + x);
  for (let y = Math.max(0, ((y0 * h) | 0) - 1); y < Math.min(h, y1 * h + 2); y++) {
    for (let x = Math.max(0, ((x0 * w) | 0) - 1); x < Math.min(w, x1 * w + 2); x++) {
      let f = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (fuera(x + dx, y + dy)) f++;
      if (!f) continue;
      if (f === 9) { es[y * w + x] = 1; continue; }
      let t = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (!fuera(x + dx, y + dy)) t = Math.max(t, D[(y + dy) * w + x + dx]!);
      es[y * w + x] = 2 + t;
    }
  }
  const piso = F.T * 0.4;
  for (let y = 0; y < H; y++) {
    const v = y0 + ((y + 0.5) / H) * (y1 - y0), Y = Math.min(h - 1, (v * h) | 0);
    for (let x = 0; x < W; x++) {
      const u = x0 + ((x + 0.5) / W) * (x1 - x0), e = es[Y * w + Math.min(w - 1, (u * w) | 0)]!, i = (y * W + x) * 4;
      if (!e) continue;
      if (e === 1) { d[i + 3] = 0; continue; }
      const a = ceñir((F.dist(d[i]!, d[i + 1]!, d[i + 2]!, u - 0.5, v - 0.5) - piso) / Math.max(6, (e - 2) * 0.92 - piso), 0, 1);
      d[i + 3] = Math.round(a * 255);
      if (a > 0.04 && a < 1) {
        const b = F.en(u - 0.5, v - 0.5);
        for (let k = 0; k < 3; k++) d[i + k] = ceñir(b[k]! + (d[i + k]! - b[k]!) / a, 0, 255);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Todo lo que hace falta para editar, a partir de la imagen abierta. Va por etapas: `preparar` las corre de un tirón y
 * `prepararSinTrabar` le devuelve el hilo a la página entre una y otra, y se corta si llegó otra imagen.
 */
function* pasos(a: Abierta): Generator<undefined, Preparado<Lienzo>, undefined> {
  // Los lienzos que arma el motor: todo lo que no queda en lo que se devuelve se suelta al salir, también si la imagen se
  // abandona (llegó otra) o si no trae nada. Safari cuenta su memoria aparte y deja de dibujar si se junta mucha.
  const hechos: Lienzo[] = [];
  let sale: Preparado<Lienzo> | null = null;
  try {
    sale = yield* acomodar(a, (c) => (hechos.push(c), c));
    return sale;
  } finally {
    const quedan = new Set(sale ? [sale.entera, sale.tinta, sale.simbolo?.tinta] : []);
    for (const c of hechos) if (!quedan.has(c)) soltar(c);
  }
}
function* acomodar({ src, w, h, vectorial }: Abierta, hecho: (c: Lienzo) => Lienzo): Generator<undefined, Preparado<Lienzo>, undefined> {
  // Una sola pasada sobre la imagen grande: la de trabajo sale de la entera, no de otra vuelta sobre el original.
  const kf = Math.min(1, LIMITE.fino / Math.max(w, h)), entera = hecho(achicar(src, 0, 0, w, h, w * kf, h * kf));
  const e = Math.min(1, LIMITE.trabajo / Math.max(w, h)), chica = hecho(achicar(entera, 0, 0, entera.width, entera.height, Math.max(1, w * e), Math.max(1, h * e)));
  const infoFoto: Tinta = { densidad: 1, radio: Math.hypot(0.5, 0.5 * (h / w)), contorno: [], cubos: [] };
  const comoFoto = (im: Imagen | null): Preparado<Lienzo> => ({
    tipo: "foto", entera, tinta: entera, caja: [0, 0, 1, 1], nativo: [w, h], nativoEntera: [w, h], vectorial, placa: BLANCO, colores: [],
    fondoOriginal: null, letras: [], giro: 0, foco: im ? foco(im) : { cx: 0.5, cy: 0.5, lado: 1 }, info: infoFoto,
  });
  // Un navegador que protege el lienzo cambia los puntos o no los da: se usa la imagen entera, sin sacar nada, y no se dice No abre.
  if (!lienzoFiel()) return comoFoto(null);
  let im: Imagen;
  try {
    im = datos(chica);
  } catch {
    return comoFoto(null);
  }
  yield;
  const N = im.w * im.h, dd = im.d;
  let huecos = 0;
  for (let p = 0; p < N; p++) if (dd[p * 4 + 3]! < 16) huecos++;
  const alfa = huecos / N > 0.004;
  if (huecos / N > 0.9995) throw new LogoError("vacia");
  let F: Fondo | null = null, M: Uint8Array | null = null, D: Float32Array | null = null, abierta = false;
  if (alfa) {
    M = new Uint8Array(N);
    for (let p = 0; p < N; p++) M[p] = dd[p * 4 + 3]! < 12 ? 1 : 0;
  } else if ((F = medirFondo(im))) {
    ({ M, D, abierta } = inundar(im, F));
    yield;
    // Segunda pasada con todo el fondo encontrado: la luz despareja se entiende mejor con más puntos.
    if (F.m) {
      const pts: Punto[] = [];
      for (let p = 0, s = Math.max(1, (N / 6000) | 0); p < N; p += s) {
        if (!M[p]) continue;
        const x = p % im.w, y = (p / im.w) | 0, i = p * 4;
        pts.push([x / im.w - 0.5, y / im.h - 0.5, dd[i]!, dd[i + 1]!, dd[i + 2]!]);
      }
      if (pts.length > 60) {
        conModelo(F, ajustar(pts));
        ({ M, D, abierta } = inundar(im, F));
      }
    }
    let n = 0;
    for (let p = 0; p < N; p++) n += M[p]!;
    // Todo del mismo color: no hay nada que mostrar.
    if (n / N > 0.9985) throw new LogoError("vacia");
    if (n / N < 0.05) F = M = null;
  }
  yield;
  const B = M && bloques(M, im.w, im.h, !alfa);
  if (!B || !M) return comoFoto(im);
  // El recorte sale de la imagen grande, no de la achicada: un logo chico en una foto enorme sigue nítido.
  const c = B.caja, x0 = Math.max(0, c.x0 - 1) / im.w, y0 = Math.max(0, c.y0 - 1) / im.h, x1 = Math.min(im.w, c.x1 + 2) / im.w, y1 = Math.min(im.h, c.y1 + 2) / im.h;
  const rw = (x1 - x0) * w, rh = (y1 - y0) * h, k = Math.min(1, LIMITE.fino / Math.max(rw, rh));
  const tinta = hecho(achicar(src, x0 * w, y0 * h, rw, rh, rw * k, rh * k));
  if (F && D) sacar(tinta, F, M, D, B, im, x0, y0, x1, y1);
  soltar(chica);
  yield;
  const k2 = Math.min(1, 260 / Math.max(tinta.width, tinta.height)), chico = hecho(achicar(tinta, 0, 0, tinta.width, tinta.height, tinta.width * k2, tinta.height * k2));
  const lab = F ? oklab(...aRGB(F.color)) : null;
  const conColor = !!F && !F.dos && !!lab && (Math.hypot(lab[1], lab[2]) > 0.045 || lab[0] < 0.45);
  const { info, colores, placa: placaSola } = vestir(mirarTinta(datos(chico)), F ? F.color : null, conColor, abierta);
  soltar(chico);
  yield;
  // Las letras se buscan sobre la placa que sale sola, en una copia de 480 px: lo que ahí se lee es lo que se va a leer.
  const kl = Math.min(1, LIMITE.letras / Math.max(tinta.width, tinta.height)), paraLetras = hecho(achicar(tinta, 0, 0, tinta.width, tinta.height, tinta.width * kl, tinta.height * kl));
  const [pr, pg, pb] = aRGB(placaSola), vistas = datos(paraLetras), filas = letras(vistas, 0.299 * pr + 0.587 * pg + 0.114 * pb), sim = simbolo(vistas, filas);
  soltar(paraLetras);
  // El símbolo solo, recortado de la tinta grande: la salida de un logo cuyas letras chicas no se pueden agrandar.
  let simb: Preparado<Lienzo>["simbolo"] = null;
  if (sim) {
    const sx = sim[0] * tinta.width, sy = sim[1] * tinta.height, sw = (sim[2] - sim[0]) * tinta.width, sh = (sim[3] - sim[1]) * tinta.height, ts = hecho(achicar(tinta, sx, sy, sw, sh, sw, sh));
    const ks = Math.min(1, 260 / Math.max(sw, sh)), chs = hecho(achicar(ts, 0, 0, ts.width, ts.height, ts.width * ks, ts.height * ks));
    simb = { tinta: ts, caja: sim, info: mirarTinta(datos(chs)) };
    soltar(chs);
  }
  return {
    tipo: alfa ? "transparente" : F?.dos ? "cuadricula" : conColor ? "recuadro" : "liso", entera, tinta, caja: [x0, y0, x1, y1], nativo: [rw, rh], nativoEntera: [w, h],
    vectorial, info, colores, fondoOriginal: F ? F.color : null, placa: placaSola, letras: filas, simbolo: simb, giro: girarSolo(filas, tinta.width, tinta.height),
  };
}
/** Acomoda de un tirón. */
export function preparar(a: Abierta): Preparado<Lienzo> {
  const it = pasos(a);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}
/** Acomoda por etapas, devolviéndole el hilo a la página entre una y otra. Se corta (`tarde`) si `sigue` dice que no. */
export async function prepararSinTrabar(a: Abierta, sigue: () => boolean = () => true): Promise<Preparado<Lienzo>> {
  const it = pasos(a);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    await new Promise((q) => setTimeout(q, 0));
    if (!sigue()) {
      // Cortarla corre su `finally`: los lienzos de la imagen abandonada se sueltan ya.
      it.return(undefined as never);
      throw new LogoError("tarde");
    }
  }
}
/** Lo más que pesa la imagen que se guarda para volver a editar: con ocho en Tus logos, no pasan de ocho megas en el aparato. */
export const TOPE_ORIGINAL = 1048576;
/**
 * La imagen que se guarda para volver a editar: a 2048 px como mucho y redibujada, así se pierden los datos de la cámara. Un
 * SVG chico, tal cual. Donde el navegador no escribe WebP (Safari) sale un PNG, que con una foto pesa varios megas: se
 * achica de a poco hasta entrar en `TOPE_ORIGINAL`. Un SVG pesado se guarda redibujado, igual que una foto.
 */
export async function reducirOriginal({ src, w, h, vectorial }: Abierta, archivo: Blob): Promise<Blob | null> {
  if (vectorial && archivo.size <= TOPE_ORIGINAL) return archivo;
  const mayor = Math.max(w, h);
  // La imagen abierta se lee una sola vez, antes de la primera espera: quien la abrió la cierra apenas termina de
  // acomodarla, sin esperar esta copia, y un ImageBitmap cerrado ya no se puede dibujar. Las vueltas siguientes achican
  // desde esa primera copia. Si algo falla, no hay copia: Listo guarda con su respaldo y nunca queda trabado.
  let base: Lienzo | null = null;
  try {
    const k0 = Math.min(1, LIMITE.original / mayor);
    base = achicar(src, 0, 0, w, h, w * k0, h * k0);
    for (let lado: number = LIMITE.original; ; lado = Math.round(Math.min(lado, mayor) * 0.7)) {
      const k = Math.min(1, lado / mayor), c = k === k0 ? null : achicar(base, 0, 0, base.width, base.height, w * k, h * k), de = c ?? base;
      const b = await new Promise<Blob | null>((r) => de.toBlob(r, "image/webp", 0.92));
      if (c) soltar(c);
      if (!b || b.size <= TOPE_ORIGINAL || lado <= 512) return b;
    }
  } catch {
    return null;
  } finally {
    if (base) soltar(base);
  }
}

/* ------------------------------------------------------------- dibujar la placa: lo usan el editor, las muestras y el archivo */

export function redondear(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, forma: Forma, q = 0.12): void {
  c.beginPath();
  if (forma === "circulo") c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7);
  else rr(c, x, y, w, h, Math.min(w, h) * q);
}
/** La versión del lienzo, achicada de a mitades, que queda apenas más grande que lo que se va a dibujar. Se guarda: mover no la rehace. */
const NIVELES = new WeakMap<Lienzo, Lienzo[]>();
export function nivel(c: Lienzo, w: number): Lienzo {
  let L = NIVELES.get(c);
  if (!L) NIVELES.set(c, (L = [c]));
  let i = 0;
  while (L[i]!.width / 2 >= w && L[i]!.width > 8 && L[i]!.height > 3) {
    if (!L[i + 1]) {
      const n = lienzo(L[i]!.width / 2, L[i]!.height / 2);
      pluma(n).drawImage(L[i]!, 0, 0, n.width, n.height);
      L.push(n);
    }
    i++;
  }
  return L[i]!;
}
/** Un lienzo que se vuelve a usar con otro dibujo: lo que se guardó de él ya no vale. */
export function tocar(c: Lienzo): void {
  const L = NIVELES.get(c);
  if (L) { for (const n of L.slice(1)) soltar(n); NIVELES.delete(c); }
  olvidarVisto(c);
}
/**
 * Suelta los lienzos de una imagen que ya no se edita (llegó otra, o se cerró la ventana): la entera, la tinta, el símbolo y
 * las versiones achicadas que se guardaron de cada uno. Un celular que prueba muchas imágenes seguidas no junta lienzos de
 * 1200 px hasta que pase el recolector.
 */
export function soltarPreparado(p: Preparado<Lienzo> | null | undefined): void {
  if (!p) return;
  for (const c of new Set([p.entera, p.tinta, p.simbolo?.tinta])) {
    if (!c) continue;
    tocar(c);
    soltar(c);
  }
}
function pintarLogo(c: CanvasRenderingContext2D, g: ReturnType<typeof lugar<Lienzo>>, giro: number): void {
  const w = giro % 2 ? g.h : g.w, h = giro % 2 ? g.w : g.h, m = c.getTransform();
  c.save();
  c.translate(g.cx, g.cy);
  c.rotate((giro * Math.PI) / 2);
  c.drawImage(nivel(g.f, w * Math.hypot(m.a, m.b)), -w / 2, -h / 2, w, h);
  c.restore();
}
/** La placa dibujada. Con `destino` se dibuja en ese lienzo en lugar de crear otro: es lo que se repite en cada cuadro de un gesto. */
export function placa(p: Preparado<Lienzo>, s: Receta, W: number, H: number, esc = 1, recta = false, destino?: Lienzo): Lienzo {
  const a = Math.max(1, Math.round(W * esc)), b = Math.max(1, Math.round(H * esc));
  let c = destino;
  if (c) {
    if (c.width !== a || c.height !== b) { c.width = a; c.height = b; }
    tocar(c);
  } else c = lienzo(W * esc, H * esc);
  const x = pluma(c), g = lugar(p, s, W, H);
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.clearRect(0, 0, c.width, c.height);
  x.save();
  x.scale(esc, esc);
  // En el archivo las esquinas van rectas y cada pantalla las redondea. Las que se eligieron a mano van dibujadas.
  if (s.forma === "circulo" || !recta || (!g.sin && (s.esquinas ?? ESQUINAS) !== ESQUINAS)) { redondear(x, 0, 0, W, H, s.forma, g.sin ? 0 : s.esquinas ?? ESQUINAS); x.clip(); }
  if (!g.sin) { x.fillStyle = g.lleno ? BLANCO : s.fondo === "vino" ? (p.fondoOriginal ?? BLANCO) : s.fondo; x.fillRect(0, 0, W, H); }
  pintarLogo(x, g, s.giro);
  x.restore();
  return c;
}

/** El archivo que viaja, ya validado, y el lienzo con lo que se va a ver. */
export interface Exportado { blob: Blob; t: "image/webp" | "image/png"; lienzo: Lienzo; p: number; lado: number; w: number; h: number }
const INTENTOS: ReadonlyArray<readonly [number, number]> = [[512, 0.9], [512, 0.8], [512, 0.66], [400, 0.8], [400, 0.62], [300, 0.8], [256, 0.6], [192, 0.6]];
const INTENTOS_PNG = [512, 400, 300, 256, 192, 160, 128, 96];
let escribeWebp: boolean | null = null;
/**
 * El archivo que viaja: hasta 512 px y 48 KB, aplanado salvo que sea sin fondo. WebP bajando calidad y después tamaño.
 * Donde el navegador no escribe WebP (Safari devuelve PNG), PNG cada vez más chico. `sigue` corta entre intentos si ya
 * hay un cambio más nuevo. Cada intento pasa por la misma validación que el enlace: si un redondeo lo deja afuera, se
 * prueba el siguiente. Un intento que no da archivo (sin memoria para ese tamaño) no corta: se prueba uno más chico.
 */
export async function exportar(p: Preparado<Lienzo>, s: Receta, tope = LOGO_MAX_BYTES, sigue: () => boolean = () => true): Promise<Exportado> {
  const q = plano(p, s).p;
  const hacer = async (lado: number, tipo: string, cal?: number): Promise<Blob | null> => {
    if (!sigue()) throw new LogoError("tarde");
    const c = placa(p, s, q >= 1 ? lado : lado * q, q >= 1 ? lado / q : lado, 1, true), b = await new Promise<Blob | null>((r) => c.toBlob(r, tipo, cal));
    soltar(c);
    return b;
  };
  const listo = async (b: Blob, m: [number, number]): Promise<Exportado> => {
    const bm = await createImageBitmap(b), v = lienzo(bm.width, bm.height);
    pluma(v).drawImage(bm, 0, 0);
    bm.close();
    return { blob: b, t: b.type === "image/png" ? "image/png" : "image/webp", lienzo: v, p: q, lado: Math.max(v.width, v.height), w: m[0], h: m[1] };
  };
  const sirve = async (b: Blob): Promise<[number, number] | null> => (b.size <= tope ? validar(new Uint8Array(await b.arrayBuffer()), b.type) : null);
  let desde = 0;
  if (escribeWebp !== false) {
    for (const [lado, cal] of INTENTOS) {
      const b = await hacer(lado, "image/webp", cal);
      if (!b) continue;
      if (b.type !== "image/webp") {
        escribeWebp = false;
        const m = await sirve(b);
        if (m) return listo(b, m);
        desde = 1;
        break;
      }
      escribeWebp = true;
      const m = await sirve(b);
      if (m) return listo(b, m);
    }
  }
  if (escribeWebp !== true) {
    for (const lado of INTENTOS_PNG.slice(desde)) {
      const b = await hacer(lado, "image/png");
      const m = b && (await sirve(b));
      if (b && m) return listo(b, m);
    }
  }
  throw new LogoError("pesada");
}
/** Lo que se sabe del archivo que llegó, mirado una vez: el apoyo lo decide cada pantalla con el mismo archivo que va a mostrar. */
export const mirarArchivo = (c: Lienzo): Tinta => mirarLogo(c).tinta;
/** La placa y la caja de la tinta de un archivo que llegó, mirados una vez. */
export const mirarPlaca = (c: Lienzo): ReturnType<typeof placaDe> => mirarLogo(c).placa;
