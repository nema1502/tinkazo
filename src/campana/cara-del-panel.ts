/**
 * Lo que el panel de una campaña le deja hacer a su cara nueva (`src/ui/campana-vestida.ts`), sin conocerla: sin la bandera del mundo
 * nadie pone nada y el panel sale tal como lo dibuja `src/ui/campana-sala.ts`. La cara agrega dibujos, siempre escondidos para el lector
 * de pantalla: qué se puede tocar, qué dice y qué pasa después lo sigue decidiendo el panel.
 */
import type { Campana } from "./modelo";

/** Alguien de la lista. Sin nombre cuando no se sabe o cuando está tapado para revisar: su dibujo sale de su número. */
export interface DeLaLista {
  readonly n: number;
  readonly nombre: string | null;
  /** Con qué está en la lista. No se muestra: solo dice en qué lugar queda en el sorteo. */
  readonly cuenta: string;
}

export interface LoDelPanel {
  readonly campana: Campana | null;
  /** Quienes están en la lista, de la más nueva a la más vieja. */
  readonly lista: readonly DeLaLista[];
  /** Quienes ganaron, cuando el resultado ya se ve. */
  readonly ganadoras: () => readonly string[];
}

export interface CaraDelPanel {
  /** El panel recién pintado. Pasa con cada cambio. */
  panel(raiz: HTMLElement, d: LoDelPanel): void;
  /** La pantalla grande recién pintada: qué se sortea y cuántas personas hay, porque ahí no van nombres ni nada que salga de ellos. */
  grande(capa: HTMLElement, total: number, campana: Campana | null): void;
}

let cara: CaraDelPanel | null = null;
let alLlegar: (() => void) | null = null;

export const caraDelPanel = (): CaraDelPanel | null => cara;

/** El panel de la página, que no espera a su cara: si llega después, se pinta de nuevo con ella. */
export function alLlegarLaCara(f: () => void): void {
  alLlegar = f;
}

export function ponerCaraDelPanel(nueva: CaraDelPanel | null): void {
  cara = nueva;
  if (nueva) alLlegar?.();
}
