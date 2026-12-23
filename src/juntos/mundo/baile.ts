/**
 * Cuánto se dibuja la fiesta de quien ganó (#773). Lo que salió queda a la vista hasta el sorteo que sigue, que puede tardar media
 * hora: baila un rato, se queda quieta en su último cuadro y no gasta más batería. Baila de nuevo si la persona toca o vuelve a la
 * página, desde donde se quedó.
 */

/** Después de la entrada alcanza con treinta cuadros por segundo. */
const CALMA_MS = 5_000;
/** Cuánto baila sin que nadie toque nada. */
export const BAILA_MS = 20_000;

export interface Baile {
  /** Pinta el cuadro de `t` segundos. */
  pintar: (t: number) => void;
  /** Cuándo empezó (reloj monótono). */
  nace: number;
  /** Sigue en la página. */
  esta: () => boolean;
  /** Algo la tapa entera, como el juego: no se dibuja, y no le cuenta el tiempo. */
  tapada: () => boolean;
}

/** Empieza el baile. `volver` lo sigue, y `ahora` dice en qué segundo va. */
export function bailar(b: Baile): { volver: () => void; ahora: () => number } {
  let { nace } = b, hasta = performance.now() + BAILA_MS, ultimo = Number.NEGATIVE_INFINITY, pedido = false, paro: number | null = null;
  const pedir = (): void => {
    pedido = true;
    requestAnimationFrame(paso);
  };
  function paso(ahora: number): void {
    pedido = false;
    if (!b.esta()) return;
    if (b.tapada()) hasta = ahora + BAILA_MS;
    else if (ahora > hasta) {
      paro = ahora;
      return;
    } else if (ahora - nace <= CALMA_MS || ahora - ultimo >= 30) {
      ultimo = ahora;
      b.pintar(Math.max(0, (ahora - nace) / 1000));
    }
    pedir();
  }
  pedir();
  return {
    volver() {
      const ahora = performance.now();
      hasta = ahora + BAILA_MS;
      if (pedido || !b.esta()) return;
      if (paro !== null) nace += ahora - paro;
      paro = null;
      pedir();
    },
    ahora: () => Math.max(0, ((paro ?? performance.now()) - nace) / 1000),
  };
}
