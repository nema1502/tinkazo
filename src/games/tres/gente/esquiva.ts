/**
 * Para que nada atraviese a nada cuando alguien se mueve: cuánto lugar ocupan una cabeza, su pelo y su gorro, medido sobre la pieza ya
 * moldeada, y cómo lo rodean los brazos. El pelo que cuelga también hace lo suyo: se recoge cuando un hombro sube.
 */
import { Matrix4, Vector3 } from "three";
import { CENTRO } from "./cabeza";
import { HUESO } from "./cosas";
import { suave, tope } from "./malla";

/** Las casillas de la medida: por cuántas direcciones se mira alrededor, y cuántas de abajo a arriba. */
const VUELTA = 24, PISOS = 12;
export interface Cabezal {
  /** Hasta dónde llega lo que está firme (el cráneo, el pelo corto, el gorro) en cada dirección, desde el centro de la cabeza. */
  readonly firme: Float32Array;
  /** Del pelo que cuelga, dando la vuelta: hasta qué altura baja y qué tan lejos del eje queda. */
  readonly punta: Float32Array;
  readonly lejos: Float32Array;
  /** Lo más lejos que llega cada cosa, y la punta más baja: un brazo que no pasa de ahí no tiene nada que rodear. */
  readonly tope: number;
  readonly topeSuelto: number;
  readonly piso: number;
}

const vuelta = (x: number, z: number): number => (Math.atan2(x, z) / (2 * Math.PI) + 1) % 1;
/** El valor de una rueda de casillas en `a`, de 0 a 1, entre las dos más cercanas. */
function enRueda(l: Float32Array, a: number, desde = 0): number {
  const q = a * VUELTA, i = Math.floor(q), f = q - i;
  return l[desde + (i % VUELTA)]! * (1 - f) + l[desde + ((i + 1) % VUELTA)]! * f;
}

/** Mide las piezas de una cabeza, cada una con sus puntos y sus huesos. Vale para quien mira a la izquierda. El espejo lo hace todo del otro lado. */
export function medirCabeza(piezas: readonly { readonly pos: ArrayLike<number>; readonly hueso: ArrayLike<number>; readonly idx: ArrayLike<number> }[]): Cabezal {
  const firme = new Float32Array(VUELTA * PISOS), punta = new Float32Array(VUELTA).fill(99), lejos = new Float32Array(VUELTA);
  for (const { pos, hueso, idx } of piezas) for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 6; k++) {
    // Las tres esquinas y el medio de cada lado.
    const a = idx[t + (k % 3)]!, b = k < 3 ? a : idx[t + ((k + 1) % 3)]!, [x, y, z] = [0, 1, 2].map((f) => (pos[3 * a + f]! + pos[3 * b + f]!) / 2) as [number, number, number], alto = y - CENTRO;
    const suelta = hueso[4 * a + 1] === HUESO.pelo ? hueso[4 * a + 2]! : 0, u = Math.round(vuelta(x, z) * VUELTA) % VUELTA, r = Math.hypot(x, alto, z);
    if (suelta > 90) {
      punta[u] = Math.min(punta[u]!, y);
      lejos[u] = Math.max(lejos[u]!, Math.hypot(x, z));
    } else {
      const i = u + VUELTA * tope(Math.floor((Math.asin(alto / r) / Math.PI + 0.5) * PISOS), 0, PISOS - 1);
      firme[i] = Math.max(firme[i]!, r);
    }
  }
  // Cada casilla mira a sus vecinas: el borde de un sombrero y una trenza son finitos, y si no se escaparían entre dos. Alrededor de lo
  // que cuelga la medida se apaga de a poco, así un brazo que pasa cerca se corre sin saltar.
  const alLado = (i: number, d: number): number => i - (i % VUELTA) + ((i + d + VUELTA) % VUELTA);
  let [baja, ancho] = [punta, lejos];
  for (const cae of [1, 4, 4, 4]) [baja, ancho] = [baja.map((y, i, l) => Math.min(y, l[alLado(i, -1)]! + cae, l[alLado(i, 1)]! + cae)), ancho.map((r, i, l) => Math.max(r, l[alLado(i, -1)]! - cae, l[alLado(i, 1)]! - cae))];
  const ancha = firme.map((r, i, l) => Math.max(r, ...[i - VUELTA, i + VUELTA, alLado(i, -1), alLado(i, 1)].map((v) => (l[v] ?? 0) - 1)));
  return { firme: ancha, punta: baja, lejos: ancho, tope: Math.max(...ancha), topeSuelto: Math.max(...ancho), piso: Math.min(CENTRO - 18, ...baja) };
}

