/**
 * El sorteo lanzado que todavía no llegó al show: pasa por las compuertas del modo Oficial, espera el número y arma el
 * resultado. Lo marca `draw.ts` con el sello que se está sorteando y lo mira la cuenta regresiva de `freeze.ts`, que
 * mientras tanto no toca el botón de sortear.
 *
 * Vive aparte de `draw.ts` porque `freeze.ts` no lo puede importar (`draw.ts` importa a `freeze.ts`). Es por sello: el
 * sorteo de otro sello no frena a este. Si una compuerta corta, la marca se va con el intento y el botón vuelve a ser
 * de la cuenta regresiva: nunca queda apagado esperando un sorteo que no arrancó.
 */

let sello: object | null = null;

/** La persona volvió a la página con Atrás mientras el sorteo sigue en marcha (`volverDelSorteo`). */
let volvio = false;

/** Quienes quieren saber cuándo cambia la marca (`alCambiarLaMarcha`). */
const oyentes = new Set<() => void>();

/**
 * Avisa cada vez que la marca cambia: el aviso del sorteo de antes (`draw.ts`) se esconde cuando arranca otro sorteo y
 * vuelve cuando termina, sin mirar la marca a cada rato. Devuelve con qué dejar de oír.
 */
export function alCambiarLaMarcha(fn: () => void): () => void {
  oyentes.add(fn);
  return () => void oyentes.delete(fn);
}

function avisar(): void {
  for (const fn of [...oyentes]) fn();
}

/** El aviso de que un sorteo arrancó: lo que mira si la página está sorteando lo vuelve a mirar en el acto (`wallet-ui.ts`). */
export const AVISO_EN_MARCHA = "tinkazo:en-marcha";

/** Hay un sorteo en marcha. Con `de`, solo si es el de ese sello. */
export function sorteoEnMarcha(de?: object | null): boolean {
  if (sello === null) return false;
  return de === undefined || sello === de;
}

/** El sorteo de este sello arrancó. */
export function marcarEnMarcha(de: object): void {
  sello = de;
  volvio = false;
  avisar();
  if (typeof document !== "undefined") document.dispatchEvent(new Event(AVISO_EN_MARCHA));
}

/** El sorteo de este sello ya llegó al show, o no siguió. Si la marca es de otro sello, no la toca. */
export function soltarLaMarcha(de: object): void {
  if (sello !== de) return;
  sello = null;
  volvio = false;
  avisar();
}

/**
 * La persona volvió a la página con el sorteo en marcha (`lo-de-encima.ts`), o con `false` lo volvió a pedir. Vale para este sorteo: si el
 * número llega tarde, el juego no se abre encima de lo que está haciendo (`draw.ts`). Quién ganó queda en la página.
 */
export function volverDelSorteo(si: boolean): void {
  volvio = si && sello !== null;
}
/** Si volvió del sorteo de este sello, que sigue en marcha. */
export const seVolvioDelSorteo = (de: object | null): boolean => volvio && de !== null && sello === de;
