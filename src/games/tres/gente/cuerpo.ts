/**
 * El cuerpo de juguete: el tronco, los brazos con sus manos, las piernas y los zapatos. Acá el cero está en el piso, entre los dos
 * pies. Es el mismo para todos: lo único que cambia de una persona a otra es la ropa (`ropa.ts`).
 */
import { HUESO, TINTA } from "./cosas";
import { alFrente, bulto, LADOS, silueta, suave, tope, torno, tramo, tubo, type Forma, type P3, type Reparto, type Silueta, type Taller } from "./malla";

export const TRONCO = silueta([[9.8, 7.9, 6.6], [12, 8.35, 6.95, 0.1], [16, 8.7, 7.2, 0.3], [20.5, 8.4, 6.9, 0.3], [24.5, 7.6, 6.1, 0.1], [27.6, 6, 4.9], [30, 3.9, 3.8]], 0.82);
/** Los pivotes de un brazo y de una pierna, del lado de +x. */
export const HOMBRO: P3 = [8.8, 25.8, 0], CODO: P3 = [8.8, 19.3, 0], MUNECA: P3 = [8.8, 13, 0], INGLE: P3 = [3.9, 12.4, 0], RODILLA: P3 = [3.9, 7.6, 0];
/** El ruedo de una pollera: su altura, su medio ancho y su medio fondo. */
export const RUEDO: P3 = [6.9, 12.7, 11.5];
/** El tronco acompaña a la cadera en la cintura. */
export const cintura = (p: P3): Reparto => [HUESO.cadera, HUESO.torso, suave(11, 17, p[1])];

/** Del hombro al codo. Arriba del hombro la tela se queda con el cuerpo: si siguiera al brazo que sube, le saldría por la espalda. */
export const delBrazo = (lado: number) => ([, y]: P3): Reparto => {
  const h = lado > 0 ? 0 : 3;
  return y > HOMBRO[1] ? [HUESO.brazo + h, HUESO.torso, suave(HOMBRO[1], 30, y)] : [HUESO.brazo + h, HUESO.codo + h, suave(21.8, 16.8, y)];
};

/**
 * Dónde se corta la tela de un brazo cuando está lejos, de 0 a 1. Van juntos en el codo y en el hombro, que es donde se dobla: con
 * cortes parejos el brazo cruza derecho del hombro a la mano, y la manga se parte al levantarlo.
 */
const MANGA = [0, 0.2, 0.41, 0.5, 0.6, 0.75, 0.87, 1], MANGA_CORTA = [0, 0.25, 0.5, 0.78, 1];
export const BRAZO = [0, 0.4, 0.66, 0.8, 1];

/** Un caño derecho y parado: anillos `[altura, radio]` de abajo a arriba, un poco más hondos que anchos. */
export const cano = (anillos: readonly (readonly [y: number, r: number])[]): Forma => torno(anillos.map(([y, r]) => [y, r, r * 1.04]));

/** Moldea algo a los dos costados, con el cero corrido hasta `x`. */
export function aLosCostados(t: Taller, x: number, hace: (lado: 1 | -1) => void): void {
  for (const l of LADOS) {
    t.cero = [x * l, 0, 0];
    hace(l);
  }
  t.cero = [0, 0, 0];
}

/** Una mano de juguete: palma, tres dedos y pulgar. Con `apunta`, el índice va estirado y los otros, cerrados. */
export function mano(t: Taller, l: 1 | -1, apunta: boolean): void {
  t.tinta = TINTA.piel;
  t.huesos = apunta ? HUESO.dedo : l > 0 ? HUESO.mano : HUESO.mano + 3;
  t.superficie(bulto([0, 10.7, 0], [1.55, 2.2, 2.2], 0.85, 0.85), 9, 5);
  if (!t.fino) return;
  const dedo = (...puntos: [number, number, number, number][]): void => t.superficie(tubo(puntos, 1, 0.22), 6, 4), palma = t.huesos;
  // Los tres dedos se cierran juntos, para agarrar.
  if (!apunta) t.huesos = l > 0 ? HUESO.dedos : HUESO.dedos + 1;
  for (const z of [1.35, 0, -1.35]) {
    if (!apunta) dedo([0, 9.9, z, 0.95], [-0.15 * l, 8.2, z * 1.12, 0.95], [-0.45 * l, 6.9, z * 1.16, 0.8]);
    else if (z > 1) dedo([0, 9.9, 1.05, 1], [0, 7.4, 1.05, 1], [0, 5.2, 1.05, 0.85]);
    else dedo([-0.2 * l, 10, z, 0.95], [-0.8 * l, 8.4, z, 1], [-1.7 * l, 9.2, z, 0.9]);
  }
  t.huesos = palma;
  dedo([-0.3 * l, 11.6, 1.4, 0.95], [-0.8 * l, 10.4, 2.9, 0.95], [-1.1 * l, 9, 3.2, 0.75]);
}

