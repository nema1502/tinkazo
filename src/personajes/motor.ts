/**
 * Cómo se elige y cómo se arma una figura. Todo sale de la clave, sin azar, y nada de acá sabe quién está en la lista ni qué salió.
 *
 * Una vez que las figuras estén a la vista, nada de este archivo se cambia, tampoco el orden: la pieza de cada persona sale de
 * su lugar en la lista, así que sumar, sacar o mover una le cambia la figura a todos. `vectores.json` lo cuida.
 */

import { SEPARADOR, type Clave } from "./clave";
import { CARAS } from "./dibujos";
import { leerNombre, NOMBRE_PRIMERO, type LecturaConFuente } from "./genero";
import { conTinta, conTono, enSombra, parteDe, tonoDe } from "./partes";
import { dibujoDe, nombres, type Gesto, type Nivel } from "./piezas";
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

// 4 es piel: se pinta como 1, y la ropa clara que la toca lleva una línea en el medio. 5 es piel en sombra.
/** El tono de cada celda de un dibujo (ver `Dibujo`). */
const TONOS: Readonly<Record<Tono, string>> = { claro: "013432", oscuro: "031432" };

/** Qué puede llevar encima cada ropa, en el orden que decide a quién le toca. La que no está no lleva nada. */
export const LLEVA: Readonly<Record<string, readonly string[]>> = { campera: ["nada", "camara", "mochila"], buzo: ["nada", "credencial", "camara"], camisa: ["nada", "camara"], tejido: ["nada", "mochila", "camara"] };
export const NO_VAN = /^(?:chulo|vincha|trenzas|sombrero) (?:poncho|tejido)|(?:chulo|trenzas) remera|flequillo poncho/; // dos guiños juntos parecían un disfraz
export const GORRO = /gorra|sombrero|boina|chulo|lana|auri|reves/; // el pelo que asoma va siempre en medio

/**
 * Cómo lee la sala cada pelo, una letra por cada uno y en su orden: m de varón, f de mujer, t las trenzas (solo con un nombre de
 * la lista), v la vincha, b el flequillo, c los rulos, g la gorra y el sombrero, y s los otros gorros, que le quedan a cualquiera
 * con el largo de pelo que corresponda.
 */
export const SE_LEE = "mmmmffbcfmmggsmsvsts";

/** El pelo que cae debajo de un gorro, de la vincha o del flequillo. */
type Suelto = "nada" | "suelto" | "largo";

/** Las piezas que le tocaron a alguien. */
export interface Eleccion {
  readonly cabeza: string;
  readonly pelo: string;
  readonly tonoPelo: Tono;
  /** Hasta la mandíbula si el nombre no dice nada seguro, y hasta el hombro si se lee de mujer. */
  readonly suelto: Suelto;
  readonly cara: string;
  readonly cuerpo: string;
  readonly tonoCuerpo: Tono;
  readonly detalle: string;
  readonly pose: (typeof PIEZAS.poses)[number];
  readonly lado: (typeof PIEZAS.lados)[number];
}

/** Las letras de `SE_LEE` que le pueden tocar a cada nombre. */
const LETRAS: Readonly<Record<LecturaConFuente, string>> = { "": "g", m: "gsbvmc", M: "gsbvmc", f: "gsbvf", F: "gsbvft" };

/** Qué piezas le tocan a una clave. Cada grupo se elige aparte, para que dos nombres parecidos no compartan media figura. */
export function elegir(clave: Clave): Eleccion {
  // Lo que suma una lista (ver `lista.ts`): qué vuelta le tocó y cómo está escrita.
  const [nombre = "", de, formato] = clave.split(SEPARADOR), vuelta = +(de ?? 0);
  const lectura = leerNombre(nombre, de && (formato ?? NOMBRE_PRIMERO));
  // La vuelta cambia primero el pelo, y más lejos la ropa y la cara.
  const toca = <T>(que: string, lista: readonly T[], v = 0): T => lista[semilla(que + (v ? `${v}.` : "") + nombre) % lista.length] as T;
  const pueden = LETRAS[lectura], pelo = toca("pelo ", PIEZAS.pelos.filter((_, i) => pueden.includes(SE_LEE[i] as string)), vuelta);
  let cara = toca("cara ", PIEZAS.caras, vuelta >> 3);
  const cuerpo = toca("cuerpo ", PIEZAS.cuerpos.filter((c) => !NO_VAN.test(`${pelo} ${c}`)), vuelta >> 2);
  let tonoPelo = toca("tono pelo ", PIEZAS.tonos, vuelta);
  if (cara === "sol" && /lana|chulo|alto/.test(pelo)) cara = "carcajada"; // parecía encapuchado, y con el corte alto, un guardia
  if ((CARAS[cara]?.split(" ")[2] || cuerpo === "tejido" || pelo === "trenzas") && !GORRO.test(pelo)) tonoPelo = "oscuro"; // pelo claro con lentes parecía canoso
  return {
    cabeza: toca("cabeza ", PIEZAS.cabezas), pelo, tonoPelo, cara,
    cuerpo, tonoCuerpo: toca("tono cuerpo ", PIEZAS.tonos, vuelta >> 2), detalle: toca("detalle ", LLEVA[cuerpo] ?? ["nada"], vuelta >> 2),
    pose: toca("pose ", PIEZAS.poses), lado: toca("lado ", PIEZAS.lados),
    suelto: lectura === "" ? "suelto" : lectura.toLowerCase() === "f" && pelo !== "trenzas" ? "largo" : "nada",
  };
}

