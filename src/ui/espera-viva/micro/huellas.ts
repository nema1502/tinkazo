/**
 * Las huellas de dinosaurio de Sucre: dos rastros que suben la pared, uno de tres dedos que la cruza en diagonal y otro redondo. Cada una con
 * su medio, en columnas y filas de la tira. Las usan la maqueta, que las hunde en la piedra, y la espera, que prende de a una las de tres
 * dedos: van todas de la fila 68 para arriba, así en una pantalla ancha se ven subir por encima del micro.
 */
export const HUELLAS = Array.from({ length: 14 }, (_, i) => {
  const n = i % 7, tres = i < 7;
  // Cada rastro va de un pie al otro, así que zigzaguea.
  return tres ? { x: 145 + n * 11, y: 62.5 - n * 5 + (n % 2) * 3.4, tres, n } : { x: 240 - (n % 2) * 9, y: 108 - n * 11.4, tres, n };
});
