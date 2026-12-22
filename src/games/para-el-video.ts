/**
 * Lo que un juego le cuenta al video del sorteo (`src/video/`), y nada más. El contrato está en docs/juegos.md, "Salir en el video".
 *
 * En el show de siempre nadie escucha y esto no hace nada: no se arma ni un objeto. Cuando se arma un video, el juego corre
 * escondido con un reloj prestado, y con esto el video sabe qué segundos contar y dónde va el nombre de cada quien.
 */

/** Dónde está alguien en la pantalla del juego, en píxeles de la página: la punta de su cabeza y lo que mide. */
export interface FiguraDelJuego {
  /** Su lugar en la lista sellada. */
  readonly persona: number;
  readonly x: number;
  readonly y: number;
  readonly alto: number;
}

export interface JuegoEnVideo {
  /** El segundo del juego en que se ve quién gana: el cruce de la meta, el golpe, la argolla que entra. */
  readonly final: number;
  /** La hora del juego, en segundos. */
  hora(): number;
  /** Quienes se ven en este cuadro. Se pide después de dibujarlo. */
  figuras(): readonly FiguraDelJuego[];
  /** Quién va adelante, o nada si el juego no lo sabe. Se lee por el tamaño de su nombre, nunca por su color. */
  adelante(): number | null;
}

let oyente: ((juego: JuegoEnVideo) => void) | null = null;

/** Lo pide quien arma el video, antes de lanzar el juego. */
export function escucharAlJuego(fn: ((juego: JuegoEnVideo) => void) | null): void {
  oyente = fn;
}

/** Lo llama cada juego una vez, con su escena en 3D ya armada. */
export function contarAlVideo(armar: () => JuegoEnVideo): void {
  oyente?.(armar());
}