/**
 * Las celdas de una pieza, con su tono y de qué parte son. La pieza va por su nombre o por su lugar en `NOMBRES`, y la que no existe no
 * dibuja nada: así se lee no llevar nada encima. Cuatro columnas desde `costado` van en sombra, y más afuera vuelve la luz.
 */
export function celdas(W: number, grupo: string, cual: string | number, tono: Tono = "claro", costado = Infinity): Celdas {
  const M = new Map<number, number>(), pieza = nombres(grupo)[+cual] ?? `${cual}`, parte = parteDe(GORRO.test(pieza) ? "gorros" : grupo, pieza, W);
  dibujoDe(grupo, pieza, W).forEach((que, p) => {
    if (!que) return;
    const alCostado = p % W >= costado && p % W < costado + 4, v = conTinta(alCostado && que < 2 ? 3 : +(TONOS[tono][que] as string), parte(que, p));
    M.set(p, alCostado ? enSombra(v) : v);
  });
  return M;
}

/** El tono que se ve: la piel se pinta como el principal, y la piel en sombra tiene el suyo. */
export const color = (v = 0): number => +("012314"[tonoDe(v)] as string);
/** Lo mismo, sin perder de qué parte es la celda. */
const conSuParte = (v: number): number => conTono(v, color(v));

/** Pega unas celdas sobre la figura, con su línea alrededor y con tantas filas de sombra abajo. */
// linea: 1 separa todo lo que toca, 2 solo donde los tonos se confunden, 3 igual pero en medio
function pegar(g: number[], W: number, M: Celdas, linea = 0, sombra = 0): void {
  const borde: number[] = [];
  if (linea) for (const [p, v] of M) for (const d of [1, -1, W, -W]) {
    const q = p + d;
    if (g[q] && !M.has(q) && (linea < 2 || (color(g[q]) === color(v) && tonoDe(v) !== 4))) borde.push(q);
  }
  for (const q of borde) g[q] = linea > 2 ? enSombra(conTono(g[q] as number, 0) || 8) + 3 : 2;
  if (sombra) for (const p of M.keys()) for (let q = p + W, n = sombra; n-- && g[q] && !M.has(q); q += W) {
    const abajo = enSombra(g[q] as number);
    g[q] = color(abajo) === 1 ? conTono(abajo, tonoDe(abajo) === 4 && W > 16 ? 5 : 3) : abajo;
  }
  for (const [p, v] of M) if (p < g.length) g[p] = v;
}

/** Lo que hace la cara. Saludar levanta además una mano. */
export type Expresion = Exclude<Gesto, "gana"> | "rie" | "sorpresa" | "contenta";

/** Los ojos, la boca y los lentes de una cara, según lo que hace. Los lentes no se le sacan a nadie. */
function rasgos(cara: string, expresion?: Expresion): (string | undefined)[] {
  const [ojos, boca, lentes, amplia, festeja, abre] = (CARAS[cara] as string).split(" ");
  if (expresion === "saluda") return [ojos, amplia, lentes];
  // En los ojos, el 2 son los felices, el 3 los serenos y el 6 los grandes. En la boca, el 2 es la chica.
  if (expresion === "parpadea") return [ojos && "3", boca, lentes];
  if (expresion === "rie") return [abre || ojos, festeja, lentes];
  if (expresion === "sorpresa") return [lentes ? ojos : "6", "2", lentes];
  if (expresion === "contenta") return [lentes ? ojos : "2", amplia, lentes];
  return [ojos, boca, lentes];
}

/** Las celdas de una figura sin de qué parte son: solo su tono. */
export const soloTonos = (g: readonly (readonly number[])[]): number[][] => g.map((fila) => fila.map(tonoDe));

/** La figura con sus cuatro tonos. */
export const armar = (p: Eleccion, nivel: Nivel, expresion?: Expresion): number[][] => soloTonos(armarConPartes(p, nivel, expresion));

