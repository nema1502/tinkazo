import type { Caja3D } from "../tres/caja";
import type { Pantalla3D } from "../tres/tipos";

/**
 * La largada de un juego: la escena 3D del show en reposo, con todos en su lugar de salida, para la vitrina de juegos (#626).
 *
 * Una largada no cuenta un sorteo. Nadie avanza, nada se detiene, no hay ganador ni uno distinto de los demás, y no recibe
 * nada del sorteo: solo cuántas personas hay y sus colores, en el orden de la lista. Lo que respira sale de la hora (`t`) y de
 * `hash` del lugar de cada figura, nunca de `Math.random`: con la misma hora sale el mismo cuadro. Viste la misma vista 3D del
 * show, con una cámara fija.
 */

/** La parte de la caja donde tienen que quedar las figuras: arriba del nombre y entre las flechas. En píxeles. */
export interface Zona {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OpcionesLargada {
  caja: Caja3D;
  tema: "claro" | "oscuro";
  /** Cuántas personas hay en la lista. 0 si todavía está vacía. */
  personas: number;
  /**
   * La lista, en su orden, para el juego que muestra la cara de cada persona. No dice nada del sorteo: es la misma que se ve en la
   * herramienta. Sin ella, o vacía, va gente de muestra.
   */
  nombres?: readonly string[];
  /** Los colores de la casa: el de la persona i es `colores[i % colores.length]`, como en el show. */
  colores: readonly number[];
  /** La temporada de los juegos (los gorros y las luces de la carrera), la misma que tendría el show de ahora. */
  navidad?: boolean;
}

export interface Largada {
  /** Cuántas figuras se dibujan. Si es menos que la lista, ninguna lleva nombre. */
  readonly figuras: number;
  /** Dibuja el cuadro de la hora `t` (en segundos) en una caja de `w` por `h`, con las figuras adentro de `zona`. */
  cuadro(t: number, w: number, h: number, zona: Zona): void;
  /**
   * Dónde se apoya el nombre de la figura `i`: arriba de su cabeza, en lo más alto que llega cuando se mueve en su lugar, porque
   * el nombre queda quieto. Null si las figuras no son personas.
   */
  cabeza(i: number): Pantalla3D | null;
  /** Dónde cayó la figura `i` aunque su nombre no entre, para el auditor. Sin decirlo, lo mismo que `cabeza`. */
  lugar?(i: number): Pantalla3D | null;
  /**
   * Cambió la lista y la escena es la misma: cambian las caras, sin rearmarla. Con los `nombres` como en las opciones. Sin decirlo, el
   * juego no dibuja a cada persona con la suya.
   */
  gente?(nombres: readonly string[]): void;
  /**
   * La escena se arma de a pedazos, para no congelar la página, y todavía le falta: hasta que está entera se ve la portada. Mientras, el
   * lienzo tiene lo del juego de antes. Sin decirlo, está entera desde el primer cuadro. Si no se pudo armar, lanza ese error: se suelta y
   * queda la portada.
   */
  falta?(): boolean;
  /**
   * A la hora `t` nadie está a mitad de un gesto (un salto, un parpadeo): así puede quedarse quieta la escena de un celular. Sin decirlo,
   * cualquier hora sirve.
   */
  enCalma?(t: number): boolean;
  /** Suelta la escena. El contexto queda para el juego que sigue. */
  soltar(): void;
}

/** Arma la largada, o devuelve null si el 3D no arranca. */
export type ArmarLargada = (o: OpcionesLargada) => Largada | null;

/** La gente de una lista ya hecha: cómo va vestida, y con qué soltarla. Lo hecho no se hace de nuevo mientras alguien lo tenga. */
export interface GenteLista {
  readonly viste: string;
  soltar(): void;
}

/** Lo que exporta cada archivo de esta carpeta. */
export interface ModuloLargada {
  largada: ArmarLargada;
  /** Lo pesado de armar, hecho antes en los ratos libres de la página. Mientras tanto queda la imagen. */
  antes?(nombres: readonly string[]): Promise<void>;
  /** El juego que viste a cada persona la hace antes de armar, de a poco y mientras `sigue`: así no frena la página. */
  preparar?(nombres: readonly string[], sigue: () => boolean): Promise<GenteLista>;
}

/** Con la lista vacía se ve una largada con esta gente, sin nombres. */
export const SIN_LISTA = 6;
/** Cuántas figuras se dibujan: todas las de la lista, hasta `tope`. */
export const cuantas = (personas: number, tope: number, vacia = SIN_LISTA): number => (personas < 2 ? vacia : Math.min(personas, tope));
