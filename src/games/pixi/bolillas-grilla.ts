import { CANICAS_MAX, type Datos } from "./bolillas-plan";

/**
 * Los nombres que van en el cielo en Bolillas: con más de doce, los del grupo que tira, y en una pantalla parada, los doce al empezar, que
 * en el banco no entran. Qué nombres se ven, cuándo y en qué casilla. Puro, sin PixiJS.
 *
 * La letra manda: nunca baja de la que se lee desde el fondo. Si los de un grupo no entran, pasan de a hojas, y nadie falta ni se repite.
 */

/** Una hoja: a quiénes muestra (en el orden de la lista) y desde y hasta cuándo. */
export interface Hoja {
  gente: number[];
  desde: number;
  hasta: number;
  /** Desde qué segundo se sabe quiénes de la hoja siguen: ahí llevan su color, y los demás se apagan. Nunca en la del principio. */
  sabe: number;
}

/** Cuánto quedan los nombres de un grupo después de saberse quiénes siguen, en segundos de verdad. */
const QUEDAN = 1.1;

/** Las hojas, con lugar para `caben` nombres en cada una. `parada`, si la pantalla es más alta que ancha. */
export function hojasDe(d: Pick<Datos, "n" | "tandas" | "tiros" | "tAchica" | "E">, caben: number, parada: boolean): Hoja[] {
  const orden = (gente: readonly number[]): number[] => [...gente].sort((a, b) => a - b), lugar = Math.max(1, Math.floor(caben));
  if (d.n <= CANICAS_MAX) {
    const primero = d.tiros[0]?.tTira ?? 3 * d.E;
    return parada && d.n > 3 ? [{ gente: orden(Array.from({ length: d.n }, (_, i) => i)), desde: 0, hasta: Math.max(2.6 * d.E, Math.min(3.4 * d.E, Number.isFinite(primero) ? primero : Infinity)), sabe: Infinity }] : [];
  }
  const hojas: Hoja[] = [];
  let desde = 0;
  d.tandas.forEach((y, k) => {
    const sigue = d.tandas[k + 1]?.baja ?? d.tAchica, hasta = Math.max(y.t + 0.3 * d.E, Math.min(sigue + 0.1 * d.E, y.t + QUEDAN * d.E)), gente = orden(y.gente), cuantas = Math.ceil(gente.length / lugar);
    if (cuantas === 1) hojas.push({ gente, desde, hasta, sabe: y.t });
    else {
      // No entran en una: pasan todos antes de saberse, y después queda una hoja solo con quienes siguen.
      const dura = (y.t - desde) / cuantas;
      for (let h = 0; h < cuantas; h++) hojas.push({ gente: gente.filter((_, i) => i % cuantas === h), desde: desde + h * dura, hasta: desde + (h + 1) * dura, sabe: Infinity });
      hojas.push({ gente: orden(y.siguen).slice(0, lugar), desde: y.t, hasta, sabe: y.t });
    }
    desde = hasta;
  });
  return hojas;
}

/** Cuántas casillas de `cw` por `ch` entran en el área, a escala `s`. */
export const cuantasEntran = (w: number, h: number, cw: number, ch: number, s: number): number =>
  Math.floor(w / (cw * s) + 1e-6) * Math.floor(h / (ch * s) + 1e-6);

export interface Reparto {
  cols: number;
  filas: number;
  /** La escala de los nombres: la más grande con que entran, hasta `tope`. */
  s: number;
}

/**
 * El reparto de `m` casillas en el área. Entre los que dejan los nombres del mismo tamaño, el más ancho, que sigue la forma de
 * la pantalla: en un proyector, pocas filas largas, y en un celular parado, dos o tres columnas.
 */
export function repartoDe(m: number, w: number, h: number, cw: number, ch: number, tope: number): Reparto {
  let mejor = { cols: 1, s: 0 };
  for (let cols = m; cols >= 1; cols--) {
    const s = Math.min(tope, w / (cols * cw), h / (Math.ceil(m / cols) * ch));
    if (s > mejor.s + 1e-9) mejor = { cols, s };
  }
  const filas = Math.ceil(m / mejor.cols);
  return { cols: Math.ceil(m / filas), filas, s: mejor.s };
}

/**
 * El ancho de la casilla para esos nombres: el que deja entrar a nueve de cada diez, nunca el del más largo. Un solo nombre
 * larguísimo no achica a todos: a ese se le achica la letra a él.
 */
export function anchoDeCasilla(anchos: readonly number[]): number {
  if (!anchos.length) return 1;
  const xs = [...anchos].sort((a, b) => a - b);
  return xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.9))] as number;
}