/** Arma la figura con unas piezas, de atrás para adelante: el cuello, la ropa, la cabeza y, encima de todo, la mano que saluda. */
export function armarConPartes(p: Eleccion, nivel: Nivel, expresion?: Expresion): number[][] {
  const grande = nivel === "grande", W = grande ? 48 : 16;
  const vacia = (): number[] => Array<number>(W * W * 1.125).fill(0);
  const g = vacia(), k = vacia();
  const pon = (en: number[], grupo: string, cual: string, tono?: Tono, costado?: number, linea?: number, sombra?: number): void => pegar(en, W, celdas(W, grupo, cual, tono, costado), linea, sombra);
  const [ojos, boca, lentes] = rasgos(p.cara, expresion);
  pon(g, "base", "cuello");
  pon(g, "cuerpos", p.cuerpo, p.tonoCuerpo, grande ? 41 : 13, grande ? 2 : 0);
  pon(g, "detalles", p.detalle, p.cuerpo === "buzo" ? "oscuro" : p.tonoCuerpo);
  const giro = grande ? PIEZAS.poses.indexOf(p.pose) : 0, conGorro = GORRO.test(p.pelo), recto = conGorro || p.pelo === "vincha";
  // los hombros acompañan: sube el del lado al que se inclina la cabeza
  if (giro > 0 && p.cuerpo !== "poncho") {
    const h = g.slice();
    h.forEach((_, i) => {
      const X = i % W, d = ((expresion === "saluda" || expresion === "parpadea" ? 0 : +(X > 30) + +(X > 35) + +(X > 40)) - +(X < 7) - +(X < 12) - +(X < 17)) * (3 - 2 * giro), q = i + d * W;
      g[i] = h[q < h.length ? q : h.length - W + X] || 0;
    });
  }
  // la cabeza va aparte, para poder inclinarla. En grande la cara mira dos celdas hacia la luz, salvo ladeada, y el costado de la oreja va en sombra
  const mira = grande && giro !== 1 ? 2 : 0, cara = grande ? vacia() : k;
  const anteojos = (): void => { if (lentes) pon(cara, "lentes", lentes); };
  pon(k, "cabezas", p.cabeza);
  pon(cara, "base", "nariz");
  pon(cara, "ojos", ojos || "nada");
  if (grande) {
    anteojos();
    cara.forEach((v, i) => { if (v && k[i - mira]) k[i - mira] = v; });
    k.forEach((v, i) => { if (tonoDe(v) === 4 && i % W > 29 - mira) k[i] = enSombra(v + 1); });
  }
  if (p.suelto !== "nada") pon(k, "base", p.suelto, conGorro ? "oscuro" : p.tonoPelo, grande ? 32 : 10, grande ? 1 : 3, grande ? 2 : 0);
  pon(k, "pelos", p.pelo, p.tonoPelo, grande ? 32 : 10, grande ? 1 : 3, grande ? 2 : 0);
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
  pon(B, "bocas", boca as string);
  B.forEach((v, i) => { if (v) g[i + +(giro > 0) * W - mira] = v; });
  if (expresion === "saluda") pon(g, "gestos", expresion, p.cuerpo === "remera" ? "claro" : p.tonoCuerpo, W, 1);
  if (grande) taparHuecos(g, W);
  return enFilas(g.map(conSuParte), W, p.lado);
}

/** Lo que estaba de corrido, fila por fila y mirando hacia ese lado. */
export const enFilas = (g: readonly number[], W: number, lado?: string): number[][] => Array.from({ length: g.length / W }, (_, y) => {
  const fila = g.slice(y * W, y * W + W);
  return lado === "derecha" ? fila.reverse() : fila;
});

/**
 * Lo que queda encerrado se pinta como el borde: en el tema claro se veía el fondo adentro de la figura. Con los brazos arriba el
 * fondo se ve de verdad al lado de la cara, así que ahí se tapan solo los huecos de hasta tantas celdas.
 */
export function taparHuecos(g: number[], W: number, hasta = Infinity): void {
  // El contorno tapa una celda alrededor de todo: el fondo se ve donde no hay nada pintado al lado.
  const seVe = g.map((_, i) => ![-1, 0, 1].some((a) => (i % W) + a >= 0 && (i % W) + a < W && (g[i + a - W] || g[i + a] || g[i + a + W])));
  let tapo = false;
  seVe.forEach((_, desde) => {
    if (!seVe[desde]) return;
    const hueco = [desde];
    seVe[desde] = false;
    for (const i of hueco) for (const j of [i + 1, i - 1, i + W, i - W]) if (seVe[j]) {
      seVe[j] = false;
      hueco.push(j);
    }
    const daAfuera = hueco.some((i) => i < W || (i + 1) % W < 2 || i >= g.length - W);
    if (daAfuera || hueco.length > hasta) return;
    tapo = true;
    for (const i of hueco) for (const a of [-1, 0, 1]) for (const b of [-W, 0, W]) g[i + a + b] ||= 2;
  });
  if (tapo) taparHuecos(g, W, hasta); // tapar uno le puede comer el borde al de al lado y dejarlo chico
  g.forEach((v, i) => { if (!v && g[i - 1] && g[i + 1] && g[i - W] && g[i + W]) g[i] = 2; }); // y las celdas sueltas entre el brazo y la cabeza
}
