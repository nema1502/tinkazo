/**
 * Lo que comparten las escenas del viaje (#626): cómo se describe una escena y cómo se ubica una pieza.
 *
 * El protagonista vive en una caja de 30 filas de ancho y 20 de alto, con la base en la fila 21 de la franja, anclada en
 * un porcentaje del ancho. Cada pieza se escribe en las coordenadas de esa caja (de 0 a 30 y de 0 a 20, con el suelo en
 * y = 20), y su SVG usa esas mismas coordenadas en su `viewBox`: así todas encajan sin cuentas.
 */

import { MARGEN, caja, figura, svg, type Capa, type ComoVa } from "../dibujo";

export interface Escena {
  /** Dónde va el protagonista, en porcentaje del ancho de la franja. */
  ancla: number;
  /** Lo que se suma al cielo: curucusís, el medio sol, estrellas. Va quieto. */
  cielo?: () => string;
  /** El fondo, una capa que corre (baldosa de 48 filas). */
  fondo: () => string;
  /** El medio, una capa que corre (baldosa de 24 filas). */
  medio: () => string;
  /** El protagonista, en sus coordenadas. */
  prota: () => string;
  /** Lo que solo aparece en la llegada, en las coordenadas del protagonista. */
  llegada?: () => string;
  /** Lo de la llegada que va a lo ancho de la franja (el aguayo de la carrera, la ráfaga), entre el piso y la viajera. */
  ancho?: () => string;
  /** El piso, una capa que corre (baldosa de 12 filas). */
  piso: () => string;
  /** El ícono del botón: solo tinta y magenta, sin rótulo, parabas ni brillo. */
  icono?: () => string;
}

/** Una pieza quieta por dentro: una caja en (x, y) de w por h filas con su figura. `giro` es su punto de giro. */
export function pieza(clase: string, x: number, y: number, w: number, h: number, capas: readonly Capa[], como: ComoVa = { frente: true }, giro?: readonly [number, number]): string {
  return caja(clase, x, y, w, h, svg(x, y, w, h, figura(capas, como)), giro ? [giro[0] - x, giro[1] - y] : undefined);
}

/** Una pieza de varios cuadros que se turnan con `steps()`: la tira lleva los cuadros lado a lado. */
export function piezaEnCuadros(clase: string, x: number, y: number, w: number, h: number, cuadros: readonly (readonly Capa[])[], como: ComoVa = { frente: true }, giro?: readonly [number, number]): string {
  // La ventana recorta: cada cuadro lleva un margen alrededor para su borde, su halo y su sombra.
  const m = MARGEN;
  const [bx, by, bw, bh] = [x - m, y - m, w + 2 * m, h + 2 * m];
  let cuerpo = "";
  cuadros.forEach((c, i) => {
    cuerpo += i ? `<g transform="translate(${i * bw} 0)">${figura(c, como)}</g>` : figura(c, como);
  });
  const tira = svg(bx, by, bw * cuadros.length, bh, cuerpo);
  return caja(`v-tira ${clase}`, bx, by, bw, bh, `<span class="v-cuadros" style="--n:${cuadros.length}">${tira}</span>`, giro ? [giro[0] - bx, giro[1] - by] : undefined);
}

/** Un ícono del botón: un SVG suelto con su `viewBox`. */
export const icono = (clase: string, vb: readonly [number, number, number, number], cuerpo: string): string =>
  `<span class="v-ico ${clase}">${svg(vb[0], vb[1], vb[2], vb[3], cuerpo)}</span>`;
