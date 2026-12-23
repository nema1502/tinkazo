/**
 * La cara nueva del show (#773): lo que el estadio de los juegos le pregunta a quien dibuja a las personas y a quien ganó.
 *
 * Los juegos no importan la pantalla: la pantalla se anota acá (`ponerCaraDelShow`, desde `src/ui/show/`) y el estadio la usa si
 * está. Sin la bandera nadie se anota y todo se dibuja como siempre. Nada de esto sabe quién gana hasta que el juego lo corona.
 */

import type { Clave } from "../personajes/clave";

/** Dónde estaba quien ganó en la pantalla cuando el juego dio el golpe, en píxeles de la página. */
export interface PuntoDelGolpe {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

export interface AlCoronar {
  /** Quiénes, como los escribe el juego, en el orden de los premios. */
  readonly nombres: readonly string[];
  /** Su puesto en la lista del show. */
  readonly personas: readonly number[];
  readonly desde: PuntoDelGolpe | null;
  /** Hace cuántos segundos reales cayó el golpe. Es más que cero si la pantalla se puso al día. */
  readonly hace: number;
}

export interface CaraDelShow {
  /** El personaje de una línea de la lista del show, para el juego que lo dibuja de cuerpo entero (`claves.ts`). Sin nada, si no la conoce. */
  clave?(nombre: string): Clave | null | undefined;
  /** La persona en un cuadrado transparente, para el rótulo. */
  figura(nombre: string, lado: number): HTMLCanvasElement | null;
  /** La persona sobre su color, para donde el juego dibuja su cara. Con `en`, en ese lienzo: quien pinta muchas usa uno solo. */
  retrato(nombre: string, lado: number, en?: HTMLCanvasElement): HTMLCanvasElement | null;
  /** La misma persona, como su muñeco, para el cartel de quien ganó. `null` si su retrato no estaba hecho antes de sortear. */
  muneco?(nombre: string, lado: number): HTMLCanvasElement | null;
  /** El mundo del juego ya está armado: se ve detrás del título mientras la sala lo lee. */
  mundoListo(): void;
  /** El juego empezó a correr. */
  arranca(): void;
  /**
   * Alguien ganó. Se llama una vez por show, en el cuadro en que antes salía el cartel. Devuelve si la escena de quien ganó quedó
   * a la vista: si no, el estadio muestra su cartel de siempre.
   */
  corona(g: AlCoronar): boolean;
  /** La escena de quien ganó ya tapa el juego: no hace falta seguir dibujándolo. */
  tapaElJuego(): boolean;
}

let puesta: CaraDelShow | null = null;

/** La cara que se anotó, o `null`: el estadio de siempre. Sin el mundo no va, aunque se haya anotado: sus estilos cuelgan de él. */
export const caraDelShow = (): CaraDelShow | null => (conMundo() ? puesta : null);

export function ponerCaraDelShow(cara: CaraDelShow | null): void {
  puesta = cara;
}

/** ¿La página va con la pantalla del mundo? La marca la pone `src/ui/mundo/bandera.ts` al arrancar. */
export const conMundo = (): boolean => typeof document !== "undefined" && document.body?.dataset?.mundo === "1";

/** El amarillo del show, que es solo de quien ganó. */
export const AMARILLO = 0xffc629;
/** Lo que se destaca antes de que alguien gane: el claro de la marca. */
export const CLARO = 0xf6efe2;
/** Lo que se resalta en un juego: amarillo como siempre o, con la cara nueva, claro. */
export const resalte = (): number => (conMundo() ? CLARO : AMARILLO);
/**
 * El mismo color para quien lo toma una vez y pinta con él todo el show. Se vuelve a mirar al armar cada show (`mirarElResalte`): el
 * mundo puede llegar o irse después de que bajaron los juegos.
 */
export let RESALTE: number = resalte();
export function mirarElResalte(): void {
  RESALTE = resalte();
}
