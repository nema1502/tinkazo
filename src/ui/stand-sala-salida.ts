/**
 * Cerrar o recargar la pestaña de la sala del stand pierde a todos los anotados: los nombres se descifran con una clave
 * que vive solo en esa pestaña. Mientras haya un QR abierto con al menos una persona anotada, el navegador pregunta antes
 * de salir. `hayQueGuardar` se mira en el momento de salir, así que deja de preguntar sola cuando la sala se cierra, cuando
 * la lista ya se llevó a un sorteo de verdad o cuando no queda nadie.
 */
export function preguntarAntesDeSalir(hayQueGuardar: () => boolean): void {
  window.addEventListener("beforeunload", (ev: BeforeUnloadEvent) => {
    if (!hayQueGuardar()) return;
    ev.preventDefault();
    // Los navegadores que no miran `preventDefault` en este evento miran esto.
    ev.returnValue = "";
  });
}
