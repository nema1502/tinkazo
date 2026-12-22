/**
 * Un número de 32 bits que sale de un texto, siempre el mismo. No es criptográfico ni hace falta: solo reparte las piezas.
 *
 * Es FNV-1a sobre los puntos de código, con una mezcla al final para que dos nombres que cambian en la última letra no queden en
 * lugares vecinos.
 */
export function semilla(texto: string): number {
  let h = 0x811c9dc5;
  for (const letra of texto) h = Math.imul(h ^ (letra.codePointAt(0) ?? 0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
