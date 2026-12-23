/**
 * Las caras de los muñecos, en plano y hechas antes del primer cuadro: para la ventanilla del micro, el rótulo de cada nombre y las
 * figuras de los juegos que la llevan puesta. Son los mismos de los juegos y de la foto. De cuerpo entero van en el plató (`cuerpos.ts`).
 *
 * Van todas o ninguna. Si falta una, o el aparato no puede, cada escena usa la figura de siempre.
 */

import { vanLosRetratos } from "../games/tres/gente/aparato";
import type { Clave } from "../personajes/clave";
import { LADO, pedirRetratos, TODOS } from "../personajes/retrato";
import type { Pincel } from "./tipos";

export interface Munecos {
  /** La cabeza y los hombros de alguien, en un cuadrado. Nada si no tiene un nombre que mostrar. */
  cara(k: Clave | null): HTMLCanvasElement | null;
}

/** De a cuántos se piden: entre un grupo y otro se avisa cuánto va y se mira si alguien tocó Cancelar. */
const DE_A = 12;

export interface AlHacerlos {
  /** Sin mirar si el aparato puede. */
  readonly siempre?: boolean;
  /** Para dejarlos a la mitad: falla con el motivo de la señal. */
  readonly senal?: AbortSignal | undefined;
  /** De 0 a 1, para mostrar cuánto va. */
  alAvanzar?(k: number): void;
}

export async function munecosDe(caras: readonly (Clave | null)[], { siempre = false, senal, alAvanzar }: AlHacerlos = {}): Promise<Munecos | null> {
  if (!siempre && !vanLosRetratos()) return null;
  const quienes = [...new Set(caras)].filter((k): k is Clave => k !== null);
  // Con más gente de la que entra van todas las figuras: que nadie tenga la suya distinta por su lugar en la lista.
  if (quienes.length > TODOS) return null;
  const de = new Map<Clave, HTMLCanvasElement | null>();
  for (let desde = 0; desde < quienes.length; desde += DE_A) {
    const van = quienes.slice(desde, desde + DE_A), hechos = await pedirRetratos(van, { lado: LADO, ya: true });
    senal?.throwIfAborted();
    if (!hechos.every(Boolean)) return null;
    van.forEach((k, i) => de.set(k, hechos[i] ?? null));
    alAvanzar?.(de.size / quienes.length);
  }
  return { cara: (k) => (k && de.get(k)) ?? null };
}

/** Pinta un retrato en un cuadrado de `lado` píxeles, suave: los cuadritos del resto del video van con los bordes duros. */
export function ponerMuneco(c: Pincel, r: HTMLCanvasElement, x: number, y: number, lado: number): void {
  const antes = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(r, x, y, lado, lado);
  c.imageSmoothingEnabled = antes;
}
