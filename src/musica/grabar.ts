import type { AcordeId } from "../sonidos/carrera";
import { ACORDES } from "../sonidos/carrera";
import { FRECUENCIA, MUESTRAS_POR_PULSO, PASOS_POR_COMPAS, PULSOS_POR_COMPAS, vocesUsadas, type Nota, type Parte, type Voz } from "./pieza";

/**
 * Graba en la memoria los instrumentos de la casa y arma con ellos las partes de la pieza (#852).
 *
 * El bombo, el charango, la zampoña, las palmas y el platillo son los mismos de la música de los juegos (`music.ts`): se tocan una
 * sola vez en un contexto sin parlante. El bajo, la cuerda punteada y las chajchas (el sonajero de pezuñas) se calculan acá. Con las
 * voces grabadas, cada parte es sumar muestras: menos de una décima de segundo, y tocarla después es un solo nodo de audio.
 */

/** Una voz grabada, en estéreo. */
export type Muestra = readonly [Float32Array, Float32Array];
export type Paleta = ReadonlyMap<Voz, Muestra>;

/** Cuánto se guarda de cada instrumento, con su cola, en segundos. */
function largoDe(voz: Voz): number {
  if (voz === "platillo") return 1.7;
  if (voz === "bombo") return 0.75;
  if (voz === "kick" || voz === "palmas") return 0.45;
  if (voz.startsWith("charango")) return 0.75;
  return voz.endsWith("larga") ? 1.35 : 0.75;
}

const DE_LA_BANDA = /^(?:bombo|kick|palmas|platillo|charango-|cana-)/;

