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
 * Arranca la barra de «lo que sigue» después de que el navegador atienda los toques que ya estaban en la cola: primero los
 * botones y después la barra y sus mediciones. Nunca corre entre Sortear y el resultado: si el sorteo ya arrancó, espera a
 * que pase. Corre una sola vez.
 */
export function laBarraDespues(iniciar: () => void, enSorteo: () => boolean = () => false): void {
  let hecha = false;
  const cuandoSePueda = (): void => {
    if (hecha) return;
    if (enSorteo()) {
      setTimeout(cuandoSePueda, ESPERA_EN_SORTEO_MS);
      return;
    }
    hecha = true;
    iniciar();
  };
  void cederElTurno().then(cuandoSePueda);
}

/** Cuánto se mira si el sorteo sigue en curso antes de volver a preguntar. */
const ESPERA_EN_SORTEO_MS = 250;