/** Lo que mide un brazo a lo ancho, y una mano. */
const GRUESO = 2.9, MANO = 2.3, q = new Vector3(), hombro = new Vector3(), codo = new Vector3(), puno = new Vector3(), punta = new Vector3(), vuelve = new Matrix4();
/**
 * Corre el codo y la muñeca lo justo para que el brazo rodee la cabeza, y dice cuánto se tiene que recoger el pelo que cuelga de ese lado.
 * `aLaCabeza` lleva del pecho a la cabeza, y `fija`, de 0 a 1, deja la mano donde está: la que va a la cara o agarra algo entre dos.
 */
export function rodear(c: Cabezal, S: Vector3, E: Vector3, W: Vector3, dedos: Vector3, aLaCabeza: Matrix4, fija: number): number {
  // Un brazo que cuelga no tiene nada que hacer, y al levantarlo empieza de a poco.
  const empieza = suave(c.piso - 3.5, c.piso - 0.5, Math.max(E.y, W.y)), suelto = c.topeSuelto > 0;
  if (!empieza) return 0;
  hombro.copy(S).applyMatrix4(aLaCabeza);
  codo.copy(E).applyMatrix4(aLaCabeza);
  puno.copy(W).applyMatrix4(aLaCabeza);
  punta.copy(dedos).multiplyScalar(3.6).add(W).applyMatrix4(aLaCabeza).sub(puno);
  let sube = 0;
  // El pelo que toca el brazo de arriba se recoge. El del antebrazo y la mano, solo si lo rozan con la punta: si no, son ellos los que se corren.
  if (suelto) for (let k = 3; k <= 14; k++) {
    if (k < 9) q.lerpVectors(hombro, codo, k / 8);
    else q.lerpVectors(codo, puno, (k - 8) / 6);
    // Sobre el hombro y la manga descansa: la punta queda apoyada en el brazo.
    const alto = q.y + (k < 9 ? 0 : GRUESO + 0.6);
    if (alto - c.piso < sube) continue;
    const a = vuelta(q.x, q.z), cerca = Math.abs(enRueda(c.lejos, a) - 1.5 - Math.hypot(q.x, q.z)), falta = alto - enRueda(c.punta, a);
    sube = Math.max(sube, falta * suave(GRUESO + 3.5, GRUESO + 1, cerca) * (k > 8 ? suave(7, 4, falta) : 1));
  }
  sube = Math.min(sube, 9) * empieza;
  for (let vez = 0, toca = true; toca && vez < 2; vez++) {
    toca = false;
    for (let k = 0; k <= 6; k++) {
      const t = Math.min(1, k / 5), r = k < 6 ? GRUESO : MANO;
      q.lerpVectors(codo, puno, t);
      if (k > 5) q.add(punta);
      const x = q.x, y = q.y - CENTRO, z = q.z, lejos = Math.hypot(x, y, z), costado = Math.hypot(x, z);
      if (lejos > c.tope + r && costado > c.topeSuelto + r) continue;
      const a = vuelta(x, z), e = tope((Math.asin(y / lejos) / Math.PI + 0.5) * PISOS - 0.5, 0, PISOS - 1.001), i = Math.floor(e);
      const entra = enRueda(c.firme, a, i * VUELTA) * (1 - e + i) + enRueda(c.firme, a, (i + 1) * VUELTA) * (e - i) + r - lejos;
      // El pelo que cuelga, ya recogido. Con una mano en la cara está más atrás (`poses.ts`).
      const pelo = suelto && costado < c.topeSuelto + r ? (enRueda(c.lejos, a) + r - costado - 2.6 * fija) * suave(-1, 3, q.y + r - enRueda(c.punta, a) - sube) : 0;
      if (entra <= 0 && pelo <= 0) continue;
      toca = true;
      // Por el lado más corto: el gorro se rodea hacia afuera de la cabeza, y el pelo que cae, hacia el costado, o por adelante si la mano está en la cara.
      if (entra > pelo) q.set(x, y, z).multiplyScalar(entra / lejos);
      else q.set(x * (1 - 0.8 * fija), 0, z + 9 * fija).setLength(Math.min(pelo, 5 - 4 * fija));
      const u = 1 - t, w = t * (1 - fija), parte = empieza / Math.max(0.25, u * u + t * w);
      codo.addScaledVector(q, u * parte);
      puno.addScaledVector(q, w * parte);
    }
  }
  vuelve.copy(aLaCabeza).invert();
  E.copy(codo).applyMatrix4(vuelve);
  W.copy(puno).applyMatrix4(vuelve);
  return sube;
}
