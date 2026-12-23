/**
 * Lo que un juego le cuenta al video del sorteo (`src/video/`), y nada más. El contrato está en docs/juegos.md, "Salir en el video".
 *
 * En el show de siempre nadie escucha y esto no hace nada: no se arma ni un objeto. Cuando se arma un video, el juego corre
 * escondido con un reloj prestado, y con esto el video sabe qué segundos contar y dónde está cada quien. Nunca dice quién gana ni
 * quién va adelante: el video no tiene con qué delatarlo.
 */

/** Dónde está alguien en la pantalla del juego, en píxeles de la página: la punta de su cabeza y lo que mide. */
export interface FiguraDelJuego {
  /** Su lugar en la lista sellada. */
  readonly persona: number;
  readonly x: number;
  readonly y: number;
  readonly alto: number;
  /** Dónde va su cara, si el juego la lleva puesta: de un cuadrado de lado 1 a la pantalla. */
  readonly m?: { readonly a: number; readonly b: number; readonly c: number; readonly d: number; readonly tx: number; readonly ty: number };
  /** Cuánto mira para acá esa cara, de -1 a 1. */
  readonly mira?: number;
}

/** Lo que un juego sabe de su final y el video no puede adivinar. No dice de quién habla. */
export interface FinalParaElVideo {
  /** El último instante en que lo que se ve no dice quién gana: ahí se toma la foto. */
  readonly foto: number;
  /** Los ratos que nombran a alguien antes de tiempo, como cuando se va con su premio: el video los saltea. */
  readonly seLoLlevan?: readonly (readonly [desde: number, hasta: number])[];
  /** Con varios premios, desde cuándo quedan solo quienes ganan algo: desde ahí el video no escribe ningún nombre. */
  readonly sinNombres?: number;
}

export interface JuegoEnVideo extends Partial<FinalParaElVideo> {
  /** El segundo desde el que lo que se ve empieza a decir quién gana (`games/pixi/decisivo.ts`). */
  readonly decisivo: number;
  /** El segundo en que el juego termina y se sabe. */
  readonly corona: number;
  /** La hora del juego, en segundos. */
  hora(): number;
}

type Pantallas = (persona: number) => Omit<FiguraDelJuego, "persona"> | null;
let oyente: ((juego: JuegoEnVideo) => void) | null = null;
let pantallas: Pantallas | null = null;

/** Lo pide quien arma el video, antes de lanzar el juego. */
export function escucharAlJuego(fn: ((juego: JuegoEnVideo) => void) | null): void {
  oyente = fn;
  pantallas = null;
}

/** Si lo que corre es para un video: no hay nadie mirando, y cada cuadro puede tardar lo que haga falta para salir entero. */
export const enElVideo = (): boolean => oyente !== null;

/** Lo llama el estadio al largar, con la escena ya armada. */
export function contarAlVideo(armar: () => JuegoEnVideo): void {
  oyente?.(armar());
}

/** Lo llama la vista en 3D de un juego donde cada persona tiene su figura: dónde está cada quien, por su lugar en la lista. */
export function mostrarAlVideo(donde: Pantallas): void {
  if (oyente) pantallas = donde;
}

/** Quienes se ven en este cuadro. Se pide después de dibujarlo. */
export function figurasDelJuego(cuantas: number): FiguraDelJuego[] {
  return Array.from({ length: pantallas ? cuantas : 0 }, (_, persona) => persona).flatMap((persona) => {
    const p = pantallas?.(persona);
    return p ? [{ ...p, persona }] : [];
  });
}
