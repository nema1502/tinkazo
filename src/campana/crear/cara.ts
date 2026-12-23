/**
 * Lo que la página para armar una campaña le deja hacer a su cara nueva (`src/sitio/crear.ts`), sin conocerla: con el sitio de siempre
 * nadie pone nada y los pasos salen tal como los dibuja `panel.ts`. La cara mueve y viste lo que ya está dibujado: qué se guarda, qué
 * falta y cuánto cuesta lo sigue decidiendo el panel.
 */
import type { FormularioDeCampana, NumeroDePaso } from "./estado";

export interface CaraDelCreador {
  /** Un paso recién dibujado, con sus controles de siempre adentro de `seccion`. Se dibuja de nuevo con cada cambio. */
  paso(n: NumeroDePaso, seccion: HTMLElement, f: Readonly<FormularioDeCampana>): void;
  /** Se va a llevar a la persona a lo que falta: si ese control está en una ventana cerrada, se abre y ahí se dice `que` falta. */
  falta(donde: string | undefined, que: string): void;
}

let cara: CaraDelCreador | null = null;

export const caraDelCreador = (): CaraDelCreador | null => cara;

export function ponerCaraDelCreador(nueva: CaraDelCreador | null): void {
  cara = nueva;
}
