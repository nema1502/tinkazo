import type { Clave } from "../../../personajes/clave";
import type { Dibujo } from "../../../premios-vivos/dibujos";

/**
 * Entre la pantalla de quien ganó y el juego en 3D que se acaba de jugar (#773): el juego se anota acá mientras está vivo, y la
 * pantalla le pide que siga con la fiesta en su mundo. Sin three.js: ninguno de los dos trae al otro.
 */

/** Quien ganó, con lo que se lleva. */
export interface QuienFesteja {
  /** Su puesto en la lista del juego. */
  readonly persona: number;
  readonly clave: Clave | null;
  readonly premio: Dibujo | null;
}

export interface Encuadre {
  readonly W: number;
  readonly H: number;
  /** El lugar que dejan la placa, el QR y los botones, en píxeles: ahí van quienes ganaron. */
  readonly libre: { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
  /** Hasta dónde tapan arriba a la izquierda el aviso del ejemplo, el logo de quien organiza o el QR del celular parado: ahí no va la cara de nadie. */
  readonly tapa?: { readonly w: number; readonly h: number } | null;
  /** Lo mismo, del logo que va debajo de ese aviso y es más angosto. */
  readonly tapaElLogo?: { readonly w: number; readonly h: number } | null;
}

/** Dónde cae en la pantalla el podio de alguien: el medio del borde de arriba y cuánto mide de ancho. */
export interface EnPantalla {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
}

export interface FiestaAbierta {
  /** Pinta la fiesta a los `tau` segundos del golpe. Con `false` ya no puede, y la pantalla sigue con sus cuadritos. */
  cuadro(tau: number, en: Encuadre): boolean;
  /** Los que ganaron en toda la noche, juntos en el podio. Su `tau` arranca de cero. */
  reunir(ganan: readonly QuienFesteja[]): void;
  /** El podio de cada quien en el último cuadro, en su orden. Con `alLlegar`, donde queda cuando la cámara ya llegó. */
  podios(alLlegar?: boolean): EnPantalla[];
  /** Dónde poner el lienzo cuando el estadio se cierre. `alCaer`, si la placa se pierde: con el movimiento apagado nadie más lo preguntaría. */
  alojar(caja: HTMLElement, alCaer?: () => void): void;
  /** Suelta el mundo y deja en su lugar el último cuadro, quieto: la pantalla que lo tenía sigue igual hasta que se va. */
  congelar(): void;
  /** Suelta el mundo y el contexto. */
  soltar(): void;
}

export interface MundoAnotado {
  /** Si la fiesta va a ser en este mundo. Puede dejar de serlo: la calidad baja en el medio del juego. */
  puede(): boolean;
  /**
   * Arma de antemano lo que es igual para todos. Se llama antes de que se juegue, con la lista entera, y no dice nada de quién gana.
   * `premios` lleva uno por cada quien que gana en este show, aunque sean iguales, y `null` si no tiene nombre. `juego`, el que se juega.
   */
  preparar(gente: readonly (Clave | null)[], premios: readonly (Dibujo | null)[], juego?: string): void;
  /** Desde el golpe, el mundo es de la fiesta. `juego`, el que se jugó, que puede no ser el elegido. `null` si este aparato no da para más. */
  abrir(ganan: readonly QuienFesteja[], juego: string): FiestaAbierta | null;
}

let anotado: MundoAnotado | null = null;
let abierta: FiestaAbierta | null = null;

/** El juego en 3D que está vivo, o `null` cuando se va. */
export const anotarMundo = (m: MundoAnotado | null): void => void (anotado = m);
export const mundoAnotado = (): MundoAnotado | null => anotado;

export const anotarFiesta = (f: FiestaAbierta | null): void => void (abierta = f);
export const fiestaAbierta = (): FiestaAbierta | null => abierta;
/** Antes de armar otro mundo: nunca hay dos contextos a la vez. Su pantalla puede seguir a la vista un momento, y no cambia. */
export const cerrarLaFiesta = (): void => abierta?.congelar();
