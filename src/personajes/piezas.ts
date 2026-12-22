/** De los dibujos comprimidos a las piezas con las que se arma una figura. */

import { CELDAS, NOMBRES } from "./dibujos";

/** Hay dos tamaños, y el grande no es el chico ampliado: son dos dibujos con las mismas piezas. */
export type Nivel = "chico" | "grande";
/** El gesto es de un momento y lo pide quien dibuja. Sin gesto, la figura está quieta. */
export type Gesto = "saluda" | "gana" | "parpadea";
/** Un cuadro con los brazos en movimiento. Ganar es la pose de los brazos arriba, riéndose y con el resplandor. */
export interface Pose {
  /**
   * De 0, con los brazos abajo, a 1, con las manos arriba. La chica tiene tres alturas y toma la más cercana. En la grande lo del
   * medio es solo de paso: alguien quieto ahí parece que se rinde.
   */
  readonly sube: number;
  /** Sin decirlo, se ríe. */
  readonly cara?: "rie" | "sorpresa" | "contenta";
  /** El resplandor es solo de quien ganó. */
  readonly brillo?: boolean;
}

/**
 * Las celdas de una pieza, de corrido y fila por fila. El 0 está vacío, el 1 y el 2 son los dos tonos de la pieza, el 3 es la piel,
 * el 4 el tono del medio y el 5 una línea.
 */
export type Dibujo = Uint8Array;

/** Las piezas de un grupo, en su orden. */
export const nombres = (grupo: string): readonly string[] => (NOMBRES[grupo] as string).split(" ");

const LEIDOS: Record<string, Dibujo> = {};

/**
 * Lee las piezas, una detrás de la otra y solo hasta la que hace falta. Cada celda casi siempre es igual a la de su izquierda o a la de
 * arriba, así que se guardan preguntas de sí o no, y la respuesta que se esperaba casi no ocupa lugar: es una codificación aritmética.
 * Qué se espera sale de contar lo que pasó antes con las mismas vecinas. Usa solo cuentas que dan lo mismo en cualquier aparato (suma,
 * producto, división y raíz cuadrada). `scripts/lib/dibujos-personajes.mjs` hace el camino de vuelta, con estas mismas preguntas.
 */
function* leer(): Generator<undefined> {
  const cuentas: [no: number, si: number][] = [];
  let rango = 1, valor = 0, leido = 0, igual = true;
  /** Contesta con lo que más veces pasó antes: la pregunta `j`, con cada una de las cuatro maneras de mirar lo que hay alrededor. */
  const pregunta = (j: number, ...ven: readonly number[]): boolean => {
    for (; rango < 2 ** 32; rango *= 95) valor = valor * 95 + (CELDAS.charCodeAt(leido++) - 32 || 0);
    const suyas = ven.map((v, i) => (cuentas[4 * (8 * v + j) + i] ??= [0.0269, 0.0269]));
    let aFavor = 1;
    for (const [no, si] of suyas) aFavor = (aFavor * si) / no;
    aFavor = Math.sqrt(Math.sqrt(aFavor));
    const corte = Math.floor((rango * aFavor) / (1 + aFavor)), es = valor < corte;
    rango = es ? corte : rango - corte;
    if (!es) valor -= corte;
    for (const c of suyas) c[+es]!++;
    return es;
  };
  for (const W of [16, 48]) for (const [n, grupo] of Object.keys(NOMBRES).entries()) {
    // Dos filas vacías arriba y una abajo, para que toda celda tenga vecinas.
    const hasta = W * W * 1.125 + 2 * W, vacia = (): Uint8Array => new Uint8Array(hasta + W);
    let antes = vacia();
    for (const pieza of nombres(grupo)) {
      const g = vacia();
      for (let i = 2 * W; i < hasta; i++) {
        const x = i % W, a = g[i - 1]!, b = g[i - W]!, cerca = a + 6 * b, lados = cerca + 36 * g[i - W - 1]! + 216 * g[i - W + 1]!, dos = g[i - 2]!, abajo = antes[i + W]!, espejo = i + W - 2 * x;
        if (!x) {
          const fila = +g.subarray(i - W, i).some(Boolean) + 2 * +antes.subarray(i, i + W).every((v, k) => v === antes[i - W + k]);
          igual = pregunta(7, fila, fila, fila, fila);
        }
        g[i] = igual ? b : [...new Set([a, b, 0, 1, 2, 3, 4])].find((_, j) => pregunta(j, lados + 1296 * dos, cerca + 36 * g[espejo - 1]! + 216 * g[espejo]! + 1296 * g[espejo - 2]! + 7776 * n, lados + 1296 * abajo + 7776 * n, cerca + 36 * g[i - 2 * W]! + 216 * dos + 1296 * abajo + 7776 * (i - x))) ?? 5;
      }
      LEIDOS[W + grupo + pieza] = g.slice(2 * W, hasta);
      antes = g;
      yield;
    }
  }
}
const lector = /* @__PURE__ */ leer();

/** El dibujo de una pieza en la grilla de ese ancho, o nada si no existe. */
export function dibujoDe(grupo: string, pieza: string, W: number): Dibujo {
  while (!LEIDOS[W + grupo + pieza] && nombres(grupo).includes(pieza)) lector.next();
  return LEIDOS[W + grupo + pieza] ?? new Uint8Array();
}
