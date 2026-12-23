import type { Datos } from "./bolillas-plan";

/**
 * La grilla de Bolillas con más de doce personas: qué nombres se ven, cuándo y en qué casilla. Puro, sin PixiJS.
 *
 * La letra manda. Si todos los nombres entran a la letra que se lee desde el fondo de la sala, es una sola hoja con toda la
 * lista. Si no entran, la grilla pasa hojas: en cada una van los de la oleada del momento y algunos de los que juegan en el
 * círculo, y nadie falta ni se repite. Hasta el 21 de diciembre de 2026 se achicaba todo para que entrara, y con doscientas
 * personas en 1280 x 720 cada nombre medía unos 9 px.
 */

/** Una hoja de la grilla: a quiénes muestra (en el orden de la lista) y desde y hasta cuándo. */
export interface Hoja {
  gente: number[];
  desde: number;
  hasta: number;
  /** El segundo en que suman su color los de esta hoja que salen: el de su oleada, o antes si la oleada pasa varias hojas. */
  tacha: number;
}

/** Lo que se queda cada oleada, ya con su color, antes de pasar a la hoja siguiente. */
const RESPIRO = 1.1;
/** En qué parte de su rato suma el color una hoja, cuando una oleada no entra en una sola. */
const TACHA_EN = 0.55;

/** Las hojas de la grilla, con lugar para `caben` nombres en cada una. Sin oleadas (doce personas o menos), ninguna. */
export function hojasDe(d: Pick<Datos, "n" | "canicas" | "oleadas" | "tGrilla">, caben: number): Hoja[] {
  if (!d.oleadas.length) return [];
  const orden = (gente: readonly number[]): number[] => [...gente].sort((a, b) => a - b);
  const primera = d.oleadas[0] as (typeof d.oleadas)[number];
  if (d.n <= caben) return [{ gente: orden(Array.from({ length: d.n }, (_, i) => i)), desde: 0, hasta: d.tGrilla, tacha: primera.t }];
  const lugar = Math.max(1, Math.floor(caben));
  const hojas: Hoja[] = [];
  let desde = 0;
  d.oleadas.forEach((o, w) => {
    const hasta = w === d.oleadas.length - 1 ? d.tGrilla : o.t + RESPIRO;
    // Los del círculo, repartidos entre las oleadas por su asiento (que ya viene mezclado): no dicen nada de quién gana.
    const siguen = d.canicas.filter((_, s) => s % d.oleadas.length === w);
    const cuantas = Math.ceil((o.gente.length + siguen.length) / lugar);
    const dura = (hasta - desde) / cuantas;
    for (let h = 0; h < cuantas; h++) {
      const deEsta = (xs: readonly number[]): number[] => xs.filter((_, i) => i % cuantas === h);
      const a = desde + h * dura;
      // Los de la oleada y los del círculo se reparten por separado, y el segundo reparto arranca de la última hoja: así
      // ninguna queda con un nombre más de los que entran.
      const extra = siguen.filter((_, i) => cuantas - 1 - (i % cuantas) === h);
      hojas.push({ gente: orden([...deEsta(o.gente), ...extra]), desde: a, hasta: a + dura, tacha: cuantas === 1 ? o.t : a + dura * TACHA_EN });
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
