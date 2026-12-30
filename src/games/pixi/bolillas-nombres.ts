/** Las cuentas de los nombres de Bolillas y de los de quienes ganan: cajas en la pantalla y cuánto tapan. Puro, sin PixiJS. */

export interface Zona {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const encima = (a: Zona, b: Zona): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Cuánto le tapa esa caja a la cara más tapada, de 0 a 1. */
export const masTapada = (caja: Zona, caras: readonly Zona[]): number =>
  caras.reduce((m, c) => Math.max(m, encima(caja, c) / Math.max(1, (c.x1 - c.x0) * (c.y1 - c.y0))), 0);

/** La cara de alguien en la pantalla, a partir de dónde tiene la cabeza (`y`, arriba de todo) y de su `alto` entero. */
export const caraDe = (q: { x: number; y: number; alto: number }): Zona => ({ x0: q.x - 0.26 * q.alto, x1: q.x + 0.26 * q.alto, y0: q.y, y1: q.y + 0.54 * q.alto });

/**
 * Cuánto se ve el nombre de quien ganó ese `lugar`, a los `real` segundos del golpe, o null si todavía no es su turno. Con su golpe salta
 * adelante, y su nombre aparece una sola vez, cuando cae, y ahí se queda. El del primero lo dice el cartel.
 */
export const nombreAdelante = (lugar: number, real: number, golpes: readonly number[]): number | null => {
  const suyo = golpes[lugar] ?? Infinity;
  return lugar > 0 && real >= suyo ? Math.min(1, Math.max(0, (real - suyo - 0.45) / 0.25)) : null;
};
