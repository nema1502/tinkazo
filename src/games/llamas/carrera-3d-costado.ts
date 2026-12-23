import type { Cajas } from "./carrera-3d-altiplano";
import { ZC, escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { hash } from "../tres/ids";

/**
 * El costado del camino: los andenes de tierra y piedra donde se sientan, en su aguayo, quienes ya no corren. Hay dos lugares: uno al lado del
 * portón, para quienes esperan su turno o ya no siguen, y otro al lado de la meta, para todos. Van detrás de la pista, así nadie queda entre la
 * cámara y una que corre. En un celular parado los del portón van adelante, donde había un campo vacío, que ahí se mira desde arriba.
 */

/** El centro del aguayo de alguien al costado, y lo que mide. */
export interface LugarAlCostado { x: number; y: number; z: number; ancho: number; hondo: number }

/** Unos andenes: de dónde a dónde van, dónde empieza el primero, y sus lugares en el orden en que se ocupan. */
export interface Andenes {
  x0: number;
  x1: number;
  frente: number;
  pisos: number;
  hondo: number;
  alto: number;
  sube: number;
  lugares: LugarAlCostado[];
}

/** Cuánto lugar tiene cada uno a lo ancho, y lo hondo de cada andén: lo que mide su aguayo, que toca al de al lado. Con mucha gente, más juntos. */
const PASO = 1.5, PASO_JUNTOS = 1.05, HONDO = 2.1, HONDO_JUNTOS = 1.6;
/** En cuántos andenes entran, si se puede, y desde cuánta gente se sientan más juntos en el campo de adelante. */
const PISOS = 8, MUCHA_GENTE = 60;
/** Lo que mide alguien de pie al costado, en unidades del mundo. */
export const DE_PIE = 1.95;
/**
 * Cuántos se sientan al costado, como mucho, en cualquier equipo: la gente que admite la carrera en el selector, así que están todos. Una lista de miles
 * llega por otro camino (la ruleta que no los aguanta): corren todos y al costado se ven los primeros.
 */
export const COSTADO = 200;
/** Cuánto pueden ocupar antes y después de la meta: antes, no tanto que se vean desde donde empieza la recta. */
const ANTES_DE_LA_META = 0.34, DESPUES_DE_LA_META = 12;

const enFilas = (x0: number, x1: number, pisos: number, paso: number, hondo: number, donde: (piso: number) => { y: number; z: number }): LugarAlCostado[] => {
  const cuantos = Math.floor((x1 - x0 - 0.6) / paso), sobra = (x1 - x0 - cuantos * paso) / 2, l: LugarAlCostado[] = [];
  for (let k = 0; k < pisos; k++) for (let i = 0; i < cuantos; i++) l.push({ x: x0 + sobra + (i + 0.5) * paso, ancho: paso, hondo, ...donde(k) });
  return l;
};
const cercaDe = (l: LugarAlCostado[], x: number, frente: number): LugarAlCostado[] => l.sort((a, b) => Math.abs(a.x - x) + 1.6 * Math.abs(a.z - frente) - Math.abs(b.x - x) - 1.6 * Math.abs(b.z - frente));

function andenes(cuantos: number, x0: number, x1: number, frente: number, mira: number, alto: number): Andenes {
  // Bajos cuando son muchos: así ni los del fondo tapan la montaña ni los de adelante a los de atrás.
  const paso = Math.max(PASO_JUNTOS, Math.min(PASO, (x1 - x0 - 0.6) / Math.ceil(cuantos / PISOS))), hondo = paso < 1.25 ? HONDO_JUNTOS : HONDO, enUna = Math.max(1, Math.floor((x1 - x0 - 0.6) / paso)), pisos = Math.max(2, Math.ceil(cuantos / enUna)), sube = pisos > 4 ? 0.5 : pisos > 2 ? 0.7 : 0.9;
  const a = { x0, x1, frente, pisos, hondo, alto, sube };
  return { ...a, lugares: cercaDe(enFilas(x0, x1, pisos, paso, hondo, (k) => ({ y: alto + k * sube, z: frente - (k + 0.5) * hondo })), mira, frente) };
}

/** El costado de la meta, para `cuantos`. Sin nadie que se quede en el camino, no hay. */
export function alCostadoDeLaMeta(g: Geometria3D, zTop: number, cuantos: number, minimo = 12): Andenes | null {
  if (!cuantos && minimo <= 12) return null;
  const s = escala3D(g.u), xm = g.metaX * s, antes = ANTES_DE_LA_META * (g.metaX - g.Xs) * s, pisos = cuantos > 60 ? 4 : cuantos > 24 ? 3 : 2;
  const ancho = Math.max(minimo, Math.min(antes + DESPUES_DE_LA_META, Math.ceil(cuantos / pisos + 1) * PASO + 1)), despues = Math.max(ancho - antes, Math.min(DESPUES_DE_LA_META, ancho * 0.3));
  return andenes(cuantos, xm + despues - ancho, xm + despues, zTop - 3.4, xm - 3, 0.9);
}

/** El costado del portón, para `cuantos`: en un celular parado, el campo de adelante. */
export function alCostadoDelPorton(g: Geometria3D, zTop: number, cuantos: number): Andenes | null {
  if (!cuantos) return null;
  const s = escala3D(g.u), w = g.w * s;
  if (g.h > g.w) {
    // El campo que se ve debajo de la cerca, a lo ancho de la pantalla de ese momento.
    const medio = (g.gateX + 0.05 * g.w) * s, x0 = medio - 0.66 * w, x1 = medio + 0.5 * w, frente = g.bordeCorral.abajo * s * ZC + 1.6, juntos = cuantos > MUCHA_GENTE, paso = juntos ? PASO_JUNTOS : PASO, hondo = juntos ? HONDO_JUNTOS : HONDO, enUna = Math.floor((x1 - x0 - 0.6) / paso), pisos = Math.ceil(cuantos / Math.max(1, enUna));
    return { x0, x1, frente, pisos: 0, hondo, alto: 0, sube: 0, lugares: enFilas(x0, x1, pisos, paso, hondo, (k) => ({ y: 0, z: frente + (k + 0.5) * hondo })) };
  }
  const mira = (g.gateX + 0.02 * g.w) * s, x1 = Math.min(-0.8, mira + 0.42 * w);
  return andenes(cuantos, x1 - 0.86 * w, x1, zTop - 0.9, mira, 1.25);
}

/** Lo que miden de fondo, desde el borde de la pista, y si un lugar del campo cae ahí. */
export const fondoDe = (a: Andenes, zTop: number): number => (a.pisos ? zTop - a.frente + a.pisos * a.hondo + 2.5 : 0);
export function ocupa(a: Andenes, x: number, z: number, aire = 1.4): boolean {
  if (x < a.x0 - aire || x > a.x1 + aire) return false;
  if (a.pisos) return z < a.frente + 2.4;
  const zs = a.lugares.map((l) => l.z);
  return z > a.frente - 0.6 && z < Math.max(a.frente, ...zs) + a.hondo;
}

/** Los andenes: cada uno, un muro de piedras y su tierra. */
export function armarAndenes(cajas: Cajas, a: Andenes, c: { tierra: readonly number[]; piedra: number }): void {
  for (let k = 0; k < a.pisos; k++) {
    const z1 = a.frente - k * a.hondo, y = a.alto + k * a.sube, abajo = k ? y - a.sube : 0, filas = Math.max(1, Math.round((y - abajo) / 0.42)), h = (y - abajo) / filas;
    cajas.caja(c.tierra[k % 2] as number, a.x0, a.x1, -0.4, y, z1 - a.hondo, z1 - 0.12);
    for (let f = 0; f < filas; f++) for (let x = a.x0 - 0.5 * (f % 2), i = 0; x < a.x1; i++) {
      const w = 0.75 + 0.6 * hash(i, 211 + f + k * 7), xa = Math.max(a.x0, x), xb = Math.min(a.x1, x + w - 0.05), tono = 0.86 + 0.22 * hash(i, 217 + f + k * 5), sale = 0.05 + 0.09 * hash(i, 223 + f);
      const canal = (q: number): number => Math.min(255, Math.round(((c.piedra >> q) & 255) * tono));
      if (xb > xa) cajas.caja((canal(16) << 16) | (canal(8) << 8) | canal(0), xa, xb, abajo + f * h + 0.03, abajo + (f + 1) * h, z1 - 0.2, z1 + sale);
      x += w;
    }
  }
}
