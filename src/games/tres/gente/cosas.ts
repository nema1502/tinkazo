/** Los nombres de los huesos y de los colores, para no andar con números sueltos. */

/** Los huesos de un muñeco. Los de los costados van primero el de +x y después el de -x. Los de la cara solo aparecen o se esconden. */
export const HUESO = {
  raiz: 0, cadera: 1, torso: 2, cabeza: 3, brazo: 4, codo: 5, mano: 6, pierna: 10, pie: 11,
  ojos: 14, parpados: 15, ojosFiesta: 16, boca: 17, bocaAmplia: 18, bocaFiesta: 19, bocaTriste: 20, bocaRedonda: 21, bocaChica: 22, pelo: 23, cuelga: 24, dedo: 25, dedos: 26,
} as const;
export const HUESOS = 28;

/** Los lugares de la paleta de una persona. */
export const TINTA = {
  piel: 0, pielSombra: 1, rubor: 2, pelo: 3, peloSombra: 4, ropa: 5, ropa2: 6, ropa3: 7, ropaSombra: 8, pantalon: 9, zapato: 10, suela: 11,
  tinta: 12, blanco: 13, lengua: 14, destello: 15, gorro: 16, gorro2: 17, cosa: 18, cosa2: 19, peloClaro: 20, barba: 21, media: 22, media2: 23, metal: 24, vivo: 25,
} as const;
export const TINTAS = 26;
