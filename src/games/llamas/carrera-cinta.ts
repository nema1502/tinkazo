import { RECTA } from "./carrera-base";
import { escala3D, type Geometria3D } from "./carrera-3d-mapa";
import { CUERPO } from "./carrera-marcha";
import { ENSANCHE } from "./carrera-obstaculos";

/**
 * La cinta que cierra el arco de la fiesta: dónde va, cómo la estira el hocico que la toca y cómo vuelan sus dos puntas cuando se corta con el golpe.
 * Puro y en unidades del mundo 3D: lo usan la vista en 3D y la de dos dimensiones. No sabe quién gana.
 */

const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A cuántos cuerpos de la línea va la cinta: menos que lo que le saca la primera a la que sigue (`MARGENES`, `carrera-llegada-pareja.ts`), así en la foto la toca una sola. */
export const CINTA_ANTES = 0.07;
/** Cuánto tardan las dos puntas en volar y caer, en segundos. */
export const CINTA_CAE = 0.8;
/** Hasta dónde se estira a cada lado del hocico, y a qué altura va respecto del alto de la llama: debajo de las caras. */
const TIRA = 0.75, ALTURA = 0.56;

/** Dónde queda la cinta, en el mundo 3D. */
export const cintaEn = (g: Pick<Geometria3D, "metaX" | "w" | "u">): number => (g.metaX - CINTA_ANTES * CUERPO * ENSANCHE * RECTA * g.w) * escala3D(g.u);

export interface Hocico { x: number; y: number; z: number }
export interface MomentoDeLaCinta {
  /** Entre qué postes va y a qué altura, en el mundo. `alto` es el de la llama. */
  zA: number;
  zB: number;
  alto: number;
  /** Los hocicos que están cerca. La estira el que más la pasó. */
  hocicos: readonly Hocico[];
  /** Segundos desde el golpe; antes, negativo o cero. */
  desde: number;
  /** La hora del juego, para lo que se mece. */
  t: number;
}

/** Un punto de la cinta. `lado` 0 va del poste de atrás a la punta y 1, del de adelante; `f` es cuánto, de 0 (el poste) a 1. Pura. */
export function puntoDeLaCinta(x: number, e: MomentoDeLaCinta, toca: Hocico | null, lado: 0 | 1, f: number, sale: Hocico = { x: 0, y: 0, z: 0 }): Hocico {
  const poste = lado ? e.zB : e.zA, alto = e.alto * ALTURA, medio = toca?.z ?? (e.zA + e.zB) / 2, largo = Math.abs(medio - poste), z = mezcla(poste, medio, f);
  const punta = toca ? Math.exp(-Math.abs(z - medio) / TIRA) : 0, comba = Math.sin(((z - e.zA) / Math.max(0.01, e.zB - e.zA)) * Math.PI);
  const tensa = { x: x + (toca ? toca.x - x : 0) * punta + 0.025 * comba * (1 - punta) * Math.sin(e.t * 2.3 + z), y: alto - 0.1 * comba * (1 - punta) + (toca ? toca.y - 0.12 - alto : 0) * punta, z };
  if (e.desde <= 0) return Object.assign(sale, tensa);
  // Cortada: cada punta vuela hacia adelante y hacia su poste, y termina colgada de él, con lo que sobra en el piso, a lo largo de la pista.
  const va = Math.min(1, e.desde / CINTA_CAE), k = 1 - (1 - va) ** 3, vuela = Math.sin(va * Math.PI) * f, l = f * largo, afuera = lado ? 1 : -1, sobra = l - alto;
  const cae = sobra < 0 ? { x: x + 0.12, y: alto - l, z: poste + afuera * 0.16 } : { x: x + 0.12 + sobra * 0.9, y: 0.09, z: poste + afuera * (0.2 + 0.16 * Math.sin(l * 1.9)) };
  sale.x = mezcla(tensa.x, cae.x, k) + vuela * (1.1 + 0.4 * Math.sin(e.desde * 14 - f * 6));
  sale.y = Math.max(0.09, mezcla(tensa.y, cae.y, k) + vuela * (1.5 + 0.35 * Math.sin(e.desde * 17 - f * 7)));
  sale.z = mezcla(tensa.z, cae.z, k);
  return sale;
}

/** El hocico que la estira: el que más la pasó, o ninguno si nadie llegó. */
export function queLaToca(x: number, hocicos: readonly Hocico[]): Hocico | null {
  let toca: Hocico | null = null;
  for (const h of hocicos) if (h.x > x && h.x > (toca?.x ?? -Infinity)) toca = h;
  return toca;
}