/** Los brazos, con la manga que pide la ropa. `puno` es el color del puño y `pinta` cambia cómo se pinta la manga. */
export function moldearBrazos(t: Taller, manga: "corta" | "lisa" | "inflada", puno = TINTA.ropaSombra as number, pinta?: (f: Forma) => void): void {
  aLosCostados(t, HOMBRO[0], (l) => {
    t.huesos = delBrazo(l);
    if (manga === "corta") {
      t.tinta = TINTA.piel;
      t.superficie(cano([[12.3, 0.05], [12.5, 1.7], [13.2, 2], [16, 2.2], [19.4, 2.3], [23, 2.3]]), 11, t.fino ? 6 : BRAZO);
      t.tinta = TINTA.ropa;
      t.superficie(cano([[20.8, 1.5], [20.1, 3.3], [20.6, 3.75], [23.4, 3.6], [26.2, 3.45], [28.4, 2.5], [29.3, 0.05]]), 14, t.fino ? 9 : MANGA_CORTA);
      t.tinta = TINTA.ropa2;
      t.superficie(cano([[20, 3.6], [20.2, 3.95], [21.2, 3.92], [21.4, 3.6]]), 14, 3);
    } else {
      const lisa = cano([[12.4, 0.05], [12.7, 2.2], [13.1, 2.7], [16, 2.7], [19.3, 2.8], [23, 3.15], [26.2, 3.35], [28.5, 2.45], [29.3, 0.05]]);
      const inflada: Forma = (u, v) => {
        const [x, y, z] = lisa(u, v), k = 1 + 0.27 * Math.abs(Math.sin(tope((v - 0.11) / 0.89) * Math.PI * 4)) ** 0.7 * suave(1, 0.86, v);
        return [x * k, y, z * k];
      };
      t.tinta = TINTA.ropa;
      // De lejos no hay dibujo que pintar: es la manga lisa de todos.
      if (pinta && t.fino) pinta(lisa);
      else t.superficie(manga === "lisa" ? lisa : inflada, 12, t.fino ? (manga === "lisa" ? 9 : 16) : MANGA);
      t.tinta = puno;
      if (t.nivel < 2) t.superficie(cano([[12.6, 0.8], [12.2, 2.7], [12.9, 3], [14.2, 3], [14.8, 2.2]]), t.fino ? 13 : 18, 4);
    }
    mano(t, l, false);
    if (l > 0) mano(t, l, true);
  });
}

/** Baja la punta de un zapato y le aplana la planta. */
export const horma = (f: Forma, desde: number): Forma => (u, v) => { const [x, y, z] = f(u, v); return [x, Math.max(0.6, y - 0.09 * Math.max(0, z - desde) * suave(1.5, 4, y)), z]; };
/** El zapato de todos, con su suela. De cerca, también la puntera y los cordones. */
export function zapato(t: Taller): void {
  const f = horma(bulto([0, 2.5, 1.6], [3.5, 2.7, 5.1], 0.72, 0.82), 1.4);
  t.tinta = TINTA.zapato;
  t.superficie(f, 14, 5);
  t.tinta = TINTA.suela;
  t.superficie(torno([[0, 0, 0, 1.6], [0, 3.4, 5, 1.6], [0.5, 3.85, 5.5, 1.6], [1.4, 3.8, 5.45, 1.6], [1.8, 3.3, 4.8, 1.6]], 0.82), 14, 4);
  if (!t.fino) return;
  t.superficie(tramo((u, v) => { const [x, y, z] = f(u, v); return [x * 1.03, y + 0.03, 1.6 + (z - 1.6) * 1.025]; }, -0.16, 0.16, 0.3, 0.66), 6, 3);
  for (const [z, y] of [[1.7, 0], [3.1, -0.4]] as const) t.superficie(tubo([[-1.9, 4.2 + y * 0.8, z, 0.42], [0, 5.25 + y * 1.25, z, 0.45], [1.9, 4.2 + y * 0.8, z, 0.42]], 1, 0.1), 5, 4);
}

/** Las piernas y los zapatos. Con pollera o vestido (`descubiertas`) van sin pantalón. */
export function moldearPiernas(t: Taller, descubiertas = false): void {
  t.huesos = HUESO.cadera;
  t.tinta = descubiertas ? TINTA.ropaSombra : TINTA.pantalon;
  t.superficie(tramo(bulto([0, 11.6, 0], [7.3, 3.4, 6], 0.7, 0.82), 0, 1, 0, 0.6), 16, 3);
  aLosCostados(t, INGLE[0], (l) => {
    const h = l > 0 ? 0 : 2;
    t.huesos = (p) => [HUESO.pierna + h, HUESO.pie + h, suave(9.4, 5.6, p[1])];
    t.tinta = descubiertas ? TINTA.piel : TINTA.pantalon;
    t.superficie(cano(descubiertas ? [[3.2, 2.5], [3.9, 2.75], [6.4, 3.1], [8.4, 3.05], [11, 3.5], [13.6, 3.2]] : [[3.7, 3], [3.6, 3.7], [4.2, 3.95], [7.6, 3.65], [11, 3.8], [13.6, 3.2]]), 12, 5);
    zapato(t);
    if (!t.fino) return;
    // La vuelta del pantalón, o la media.
    t.tinta = descubiertas ? TINTA.blanco : TINTA.ropa2;
    t.superficie(cano(descubiertas ? [[3, 3], [3.2, 3.35], [4.3, 3.3], [4.6, 2.7]] : [[3.4, 3.5], [3.5, 4.1], [4.8, 4.05], [5, 3.6]]), 13, 3);
  });
}

/** Un parche apoyado en el tronco, con el borde biselado, entre cuatro esquinas `[x, y]`: las dos de abajo y las dos de arriba, de -x a +x. */
export const parche = (s: Silueta, abajo: readonly [P2, P2], arriba: readonly [P2, P2], sale: number): Forma => (u, v) => {
  const en = (k: 0 | 1): number => (abajo[0][k] * (1 - u) + abajo[1][k] * u) * (1 - v) + (arriba[0][k] * (1 - u) + arriba[1][k] * u) * v;
  const x = en(0), y = en(1), borde = Math.max(Math.abs(2 * u - 1), Math.abs(2 * v - 1));
  return [x, y, alFrente(s, x, y) + sale * Math.sqrt(Math.max(0, 1 - borde ** 14)) - 0.08];
};
type P2 = readonly [x: number, y: number];
