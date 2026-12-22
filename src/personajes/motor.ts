/**
 * Cómo se elige y cómo se arma una figura. Todo sale de la clave, sin azar, y nada de acá sabe quién está en la lista ni qué salió.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 */

import type { Clave } from "./clave";
import { CARAS } from "./dibujos";
import { nombres, trazos, type Gesto, type Nivel, type Trazo } from "./piezas";
import { semilla } from "./semilla";

/** Todas las piezas, en el orden que decide a quién le toca cada una. */
export const PIEZAS = /* @__PURE__ */ (() => ({
  cabezas: nombres("cabezas"),
  pelos: nombres("pelos"),
  caras: Object.keys(CARAS),
  cuerpos: nombres("cuerpos"),
  detalles: ["nada", ...nombres("detalles")],
  tonos: ["claro", "oscuro"],
  poses: ["quieta", "ladeada", "atenta"],
  lados: ["izquierda", "derecha"],
}) as const)();

type Tono = (typeof PIEZAS.tonos)[number];
/** Celdas sueltas con su tono, por su lugar en la grilla leída de corrido. Van en el orden en que se pintan. */
type Celdas = ReadonlyMap<number, number>;

// 4 es piel: se pinta como 1, y la ropa clara que la toca lleva una línea en el medio
const TONOS: Readonly<Record<Tono, Readonly<Record<string, number>>>> = {
  claro: { b: 3, a: 1, 1: 4 },
  oscuro: { b: 1, a: 3, 1: 4 },
};

export const LLEVA: Readonly<Record<string, readonly string[]>> = { campera: ["nada", "camara", "mochila"], buzo: ["nada", "credencial", "camara"], camisa: ["nada", "camara"], tejido: ["nada", "mochila", "camara"] };
export const NO_VAN = /^(chulo|vincha) (poncho|tejido)|chulo remera|(sombrero|flequillo) poncho/; // dos guiños juntos parecían un disfraz
export const GORRO = /gorra|sombrero|boina|chulo|lana|auri/; // el pelo que asoma va siempre en medio

/** Las piezas que le tocaron a alguien. */
export interface Eleccion {
  readonly cabeza: string;
  readonly pelo: string;
  readonly tonoPelo: Tono;
  readonly cara: string;
  readonly cuerpo: string;
  readonly tonoCuerpo: Tono;
  readonly detalle: string;
  readonly pose: (typeof PIEZAS.poses)[number];
  readonly lado: (typeof PIEZAS.lados)[number];
}

/** Qué piezas le tocan a una clave. Cada grupo se elige aparte, para que dos nombres parecidos no compartan media figura. */
export function elegir(clave: Clave): Eleccion {
  const toca = <T>(que: string, lista: readonly T[]): T => lista[semilla(que + clave) % lista.length] as T;
  const pelo = toca("pelo ", PIEZAS.pelos);
  let cara = toca("cara ", PIEZAS.caras);
  let cuerpo = toca("cuerpo ", PIEZAS.cuerpos);
  let tonoPelo = toca("tono pelo ", PIEZAS.tonos);
  if (cara === "sol" && /lana|chulo/.test(pelo)) cara = "carcajada"; // parecía encapuchado
  if (NO_VAN.test(pelo + " " + cuerpo)) cuerpo = "chalina";
  if ((CARAS[cara]?.[2] || cuerpo === "tejido") && !GORRO.test(pelo)) tonoPelo = "oscuro"; // pelo claro con lentes parecía canoso
  return {
    cabeza: toca("cabeza ", PIEZAS.cabezas), pelo, tonoPelo, cara,
    cuerpo, tonoCuerpo: toca("tono cuerpo ", PIEZAS.tonos), detalle: toca("detalle ", LLEVA[cuerpo] || ["nada"]),
    pose: toca("pose ", PIEZAS.poses), lado: toca("lado ", PIEZAS.lados),
  };
}

// Las celdas de un dibujo, con su tono. Cuatro columnas desde costado van en sombra, y más afuera vuelve la luz.
function celdas(W: number, ops: readonly Trazo[], tono: Tono = "claro", costado = Infinity): Celdas {
  const M = new Map<number, number>();
  for (const [t, x, y, w, h, n, dx, dy] of ops) for (let i = 0; i < n * w * h; i++) {
    const r = (i / w / h) | 0, X = x + r * dx + (i % w), p = (y + r * dy + (((i / w) | 0) % h)) * W + X;
    if (X < W) M.set(p, t === "a" && X >= costado && X < costado + 4 ? 3 : TONOS[tono][t] || +t);
  }
  return M;
}

/** El tono que se ve: la piel se pinta como el principal. */
const color = (v: number | undefined): number => (v ? v % 3 || 3 : 0);

