/**
 * Qué cuenta como dar vueltas, para `scripts/check-vueltas.mjs` (#854). Decide con lo que se contó en cada pestaña, sin navegador.
 *
 * JavaScript sin dependencias, para Vitest y Node.
 */

/** La página de la dirección y la página a la que manda. Un camino más largo ya no es de una dirección escrita a mano. */
export const CARGAS_COMO_MUCHO = 2;
/** Una página quieta no vuelve a pedir lo mismo: una vez por carga, y margen para dos reintentos sin red. */
export const PEDIDOS_IGUALES_COMO_MUCHO = 4;
/** Lo que se le puede pedir al sitio publicado en una pasada. */
export const CARGAS_AL_PUBLICADO = 60;

/** Lo pedido más veces, `[dirección, veces]`. Sin lo que va detrás del `?`: con un número nuevo cada vez es el mismo pedido. */
export function loMasPedido(pedidos) {
  const veces = new Map();
  for (const p of pedidos) {
    const sin = p.split(/[?#]/)[0];
    veces.set(sin, (veces.get(sin) ?? 0) + 1);
  }
  return [...veces].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
}

/** Lo que está mal en una dirección, en frases. Vacío si se quedó quieta. */
export function problemasDeVueltas({ cargas, pedidos, frenada = false, abrio = true }) {
  const mal = [];
  if (!abrio) mal.push("no abrió");
  if (cargas.length > CARGAS_COMO_MUCHO) mal.push(`se cargó ${cargas.length} veces: ${cargas.join("  a  ")}`);
  if (frenada) mal.push("el freno la cortó: daría vueltas sin él");
  const [que, veces] = loMasPedido(pedidos);
  if (veces > PEDIDOS_IGUALES_COMO_MUCHO) mal.push(`pidió ${veces} veces ${que}`);
  return mal;
}

/** Las direcciones que entran en `tope` cargas, contando el peor caso de cada una, y cuántas quedaron afuera. */
export function lasQueEntran(direcciones, tope = CARGAS_AL_PUBLICADO) {
  // Una con extensión, o la portada, es su página. Las demás pueden pasar antes por la que decide.
  const cuesta = (d) => (d === "/" || d.endsWith(".html") || /^(?:\/en)?\/blog(?:\/|$)/.test(d) ? 1 : CARGAS_COMO_MUCHO);
  const entran = [];
  let van = 0;
  for (const d of direcciones) {
    if (van + cuesta(d) > tope) break;
    van += cuesta(d);
    entran.push(d);
  }
  return { entran, cargas: van, afuera: direcciones.length - entran.length };
}
