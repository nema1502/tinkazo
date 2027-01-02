/**
 * El XLM de lo vendido. Cumplir un pack gasta XLM, el pack no vence y el XLM puede subir: por eso se guarda lo de cada pack vendido, y si lo que
 * hay no alcanza para uno más, no se vende.
 *
 * Lo que se debe sale de lo que le queda a cada pack sin usar. Lo que hay es el saldo de la cuenta que paga las comisiones, menos lo que gastan
 * dos días llenos de lo gratis. Todo en stroops.
 */

/** Un pack con algo sin usar: qué producto es y qué parte le queda, de 0 a 1. */
export interface PackSinUsar {
  producto: string;
  parte: number;
}

export interface Guardado {
  debe: number;
  hay: number;
  /** Para cuántos packs más alcanza, del que más guarda. */
  packs: number;
}

/** Un pack que ya no se vende se guarda como el más caro: así nunca falta. */
export function guardadoDe(p: { guardar: ReadonlyMap<string, number>; sinUsar: readonly PackSinUsar[]; enCamino: readonly string[]; saldo: number; gratisPorDia: number }): Guardado {
  const mas = Math.max(0, ...p.guardar.values());
  const de = (producto: string): number => p.guardar.get(producto) ?? mas;
  const debe = Math.ceil(p.sinUsar.reduce((n, x) => n + de(x.producto) * Math.min(1, Math.max(0, x.parte)), 0) + p.enCamino.reduce((n, x) => n + de(x), 0));
  const hay = Math.max(0, p.saldo - 2 * p.gratisPorDia);
  return { debe, hay, packs: mas > 0 ? Math.max(0, Math.floor((hay - debe) / mas)) : 0 };
}

/** Si alcanza para vender uno más de ese producto. */
export const alcanzaPara = (g: Guardado, guardar: number): boolean => g.debe + guardar <= g.hay;
