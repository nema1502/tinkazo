/**
 * Lo que quedó para después del momento del sorteo. Desde el toque de Sellar hasta el resultado no se pinta nada nuevo (docs/ux.md,
 * principio 9), pero lo que se dejó de pintar no se pierde: se mira cada tanto si el momento terminó y recién ahí se hace. Con un
 * tope de vueltas, para no quedar mirando para siempre si la página queda abierta en pleno sorteo.
 */

/** Cada cuánto se mira si terminó el momento. */
export const MIRAR_EL_MOMENTO_MS = 5000;
/** Cuántas veces se mira como mucho: dos horas, de a cinco segundos. */
export const VUELTAS_DEL_MOMENTO = 1440;

/**
 * Corre `hacer` una sola vez, apenas `enElMomento` deja de ser verdadero, mirando cada `cada` ms. Nunca lo corre dentro del
 * momento. Pasadas `vueltas` miradas sin que termine, no lo corre. Devuelve cómo cancelarlo.
 */
export function alSalirDelMomento(
  enElMomento: () => boolean,
  hacer: () => void,
  cada: number = MIRAR_EL_MOMENTO_MS,
  vueltas: number = VUELTAS_DEL_MOMENTO,
): () => void {
  let quedan = vueltas;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const mirar = (): void => {
    reloj = undefined;
    if (!enElMomento()) {
      hacer();
      return;
    }
    quedan -= 1;
    if (quedan > 0) reloj = setTimeout(mirar, cada);
  };
  reloj = setTimeout(mirar, cada);
  return () => {
    if (reloj !== undefined) clearTimeout(reloj);
    reloj = undefined;
  };
}
