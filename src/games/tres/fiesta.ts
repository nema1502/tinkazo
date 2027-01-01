/**
 * La fiesta de quien ganó, en el mundo donde se jugó (#773): el contrato entre un juego en 3D y la fiesta.
 *
 * Del golpe se pasa a la fiesta sin ningún corte: el mundo del juego sigue ahí, la cámara viaja hasta quien ganó, que sube a la
 * tarima, se pone de oro y ataja su premio. La fiesta la hace una sola pieza para todos los juegos (`fiesta/`). **Un juego que no
 * dice nada ya la tiene**, con lo que hay por defecto. Lo que dice acá la hace suya: dónde se para, qué se ve atrás, qué recibe
 * quien gana en su historia, y la gente que ya estaba.
 *
 *   const vista: Vista3D<Entrada> & ConFiesta = { frame, pantallaDe, destruir, fiesta: (p) => ({ lugar: { x: 0, y: 0, z: 9, giro: 0, alto: 2.2 } }) };
 *
 * Solo tipos y números: este archivo no trae three.js ni toca la página.
 */
import type { Object3D } from "three";
import type { Vestuario } from "./gente/a-medida";

/** Un lugar para una persona, en las unidades del mundo de la escena. */
export interface LugarDeFiesta {
  readonly x: number;
  /** Donde pisa. */
  readonly y: number;
  readonly z: number;
  /** Hacia dónde mira, en radianes: 0 es hacia +z. La cámara se para enfrente, así que esto elige también qué se ve atrás. */
  readonly giro: number;
  /** Cuánto mide de los pies a la coronilla, sin el gorro. */
  readonly alto: number;
  /**
   * Si entre ese lugar y la tarima hay algo del mundo, como la mesa del sapo: cuánto se despega del piso para pasarle por arriba. Va
   * de un solo salto. Sin decirlo, corre derecho y salta al llegar.
   */
  readonly salta?: number;
}

export interface PedidoDeFiesta {
  /** Quiénes ganaron, por su puesto en la lista del juego, del primer lugar al último. */
  readonly ganadores: readonly number[];
  /** La pantalla está parada, como un celular. */
  readonly retrato: boolean;
  /** Atrás de quien ganó va la pancarta de una marca (`fiesta/pancarta.ts`): lo que flota arriba de su cabeza la taparía. */
  readonly pancarta?: true;
}

/** Qué cae en la fiesta: nada, el papel picado o lo que pinta cada mundo. */
export type LoQueCae = "nada" | "mistura" | ((tau: number) => void);

/** Lo que recibe quien gana en la historia de ese juego: la pluma, la corona de lana, la argolla, la flor. */
export interface ObsequioDeFiesta {
  /** En las unidades del muñeco (`ALTO`, 56) y con el cero por donde se agarra, como todo lo que se le da a `sostener`. */
  readonly cosa: Object3D;
  /**
   * En la cabeza es lo que mejor se ve, porque las dos manos levantan el premio. En la mano hábil también va, si no mide más de
   * 14: cuando cae el premio lo deja a sus pies, a la vista, y sin premio lo sigue teniendo.
   */
  readonly donde: "cabeza" | "habil";
  /** Ya lo tenía en el golpe. Sin decirlo, le llega con el salto a la tarima. */
  readonly yaLoTiene?: boolean;
  /** Con el premio se apaga en su mano y no queda en el piso: para lo que a sus pies no se entendería. Sin premio lo sigue teniendo. */
  readonly seVa?: boolean;
}

/** La gente que el juego ya tiene en su escena. Sigue ahí y festeja: con esto la fiesta no arma otra. */
export interface GenteDelMundo {
  /** Dónde está esa persona ahora: de ahí sale quien ganó. `null` si no está en la escena. */
  donde(persona: number): LugarDeFiesta | null;
  /** Se le pide una vez por cada quien ganó: el juego deja de dibujarlo, porque desde acá lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Si en el golpe esa persona ya estaba de oro: sigue de oro mientras corre a su podio, y no vuelve a su ropa por un segundo. */
  yaDeOro?(persona: number): boolean;
}

