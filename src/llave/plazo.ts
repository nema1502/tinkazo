/**
 * El plazo de un pedido de la llave, con `AbortController` y `setTimeout`, como `src/pedido-con-plazo.ts`: `AbortSignal.timeout`
 * no existe en Safari anterior a 16 ni en Chrome anterior a 103, y ahí cada llamada parecería un corte. Quien pide suelta el
 * reloj al terminar, después de leer la respuesta (el plazo cubre también la lectura del cuerpo).
 */

/** Una señal que corta a los `ms` milisegundos, y cómo soltar su reloj cuando el pedido terminó. */
export interface Plazo {
  signal: AbortSignal;
  soltar(): void;
}

/** `tambien`: otra señal que corta lo mismo antes de tiempo. */
export function plazoDe(ms: number, tambien?: AbortSignal): Plazo {
  const corte = new AbortController();
  tambien?.addEventListener("abort", () => corte.abort(), { once: true });
  const reloj = setTimeout(() => corte.abort(new Error("plazo-vencido")), ms);
  return { signal: corte.signal, soltar: () => clearTimeout(reloj) };
}
