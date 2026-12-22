/** La cabeza de cada uno: la forma, el pelo o el gorro, los lentes y la cara dibujada encima. */
import { T } from "./colores";
import { H } from "./huesos";
import type { Anillo, Molde, Tela, V3 } from "./molde";
import { CARA, type Telar } from "./telar";

/** Cada forma, del mentón a la coronilla. Arriba son todas iguales: ahí va el pelo. */
const FORMAS: Readonly<Record<string, readonly Anillo[]>> = {
  recta: [[0, 9.6, 8.2, 1.4], [2.2, 12.2, 10.6, 0.8], [6.5, 13.2, 11.8, 0.2], [13, 13.2, 12], [19, 12.8, 11.6], [23.6, 8.8, 8]],
  suave: [[0, 6.2, 5.8, 2.4], [2.6, 10.2, 9.2, 1.4], [6.8, 12.8, 11.4, 0.4], [13, 13.2, 12], [19, 12.8, 11.6], [23.6, 8.8, 8]],
  redonda: [[-0.4, 8.2, 7.4, 1.8], [2.4, 12.6, 11, 0.9], [6.4, 14.4, 12.3, 0.2], [11.5, 14.2, 12.3], [18.6, 12.9, 11.6], [23.6, 8.8, 8]],
  larga: [[-1.8, 5.8, 5.6, 2.8], [1, 9.4, 8.8, 1.8], [5.4, 12.2, 11, 0.6], [12.5, 12.9, 12], [19, 12.7, 11.6], [23.6, 8.8, 8]],
};
const BISEL = 0.27;

/** `orejas`: con el pelo encima no se ven, y asomarían. */
export function cabeza(m: Molde, cual: string, cara: Tela, orejas: boolean): void {
  m.hueso = H.cabeza;
  const toda = FORMAS[cual] ?? FORMAS.suave as readonly Anillo[], c = 1 - BISEL;
  // De lejos, cuatro anillos: el mentón un poco más ancho hace de los dos de abajo.
  const forma = m.fino ? toda : toda.slice(1).filter((_, i) => i !== 1).map((a, i): Anillo => (i ? a : [a[0] - 1.6, a[1] * 0.94, a[2] * 0.94, a[3] ?? 0]));
  const lados: readonly (readonly [number, number])[] = [[-0.5, -0.98], [-0.97, -0.45], [-1, c], [-c, 1], [c, 1], [1, c], [0.97, -0.45], [0.5, -0.98]];
  const filas = forma.map(([y, rx, rz, cz = 0]) => lados.map(([x, z]): V3 => [x * rx, y, z * rz + cz]));
  // El dibujo de la cara se apoya de frente y dobla un poco por los pómulos.
  m.piel(filas, (_, i) => (i > 1 && i < 5 ? cara : T.piel), true, (f, i) => {
    const [x, y] = (filas[f] as V3[])[i % 8] as V3;
    return [Math.max(0, Math.min(CARA.ancho, x + CARA.medio)), Math.max(0, Math.min(CARA.alto, CARA.arriba - y))];
  });
  m.tapa(filas[0] as V3[], T.pielSombra, false);
  m.tapa(filas[filas.length - 1] as V3[], T.piel, true);
  // La nariz, y las orejas a los costados.
  const z = 11.9, punta: V3 = [0, 10.1, z + 2.5], a: V3 = [-2.1, 9.4, z - 0.2], b: V3 = [2.1, 9.4, z - 0.2], alto: V3 = [0, 14.4, z - 0.1];
  // Sin sombra: la de la nariz caía como una manchita en la mejilla.
  m.sinTinta = m.sinSombra = true;
  m.tri(alto, a, punta, T.piel);
  m.tri(alto, punta, b, T.piel);
  m.tri(a, b, punta, T.pielSombra);
  m.sinTinta = m.sinSombra = false;
  if (orejas) for (const s of [-1, 1]) m.tira([[s * 13, 7.4, 0.8], [s * 14.2, 9.6, 0.2], [s * 14.7, 13.4, -0.6], [s * 13.2, 15.6, -0.6]], [[1.8, 1.4], [3.8, 2.4], [4.6, 2.6], [3, 1.4]], [0, 0, s], T.piel);
}

/** Los lentes, que salen de la cara: el marco redondo o el cuadrado, con el ojo dibujado detrás, y los de sol. */
export function lentes(m: Molde, t: Telar, cual: string): void {
  m.hueso = H.cabeza;
  const x0 = 0.5, z = 12.3;
  if (cual === "sol") {
    const vidrio = t.pano("lentes sol", 9, 7, (x, y) => (y > 1 && y < 5 && (x + y === 5 || x + y === 6) ? T.blanco : y > 1 && y < 6 && x + y === 8 ? T.metal : T.marco));
    for (const s of [-1, 1]) m.placa([[x0 + s * 5.4 - 4.6, 14], [x0 + s * 5.4 - 2.8, 10], [x0 + s * 5.4 + 2.8, 10], [x0 + s * 5.4 + 4.6, 14], [x0 + s * 5.4 + 4.6, 17], [x0 + s * 5.4 - 4.6, 17]], z - 0.6, z + 1.2, vidrio, T.marco);
    m.placa([[-10.4, 15.6], [11.4, 15.6], [11.4, 17.4], [-10.4, 17.4]], z - 0.6, z + 1.6, T.marco, T.metalOsc);
  } else {
    const redondo = cual === "redondos", n = redondo && m.fino ? 8 : 4, R = redondo ? 4.9 : 4.7, r = redondo ? 3.7 : 3.6;
    const vuelta = (cx: number, q: number, zz: number): V3[] => Array.from({ length: n }, (_, i): V3 => {
      const a = ((i + 0.5) / n) * Math.PI * 2, k = q / Math.cos(Math.PI / n);
      return [cx + Math.sin(a) * k, 13.4 + Math.cos(a) * k * (redondo ? 1 : 0.92), zz];
    });
    for (const s of [-1, 1]) {
      const cx = x0 + s * 5.5, [a, b, c, d] = [vuelta(cx, R, z - 0.5), vuelta(cx, R, z + 1.1), vuelta(cx, r, z + 1.1), vuelta(cx, r, z)];
      m.piel((m.fino ? [a, b, c, d] : [b, c]).map((f) => [...f].reverse()), (f) => (f === 1 || !m.fino ? T.marco : T.metalOsc));
      if (m.fino) m.tri([cx - 2.5, 15.2, z + 0.5], [cx - 1.1, 15.8, z + 0.5], [cx - 2.5, 13, z + 0.5], T.blanco);
    }
    m.placa([[x0 - 1.4, 13.6], [x0 + 1.4, 13.6], [x0 + 1.4, 14.9], [x0 - 1.4, 14.9]], z - 0.4, z + 0.9, T.marco, T.metalOsc);
  }
  // Las patillas llegan a la oreja.
  for (const s of [-1, 1]) m.tira([[x0 + s * 9.9, 15.4, z + 0.4], [s * 14.1, 15.3, 8.6], [s * 14.2, 14.8, 0]], [[1.4, 0.9]], [0, 1, 0], T.marco, false);
}
