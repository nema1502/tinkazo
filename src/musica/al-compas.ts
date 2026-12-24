import type { Compas } from "../ui/espera-viva/compas";

/**
 * Lo que rebota en la espera, al ritmo de la música (#852): el micro que brinca, lo que lleva en el techo y la gente de adentro. Son
 * animaciones de CSS con su tiempo propio. Acá se les cambia la velocidad para que cada vuelta dure pulsos enteros y caiga con el bombo.
 * Lo demás (el camino, las nubes, los carteles) sigue como está. Sin música, o con el movimiento apagado, no se toca nada.
 */

/** Dónde se dibuja el viaje en micro: no va adentro de la espera, queda detrás, a su misma altura (`espera-viva/micro`). */
export const VIAJE = ".mi";

/** Cuántos pulsos dura una vuelta de cada animación. */
const PULSOS: Readonly<Record<string, number>> = { "mi-brinco": 1, "mi-carga": 1, "mi-respira": 2 };
/** Un corrimiento más chico que esto, en ms, no se nota. */
const NO_SE_NOTA_MS = 30;

/** Las que ya van con la música, y con qué compás se acomodaron. */
const puestas = new WeakMap<Animation, number>();

export function llevarAlCompas(donde: Element, c: Compas | null): void {
  if (!c || !donde.getAnimations) return;
  for (const a of donde.getAnimations({ subtree: true })) {
    const pulsos = PULSOS[(a as CSSAnimation).animationName ?? ""], dura = a.effect?.getComputedTiming().duration;
    if (!pulsos || typeof dura !== "number" || dura <= 0) continue;
    const vuelta = pulsos * c.pulsoMs, fase = ((c.desde % vuelta) + vuelta) % vuelta, tenia = puestas.get(a);
    const lejos = tenia === undefined ? Infinity : Math.abs(tenia - fase);
    if (Math.min(lejos, vuelta - lejos) < NO_SE_NOTA_MS && lejos !== Infinity) continue;
    puestas.set(a, fase);
    a.playbackRate = dura / vuelta;
    // Empezó en un pulso de hace mucho: la vuelta que corre ahora cae justo.
    a.startTime = fase - 1000 * vuelta;
  }
}
