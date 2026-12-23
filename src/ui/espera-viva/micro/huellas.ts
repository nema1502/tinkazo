/**
 * Las huellas de dinosaurio de Sucre: dos rastros que suben la pared en diagonal, uno de tres dedos y otro redondo. Cada una con su medio,
 * en columnas y filas de la tira. Las usan la maqueta, que las hunde en la piedra, y la espera, que las prende de a una.
 */
export const HUELLAS = Array.from({ length: 14 }, (_, i) => {
  const n = i % 7, tres = i < 7;
  // Cada rastro va de un pie al otro, así que zigzaguea.
  return { x: tres ? 150 + n * 9.4 + (n % 2) * 8 : 240 - n * 2.4 - (n % 2) * 9, y: 103 - n * 11.8 + (tres ? 0 : 3), tres, n };
});
