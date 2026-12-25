/**
 * Los pagos del cobro de una campaña que esta compu mandó, por el hash de su transacción. Con ellos el panel y la sala leen esas
 * transacciones de una vez, sin buscarlas entre todos los pagos de la cuenta. Un hash no prueba nada por sí solo: quien lo lee
 * comprueba siempre de quién es, a quién fue, cuánto, con qué nota y cuándo.
 */

/** Cuántos se recuerdan y se mandan como mucho: el pago, y lo que se haya sumado después. Los mismos que lee la sala. */
export const PAGOS_QUE_SE_RECUERDAN = 4;

const ES_HASH = /^[0-9a-f]{64}$/u;

/** Los que tienen forma de hash, en minúscula, sin repetir y en el mismo orden, hasta el tope. */
export function hashesDePagos(xs: readonly unknown[]): string[] {
  const buenos = xs.flatMap((x) => (typeof x === "string" && ES_HASH.test(x.toLowerCase()) ? [x.toLowerCase()] : []));
  return [...new Set(buenos)].slice(0, PAGOS_QUE_SE_RECUERDAN);
}
