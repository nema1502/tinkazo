import type { Pase } from "../pixi/pinata-plan";
import type { EntradaBase, OpcionesVista, Vista3D } from "./tipos";

/**
 * Lo que el 2D de la piñata (`pixi/pinata.ts`) le pasa a su vista 3D en cada cuadro. Solo tipos: el archivo del juego
 * lo importa sin traer three.js.
 *
 * El patio y la piñata vienen en píxeles del mundo 2D y ya calculados. La gente y los dulces se ponen con las cuentas puras de
 * `pixi/pinata-ronda.ts`, a la hora del cuadro. El 3D no decide ni recalcula nada del sorteo, y **no recibe quién gana**: para quién es cada
 * estrella le llega recién cuando ya baja a sus manos.
 */

export type FasePinata = "hang" | "hits" | "break" | "crown";

/** Una luz de las que salen cuando la piñata se abre: una estrella, o el último dulce. */
export interface Luz3D {
  estrella: boolean;
  /** A qué hora llega a unas manos. */
  llega: number;
  /** A las de quién: −1 hasta que ya baja derecho hacia ellas. */
  para: number;
}

/** La gente y los dulces. */
export interface Ronda3D {
  /** La lista entera, en su orden, y el color del dulce de cada quien. */
  nombres: readonly string[];
  colores: readonly number[];
  /** Quien empieza pegando: alguien de la lista. Sale de los nombres y nunca del resultado. */
  pega: number;
  /**
   * Los pases del palo: a quien pegaba (`de`) le cayó su dulce con el palo de la hora `at`, y sigue `a`. Van todos desde el principio, para tener lista a esa
   * gente, y cada uno se ve recién a su hora. Salen de quiénes faltan y de sus nombres: tampoco dicen quién gana.
   */
  pases?: readonly Pase[];
  /**
   * A qué hora suelta un palo el dulce de cada quien. Se usa solo para no hacer entrar a alguien cuando le está por caer (`relevar`), y se mira solo ese ratito:
   * de quien no está, que son las últimas, no se dice nada.
   */
  caidas?: readonly { quien: number; at: number }[];
  /** Cuántas estrellas hay en la piñata: tantas como premios. */
  estrellas: number;
  /** A qué hora salió el dulce de cada quien, y a qué hora llega a sus manos. −1 si sigue adentro. */
  sale: readonly number[];
  llega: readonly number[];
  /** Quiénes faltan, por su puesto en la lista, cuando ya son las últimas personas: una más que las estrellas. */
  faltan: readonly number[] | null;
  /** Desde qué hora faltan solo esas. */
  desde: number;
  /** Quiénes corren al medio cuando la piñata se abre. */
  corren: readonly number[];
  /** Las luces de la rotura. Antes, ninguna. */
  luces: readonly Luz3D[];
  /** Cuántos segundos de verdad dura uno del juego: la mistura cae a la velocidad de siempre, en cualquier duración. */
  ritmo: number;
  /** El dulce que casi sale: de quién parece, y cuánto se asoma, de 0 a 1. */
  asoma: { quien: number; cuanto: number } | null;
  /** A quiénes les toca ahora, en orden, y cuánto los miran los demás, de 0 a 1. */
  miran?: readonly { id: number; cuanto: number }[];
}

export interface EntradaPinata extends EntradaBase {
  fase: FasePinata;
  /** Las medidas del patio del 2D, en píxeles. */
  mundo: {
    /** La y del piso. */
    piso: number;
    /** El radio de la olla. */
    R: number;
    /** La unidad de la pantalla (`S.u()`). */
    k: number;
    /** La escala de quien pega. */
    ks: number;
    /** El borde de arriba que dejan la cinta y el contador. */
    top: number;
    /** La y de la piñata colgada quieta, para la altura de las guirnaldas. */
    restY: number;
  };
  olla: {
    x: number;
    y: number;
    /** La inclinación que le pone el 2D (la del vaivén), en radianes, positiva hacia la derecha. */
    rot: number;
    /** El aplastón del palo: cuánto se ensancha y cuánto se achata. */
    escX: number;
    escY: number;
    /** `false` desde que se abre. */
    ver: boolean;
    /** Cuántos palos le pegaron: una rajadura cada uno. */
    grietas: number;
  };
  /** De dónde cuelga la cuerda (arriba de la pantalla). */
  cuerda: { x: number; y: number };
  chico: {
    /** Dónde cree quien pega que está la piñata, en x: la busca a tientas, y se para a un palo de ahí. */
    busca: number;
    /** Las vueltas que lleva dadas, en vueltas enteras (0 a 3): son de verdad, sobre su eje. */
    vueltas: number;
    /** El tambaleo del mareo, en radianes, y qué tan mareado está, de 0 a 1. */
    inclina: number;
    mareo: number;
    /** La fase del paso y cuánto camina, de 0 a 0,45. */
    paso: number;
    amp: number;
    /** El palo que está dando: por dónde va el gesto (0 a 1, pega en la mitad), cuánto hace que pegó (negativo si falta) y si le erra. */
    golpe: { avance: number; hace: number; erra: boolean } | null;
  };
  ronda: Ronda3D;
  /**
   * Los palos que pegaron hace menos de un segundo y medio, del más viejo al más nuevo: hace cuánto, dónde y con qué semilla vuela
   * el papel que sueltan. Sin decirlo, ninguno.
   */
  golpes?: readonly { edad: number; x: number; y: number; semilla: number }[];
  /** Segundos desde que se abre la piñata (negativo mientras cuelga entera). */
  rotura: number;
  /** Segundos desde que llega el cartel (negativo antes). */
  corona: number;
}

/** Una caja en la pantalla, en píxeles. */
export interface Caja { x: number; y: number; w: number; h: number }

/** Dónde se ve a una persona en la pantalla: el medio, lo de arriba de su cabeza y sus pies, y en qué fila está (0 la de adelante). */
export interface EnPantalla { x: number; arriba: number; pie: number; fila: number }

/**
 * La vista 3D de la piñata, con lo que el 2D necesita para los nombres y para el final: dónde está cada persona, y la caja de quien
 * ganó, con su estrella en alto, en píxeles de la pantalla.
 */
export interface VistaPinata3D extends Vista3D<EntradaPinata> {
  /** Dónde se ve a alguien en el último cuadro dibujado; null si no se lo ve. */
  dondeEsta(persona: number): EnPantalla | null;
  /** La caja de quien ganó tal como la dibujaría `frame(e)`, sin dibujar; null si todavía nadie tiene la estrella. */
  cajaParaDespejar(e: EntradaPinata): Caja | null;
  /** La misma caja en el último cuadro dibujado. */
  cajaDestacada(): Caja | null;
}

/** El montaje de la piñata en 3D: como `Montaje3D`, con la vista de arriba. */
export type MontajePinata3D = (lienzoPixi: HTMLCanvasElement, o: OpcionesVista) => VistaPinata3D | null;
