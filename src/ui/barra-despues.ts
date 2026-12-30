/**
 * Cede el turno al navegador para que atienda primero los botones que ya están en la cola (#1000): `scheduler.yield` donde
 * existe y un temporizador donde no, para que ande también en un Chrome viejo.
 */
export function cederElTurno(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<unknown> } }).scheduler;
  if (typeof s?.yield === "function") return s.yield().then(() => undefined);
  return new Promise((listo) => setTimeout(listo, 0));
}

/**
 * Arranca la barra de lo que sigue después de que el navegador atienda los toques que ya estaban en la cola: primero los
 * botones y después la barra y sus mediciones. Corre una sola vez.
 *
 * Nunca se arma a mitad de un sorteo. Un toque de Sellar que llega antes de su turno la arma primero y sella después
 * (`alTocarSellar`), y con un sorteo ya a la vista (`enSorteo`) se arma en el acto. No espera a que termine: de ella salen el
 * paso de la página durante la espera, la pantalla que no se apaga y el botón que sigue al resultado.
 */
export function laBarraDespues(iniciar: () => void, enSorteo: () => boolean, alTocarSellar: (fn: () => void) => () => void): void {
  if (enSorteo()) {
    iniciar();
    return;
  }
  let hecha = false;
  const armar = (): void => {
    if (hecha) return;
    hecha = true;
    dejarDeOir();
    iniciar();
  };
  const dejarDeOir = alTocarSellar(armar);
  void cederElTurno().then(armar);
}
