/**
 * Una hora que nunca se repite ni retrocede, en milisegundos: dos marcas seguidas son distintas aunque caigan en el mismo
 * milisegundo. Sirve para ordenar un fallo del sello y una lectura de `/cupo` (`patrocinador.ts`, `ui/freeze.ts`): la
 * lectura vale para el fallo solo si su marca es de después.
 */
let ultima = 0;

export function marcaDeTiempo(): number {
  ultima = Math.max(Date.now(), ultima + 1);
  return ultima;
}