/** Pega unas celdas sobre la figura, con su línea alrededor y con tantas filas de sombra abajo. */
// linea: 1 separa todo lo que toca, 2 solo donde los tonos se confunden, 3 igual pero en medio
function pegar(g: number[], W: number, M: Celdas, linea = 0, sombra = 0): void {
  const borde: number[] = [];
  if (linea) for (const [p, v] of M) for (const d of [1, -1, W, -W]) {
    const q = p + d;
    if (g[q] && !M.has(q) && (linea < 2 || (color(g[q]) === color(v) && v !== 4))) borde.push(q);
  }
  for (const q of borde) g[q] = linea > 2 ? 3 : 2;
  if (sombra) for (const p of M.keys()) for (let q = p + W, n = sombra; n-- && g[q] && !M.has(q); q += W) if (color(g[q]) === 1) g[q] = 3;
  for (const [p, v] of M) if (p < g.length) g[p] = v;
}

/** Arma la figura con unas piezas, de atrás para adelante: el cuello, la ropa, la cabeza y, encima de todo, el gesto. */
export function armar(p: Eleccion, nivel: Nivel, gesto?: Gesto): number[][] {
  const grande = nivel === "grande";
  const W = grande ? 48 : 16;
  const gana = gesto === "gana";
  const vacia = () => Array<number>(W * W * 1.125).fill(0);
  const g = vacia();
  const k = vacia();
  const pon = (g: number[], que: string, cual?: string, tono?: Tono, costado?: number, linea?: number, sombra?: number): void => pegar(g, W, celdas(W, trazos(que, cual, nivel), tono, costado), linea, sombra);
  let [ojos, boca, lentes, hola, festeja, mira] = CARAS[p.cara] || [];
  if (gesto === "saluda") boca = hola;
  if (gana) { boca = festeja; ojos = mira || ojos; }
  if (gesto === "parpadea") ojos = ojos && "serenos";
  pon(g, "base", "cuello");
  pon(g, "cuerpos", p.cuerpo, p.tonoCuerpo, grande ? 41 : 13, grande ? 2 : 0);
  pon(g, "detalles", p.detalle, p.cuerpo === "buzo" ? "oscuro" : p.tonoCuerpo);
  const giro = grande ? PIEZAS.poses.indexOf(p.pose) : 0, recto = /vincha/.test(p.pelo) || GORRO.test(p.pelo);
  // los hombros acompañan: sube el del lado al que se inclina la cabeza
  if (giro > 0 && p.cuerpo !== "poncho") {
    const h = g.slice();
    h.forEach((_, i) => {
      const X = i % W, d = ((gesto ? 0 : +(X > 30) + +(X > 35) + +(X > 40)) - +(X < 7) - +(X < 12) - +(X < 17)) * (giro === 1 ? 1 : -1), q = i + d * W;
      g[i] = h[q < h.length ? q : h.length - W + X] || 0;
    });
  }
  // la cabeza va aparte, para poder inclinarla
  pon(k, "cabezas", p.cabeza); pon(k, "base", "nariz"); pon(k, "ojos", ojos);
  const anteojos = () => lentes && pon(k, "lentes", lentes);
  if (grande) anteojos();
  pon(k, "pelos", p.pelo, gana && !GORRO.test(p.pelo) ? "oscuro" : p.tonoPelo, grande ? 32 : 10, grande ? 1 : 3, +grande);
  if (!grande) anteojos();
  const M = new Map<number, number>();
  k.forEach((v, i) => {
    if (!v) return;
    let y = (i / W) | 0;
    const X = (i % W) + (giro === 1 ? 1 : giro > 1 ? -1 : 0) * (+(y < 6) + +(y < 12) + +(y < 24));
    if (giro > 0) y += recto ? 1 : giro === 1 ? +(X > 20) + +(X > 31) : +(X < 20) + +(X < 9); // los gorros no se parten
    if (X >= 0 && X < W) M.set(y * W + X, v);
  });
  pegar(g, W, M, 0, grande ? 2 : 1);
  const B = vacia(); // la boca baja entera con la cabeza
  pon(B, "bocas", boca);
  B.forEach((v, i) => { if (v) g[i + +(giro > 0) * W] = v; });
  const manga = p.cuerpo === "remera" ? "claro" : p.tonoCuerpo, vuelta = () => { for (let i = 0; i < g.length; i += W) g.splice(i, W, ...g.slice(i, i + W).reverse()); };
  pon(g, "gestos", gesto, manga, W, 1);
  if (gana) { vuelta(); pon(g, "gestos", "saluda", manga, W, 1); vuelta(); } // y del otro lado levanta la mano
  // lo que queda encerrado se pinta como el borde: en el tema claro se veía el fondo adentro de la figura
  if (grande) {
    const L = g.map((v, i): number | false => ![-1, 0, 1].some((a) => (i % W) + a >= 0 && (i % W) + a < W && (g[i + a - W] || g[i + a] || g[i + a + W])) && 1), pila: number[] = [];
    L.forEach((v, i) => v && (i < W || i % W < 1 || i % W > W - 2 || i >= g.length - W) && pila.push(i));
    for (const i of pila) if (L[i] == 1) { L[i] = 2; pila.push(i + 1, i - 1, i + W, i - W); }
    L.forEach((v, i) => v == 1 && [-1, 0, 1].forEach((a) => [-W, 0, W].forEach((b) => g[i + a + b] || (g[i + a + b] = 2))));
  }
  return Array.from({ length: g.length / W }, (_, y) => { const f = g.slice(y * W, y * W + W).map(color); return p.lado === "derecha" ? f.reverse() : f; });
}