/** El ruido y las cuerdas salen de un generador con semilla: suenan igual siempre. */
function azar(semilla: number): () => number {
  let s = semilla | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

const PENTA = [0, 3, 5, 7, 10] as const;
export const semitonosDe = (grado: number): number => (PENTA[((grado % 5) + 5) % 5] as number) + 12 * Math.floor(grado / 5);
const hercios = (semitonos: number): number => 440 * 2 ** (semitonos / 12);

/** Una cuerda punteada: un soplo de ruido que da vueltas en un largo justo y se apaga, como una cuerda de verdad. */
export function cuerda(grado: number, fs = FRECUENCIA): Float32Array {
  const f = hercios(semitonosDe(grado) - 12), largo = Math.round(fs * 1.1), y = new Float32Array(largo), al = azar(7 + grado);
  // La vuelta casi nunca es un número entero de muestras: lo que falta se interpola, o la cuerda queda desafinada.
  const vuelta = fs / f - 0.5, n = Math.floor(vuelta), r = vuelta - n, anillo = new Float32Array(n + 2);
  let antes = 0;
  for (let i = 0; i < anillo.length; i++) antes = anillo[i] = 0.55 * antes + 0.45 * (al() * 2 - 1);
  for (let i = 0; i < largo; i++) {
    const a = i >= n ? (y[i - n] as number) : 0, b = i >= n + 1 ? (y[i - n - 1] as number) : 0, c = i >= n + 2 ? (y[i - n - 2] as number) : 0;
    const vuelve = i < n + 2 ? (anillo[i] as number) : 0.9965 * 0.5 * ((1 - r) * a + r * b + ((1 - r) * b + r * c));
    y[i] = vuelve;
  }
  return envolver(y, fs, 0.002, 0.25);
}

/** El bajo: la nota y tres armónicos que se van apagando, para que también se oiga en un parlante chico. */
export function bajo(acorde: AcordeId, fs = FRECUENCIA): Float32Array {
  const f = hercios(ACORDES[acorde].raiz), y = new Float32Array(Math.round(fs * 0.5));
  for (let i = 0; i < y.length; i++) {
    const t = i / fs;
    for (const [k, v, cae] of [[1, 0.6, 5], [2, 0.5, 7], [3, 0.26, 9], [4, 0.14, 12]] as const) y[i] = (y[i] as number) + v * Math.exp(-cae * t) * Math.sin(2 * Math.PI * f * k * t);
  }
  return envolver(y, fs, 0.006, 0.06);
}

/** Las chajchas: muchas pezuñas que chocan casi juntas. `granos` y `cola` las hacen largas o un golpecito. */
export function chajchas(granos: number, cola: number, fs = FRECUENCIA): Float32Array {
  const y = new Float32Array(Math.round(fs * (cola + 0.05))), al = azar(41 + granos);
  for (let g = 0; g < granos; g++) {
    const desde = Math.floor(al() ** 1.6 * cola * fs), v = 0.35 + 0.65 * al(), n = Math.round(fs * 0.018);
    let antes = 0;
    for (let i = 0; i < n && desde + i < y.length; i++) {
      const x = al() * 2 - 1;
      y[desde + i] = (y[desde + i] as number) + v * (x - antes) * 0.5 * Math.exp((-5 * i) / n);
      antes = x;
    }
  }
  return envolver(y, fs, 0.001, 0.03);
}

function envolver(y: Float32Array, fs: number, entra: number, sale: number): Float32Array {
  const a = Math.max(1, Math.round(entra * fs)), z = Math.max(1, Math.round(sale * fs));
  for (let i = 0; i < a && i < y.length; i++) y[i] = (y[i] as number) * (i / a);
  for (let i = 0; i < z && i < y.length; i++) y[y.length - 1 - i] = (y[y.length - 1 - i] as number) * (i / z);
  return y;
}

/** Lo calculado queda con el mismo pico que lo grabado de la banda: después manda la partitura. */
function alPico(y: Float32Array, pico: number): Float32Array {
  let m = 0;
  for (const x of y) m = Math.max(m, Math.abs(x));
  if (m > 0) for (let i = 0; i < y.length; i++) y[i] = ((y[i] as number) * pico) / m;
  return y;
}

/** La voz que se calcula acá, sin la banda. */
export function calculada(voz: Voz, fs = FRECUENCIA): Muestra | null {
  if (DE_LA_BANDA.test(voz)) return null;
  const y = voz.startsWith("cuerda-") ? alPico(cuerda(Number(voz.slice(7)), fs), 0.2)
    : voz.startsWith("bajo-") ? alPico(bajo(voz.slice(5) as AcordeId, fs), 0.16)
      : alPico(voz === "chaj" ? chajchas(3, 0.03, fs) : chajchas(9, 0.09, fs), 0.07);
  return [y, y];
}

/**
 * Graba la paleta. La banda se toca de corrido en un contexto sin parlante, cada voz en su lugar, y después se corta. Devuelve
 * `null` si el navegador no puede: entonces los juegos suenan como siempre y lo demás queda callado.
 */
export async function grabarPaleta(musica: Pick<typeof import("../music"), "armarBanda" | "tocarEnBanda">): Promise<Paleta | null> {
  const Ctor = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Ctor) return null;
  const todas = vocesUsadas(), banda = todas.filter((v) => DE_LA_BANDA.test(v)), aire = 0.05;
  const largo = banda.reduce((s, v) => s + largoDe(v) + aire, 0.1);
  const ctx = new Ctor(2, Math.ceil(largo * FRECUENCIA), FRECUENCIA), b = musica.armarBanda(ctx, ctx.destination, 0x852, 1, true);
  const donde = new Map<Voz, number>();
  let t = 0.05;
  for (const voz of banda) {
    donde.set(voz, t);
    const [que, uno, dos] = voz.split("-");
    if (que === "bombo" || que === "kick" || que === "palmas") musica.tocarEnBanda(b, que === "kick" ? { k: que, t } : { k: que, t, v: 1 }, t);
    else if (que === "platillo") musica.tocarEnBanda(b, { k: "crash", t, v: 1 }, t);
    else if (que === "charango") musica.tocarEnBanda(b, { k: que, t, acorde: uno as AcordeId, abajo: dos === "baja", v: 1 }, t);
    else musica.tocarEnBanda(b, { k: "zampona", t, grado: Number(uno), dur: dos ? 0.8 : 0.27, pan: 0, v: 1 }, t);
    t += largoDe(voz) + aire;
  }
  const todo = await ctx.startRendering(), paleta = new Map<Voz, Muestra>();
  for (const voz of todas) {
    const suya = calculada(voz);
    if (suya) paleta.set(voz, suya);
    else {
      const d = Math.round((donde.get(voz) ?? 0) * FRECUENCIA), n = Math.round(largoDe(voz) * FRECUENCIA);
      paleta.set(voz, [0, 1].map((c) => envolver(todo.getChannelData(c).slice(d, d + n), FRECUENCIA, 0.0005, 0.06)) as unknown as Muestra);
    }
  }
  return paleta;
}

