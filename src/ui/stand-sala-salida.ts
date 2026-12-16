/**
 * Cerrar la pestaña de la sala del stand pierde a todos los anotados: los nombres se descifran con una clave que vive solo
 * en esa pestaña. Recargarla no los pierde (la sala y su clave se guardan en `sessionStorage`, `guardar` en
 * `stand-sala.ts`), pero el navegador no deja distinguir una cosa de la otra al salir: pregunta en las dos. Mientras
 * haya un QR abierto con al menos una persona anotada, pregunta antes de salir. `hayQueGuardar` se mira en el momento de
 * salir, así que deja de preguntar sola cuando la sala se cierra, cuando no queda nadie y, con el sorteo ya hecho, cuando
 * todos los anotados ya están en la lista que se sorteó (`hayNombresSinLlevar`).
 */
export function preguntarAntesDeSalir(hayQueGuardar: () => boolean): void {
  window.addEventListener("beforeunload", (ev: BeforeUnloadEvent) => {
    if (!hayQueGuardar()) return;
    ev.preventDefault();
    // Los navegadores que no miran `preventDefault` en este evento miran esto.
    ev.returnValue = "";
  });
}

/**
 * Si cerrar la pestaña perdería algún nombre. Antes del sorteo, cualquier persona anotada: la lista y la clave viven en esta
 * pestaña. Con el sorteo ya hecho, solo quien llegó después y espera la ronda siguiente (`puesta` en falso): los demás ya
 * están en la lista sorteada.
 */
export function hayNombresSinLlevar(entradas: Iterable<{ puesta: boolean }>, sorteado: boolean): boolean {
  for (const e of entradas) if (!sorteado || !e.puesta) return true;
  return false;
}
