/**
 * El 3, 2, 1 de antes de decir quién ganó, para el celular de quien participa y no ve un show: la campaña de una empresa
 * (`campana/momento.ts`) y Jugar en celulares (`ui/participante-vestido.ts`). Solo lleva la cuenta: quien lo usa pinta el número.
 *
 * No depende de ninguna animación, así que con menos movimiento o en un celular viejo la cuenta corre igual. Con la pestaña
 * escondida se queda donde estaba: nadie vuelve y encuentra que ya pasó.
 */

/** Lo que se ve a la gente esperando antes del 3, y lo que dura cada número. */
export const ANTES_DEL_TRES_MS = 1_100;
export const CADA_NUMERO_MS = 850;
/** Cada cuánto se vuelve a mirar si la pestaña está a la vista. */
const MIRAR_MS = 250;

export interface CuentaDeTres {
  /** Va este número: 3, 2 y 1. */
  alDecir: (numero: number) => void;
  /** Pasó el 1: ahora se dice quién ganó. */
  alTerminar: () => void;
  /** Si la pantalla sigue siendo esta. Cuando dice que no, la cuenta se deja y no termina. */
  sigue: () => boolean;
  visible: () => boolean;
}

export function contarTresDosUno(o: CuentaDeTres): void {
  let numero = 3;
  const paso = (): void => {
    if (!o.sigue()) return;
    if (!o.visible()) {
      setTimeout(paso, MIRAR_MS);
      return;
    }
    if (numero === 0) {
      o.alTerminar();
      return;
    }
    o.alDecir(numero--);
    setTimeout(paso, CADA_NUMERO_MS);
  };
  setTimeout(paso, ANTES_DEL_TRES_MS);
}
