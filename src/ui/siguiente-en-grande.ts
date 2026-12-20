/**
 * Siguiente premio tocado desde el resultado en grande (issue #630): el show que sigue termina otra vez en grande, sin
 * soltar la pantalla completa entre un premio y otro. `pantalla.ts` lo marca antes de tocar el botón de la página, y
 * `siguientePremio` (draw.ts) lo toma una sola vez. Vive aparte para que la pantalla grande no tenga que importar draw.ts.
 */
let pedido = false;

export function marcarSiguienteEnGrande(): void {
  pedido = true;
}

/** Si el último Siguiente premio salió de la pantalla grande. La marca se borra al leerla. */
export function tomarSiguienteEnGrande(): boolean {
  const era = pedido;
  pedido = false;
  return era;
}