export interface MundoDeFiesta {
  /** Donde va la tarima. Que alrededor haya lugar libre: unas tres veces `alto` a cada lado y dos hacia adelante. */
  readonly lugar: LugarDeFiesta;
  /** Cuánto lugar libre hay a lo ancho, para el podio y la gente. Sin decirlo, siete veces `alto`. */
  readonly ancho?: number;
  /** Desde qué altura mira la cámara, en radianes. Sin decirlo, 0,16: casi a la altura de los ojos, con el cielo atrás. */
  readonly elevacion?: number;
  /**
   * Para un juego con su gente, que se queda donde está: con una sola persona que gana, la cámara elige entre esa altura y otras la que deja
   * más caras a la vista. Quien ganó y su premio quedan justo delante. No sirve si entre la tarima y la gente hay algo alto, como la mesa del
   * Sapo: desde arriba, lo que está en ella queda encima de la cabeza de quien ganó.
   */
  readonly buscaLaAltura?: boolean;
  /** Cuánto gira la cámara a cada lado en su vuelta lenta, en radianes. Sin decirlo, 0,22. Con cero se queda quieta. */
  readonly vuelta?: number;
  /** Quien gana se para en algo del mundo (una flor, una roca) y no en la tarima. */
  readonly sinTarima?: boolean;
  /**
   * Cuántos segundos después del golpe empieza a subir la tarima, con sus focos. Sin decirlo, enseguida. Es para el mundo donde la
   * cámara del juego está justo ahí y la tarima taparía todo. Hasta 0,3: tiene que estar arriba cuando salta la primera persona.
   */
  readonly esperaLaTarima?: number;
  /**
   * Lo suyo para el ganador `k`, contando desde cero. `persona`, su puesto en la lista del juego, es para lo que es de cada quien: al
   * juntar a los de todos los premios no son los que ganaron acá. Quien ya no está en la lista llega con -1.
   */
  obsequio?(k: number, persona?: number): ObsequioDeFiesta | null;
  readonly gente?: GenteDelMundo;
  /**
   * Dónde quedó cada quien en el podio, en las unidades del muñeco. Se avisa cada vez que se arma: en el golpe, al girar la pantalla y al
   * juntar a los de todos los premios, que pueden ser más que los de este juego.
   */
  alArmarPodio?(podios: readonly { readonly x: number; readonly z: number }[]): void;
  /** Si la pancarta de la marca entró en esta pantalla o no: hasta que se sabe, vale lo que dijo el pedido (`PedidoDeFiesta.pancarta`). */
  conPancarta?(si: boolean): void;
  /**
   * Lo que cae del cielo en la fiesta. Sin decirlo, nada: el papel picado (`"mistura"`) es solo de la piñata. Una función pinta lo
   * propio del mundo (la lluvia, el algodón, las luciérnagas) con los segundos desde el golpe: a la misma hora, lo mismo, y sigue
   * cuando el juego ya terminó.
   */
  readonly cae?: LoQueCae;
  /** Sin los haces de colores del fondo: para el mundo que ya tiene su luz. */
  readonly sinHaces?: boolean;
  /**
   * El mundo de fiesta a los `tau` segundos del golpe: se prende la ciudad, sigue la lluvia, el árbol late. Se llama en cada cuadro
   * después de `frame`, sigue llamándose cuando el juego ya terminó, y a la misma hora pinta siempre lo mismo.
   */
  pintar?(tau: number): void;
}

/** Lo que suma a su vista un juego que quiere la fiesta a su manera. */
export interface ConFiesta {
  /** Con qué ropa va la gente en este juego: en la fiesta sigue con la misma. */
  readonly vestuario?: Vestuario | undefined;
  /** El juego pone su gente (`MundoDeFiesta.gente`). Se dice desde el principio, y así la fiesta no arma otra mientras se juega. */
  readonly conSuGente?: boolean;
  /**
   * Para un juego con su gente: si ganan varias personas a la vez, el podio y su escalón la tapan. Con esto cada quien sale de donde
   * estaba y va a las gradas de la fiesta, con la cara a la vista. Con una sola persona que gana, la gente sigue siendo la del juego.
   */
  readonly gradasConVarios?: boolean;
  /** Se llama una sola vez, en el golpe y nunca antes. Si tarda se nota: lo que haga falta se arma con el mundo, para todos igual. */
  fiesta?(p: PedidoDeFiesta): MundoDeFiesta | null;
}

/** Lo que mide quien ganó y todo lo que lo rodea si el mundo no lo dice. */
export const DE_FIESTA = { anchoEnAltos: 7, elevacion: 0.16, vuelta: 0.22 } as const;