export interface Tocada {
  readonly izquierda: Float32Array;
  readonly derecha: Float32Array;
}

const vacia = (largo: number): Tocada => ({ izquierda: new Float32Array(largo), derecha: new Float32Array(largo) });

/** Suma las notas en su lugar. Con `daVuelta`, la cola de las últimas sigue al principio: el bucle no se corta en la unión. */
export function sumar(notas: readonly Nota[], paleta: Paleta, en: Tocada, daVuelta: boolean): Tocada {
  const { izquierda, derecha } = en, largo = izquierda.length, porPaso = (MUESTRAS_POR_PULSO * PULSOS_POR_COMPAS) / PASOS_POR_COMPAS;
  for (const n of notas) {
    const m = paleta.get(n.voz);
    if (!m) continue;
    const a = ((n.pan ?? 0) + 1) * (Math.PI / 4), vi = n.v * Math.SQRT2 * Math.cos(a), vd = n.v * Math.SQRT2 * Math.sin(a), [mi, md] = m;
    for (let i = 0, j = n.paso * porPaso; i < mi.length; i++, j++) {
      if (j >= largo) {
        if (!daVuelta) break;
        j -= largo;
      }
      izquierda[j] = (izquierda[j] as number) + vi * (mi[i] as number);
      derecha[j] = (derecha[j] as number) + vd * (md[i] as number);
    }
  }
  return en;
}

/** El techo de los picos: hasta acá pasa igual, y de ahí para arriba se dobla sin llegar a 0,7. */
const TECHO = 0.45, TOPE = 0.7;
const doblar = (x: number): number => {
  const a = Math.abs(x);
  return a <= TECHO ? x : Math.sign(x) * (TECHO + (TOPE - TECHO) * Math.tanh((a - TECHO) / (TOPE - TECHO)));
};

/** Lleva lo tocado a `nivel` dB en promedio, sin picos que raspen. */
export function alNivel(t: Tocada, nivel: number): Tocada {
  let suma = 0;
  for (const c of [t.izquierda, t.derecha]) for (const x of c) suma += x * x;
  const ahora = Math.sqrt(suma / Math.max(1, t.izquierda.length * 2)), k = ahora > 0 ? 10 ** (nivel / 20) / ahora : 0;
  for (const c of [t.izquierda, t.derecha]) for (let i = 0; i < c.length; i++) c[i] = doblar((c[i] as number) * k);
  return t;
}

/** Cuántas notas se suman de una vez antes de soltar la página: en un celular justo son unos pocos milésimos. */
const DE_A = 40;

/**
 * Una parte de la pieza, entera: los bucles miden justo sus compases, y lo que suena una vez lleva su cola. De a poco, con `soltar`
 * entre un pedazo y otro, para que la página siga respondiendo.
 */
export async function armarParte(p: Parte, paleta: Paleta, bucle: boolean, soltar: () => Promise<void> = () => Promise.resolve()): Promise<Tocada> {
  const largo = p.compases * PULSOS_POR_COMPAS * MUESTRAS_POR_PULSO, t = vacia(bucle ? largo : largo + FRECUENCIA);
  for (let i = 0; i < p.notas.length; i += DE_A) {
    sumar(p.notas.slice(i, i + DE_A), paleta, t, bucle);
    await soltar();
  }
  return alNivel(t, p.nivel);
}

/** Unas pocas notas sueltas, tal como están en la partitura. */
export const armarSuelto = (notas: readonly Nota[], paleta: Paleta): Tocada => sumar(notas, paleta, vacia(Math.round(FRECUENCIA * 1.4)), false);
