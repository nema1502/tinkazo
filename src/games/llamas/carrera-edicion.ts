import type { Container } from "pixi.js";
import type { Group, Object3D, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { LoAparte } from "../tres/armado";
import type { Ajustes3D } from "../tres/calidad";
import type { MundoDeFiesta } from "../tres/fiesta";
import type { Vestuario } from "../tres/gente/a-medida";
import type { Cajas, Campo3D, Guarda, OpcionesCampo } from "./carrera-3d-altiplano";
import type { ArcoDeFiesta } from "./carrera-3d-fiesta";
import type { RigLlama } from "./carrera-3d-llama";
import type { Geometria3D } from "./carrera-3d-mapa";
import type { ColoresDeEfectos } from "./carrera-3d-obstaculos";
import type { LuzCarrera } from "./carrera-luz";
import type { Textos } from "../pixi/kit";
import type { Andar } from "./llama-marcha";

/**
 * Una edición de la carrera: la misma carrera en otro lugar y a otra hora. Dice de qué color es la luz, qué hay alrededor, cómo va vestida la gente
 * y con qué se festeja. No sabe nada del plan, de los tiempos, de los obstáculos ni de la cámara: para la misma ronda cuenta la misma carrera.
 *
 * Solo tipos: cada edición es un módulo aparte, que baja recién cuando se la juega. Cómo se suma una está en `docs/juegos.md`.
 */
export interface Edicion {
  readonly luz: LuzCarrera;
  /** Lo que el relator dice distinto, en los dos idiomas: el nombre de un tramo que en ese lugar no existe. */
  readonly textos?: Textos;
  /** Con qué ropa va la gente. La cara, el pelo y los lentes de cada quien no cambian. */
  readonly vestuario?: Vestuario;
  /** El lugar en 3D. */
  mundo3D(c: ContextoDeEdicion): MundoDeEdicion;
  /** El lugar en dos dimensiones, encima del suelo y del cielo de la carrera. */
  mundo2D?(capas: { cielo: Container; mundo: Container; suelo: Container }): Fondo2D;
}

/** Lo que una edición usa de la vista. */
export interface ContextoDeEdicion {
  readonly escena: Scene;
  readonly camara: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  /** Lo que vive tanto como la vista. */
  readonly guarda: Guarda;
  readonly ajustes: () => Ajustes3D;
  /** Quien pidió menos movimiento: nada se mece ni titila. */
  readonly quieto: boolean;
  /** El color de cada persona. */
  readonly color: (persona: number) => number;
}

/** Una llama en este cuadro, con lo que la edición necesita para ponerle lo suyo. */
export interface LlamaEnElCuadro {
  readonly persona: number;
  readonly rig: RigLlama;
  readonly andar: Andar;
  /** Lo rápido que va, y cuánto miden una unidad de su dibujo y una zancada en el mundo. */
  readonly velocidad: number;
  readonly escala: number;
  readonly pisa: number;
  /** Se queda en el camino. */
  readonly echada: boolean;
}

export interface Horizonte {
  /** A qué altura de la pantalla (de -1 a 1) se juntan el piso y el cielo. */
  readonly base: number;
  readonly giro: number;
  /** Cuánto va de la carrera. */
  readonly avance: number;
}

export interface CuadroDeEdicion {
  /** Las piezas de todas las llamas, una malla por pieza. */
  readonly tropilla: Object3D;
  /** La hora del juego, quieta si se pidió menos movimiento. */
  readonly t: number;
  /** Cuándo largan. */
  readonly hora: number;
  readonly llamas: readonly LlamaEnElCuadro[];
  /** Hacia dónde mira la cámara como está ahora. Se vuelve a pedir si alguien la mueve justo antes de dibujar, como el video. */
  horizonte(): Horizonte;
  /** El dibujo está congelado en la foto de llegada. */
  readonly foto: boolean;
  /** Dónde está la boca de quien monta, o null si no se lo ve. */
  boca(persona: number): { x: number; y: number; z: number; alto: number } | null;
}

export interface MundoDeEdicion {
  /** Arma lo fijo: el piso y lo que hay detrás de la pista. Se llama otra vez si cambia el tamaño de la pantalla. */
  armar(fijo: Group, b: Guarda, g: Geometria3D, o: OpcionesCampo): Campo3D;
  /** El arco de la meta. Los postes y el travesaño los mueve la vista. */
  arco(fijo: Group, b: Guarda, x: number, largo: number): ArcoDeFiesta;
  /** Pinta las rayas del camino, la de la largada y la de la meta, ya puestas en su lugar. */
  pintarCal(rayas: Cajas, fijo: Group, b: Guarda): void;
  /** De qué color va lo que la vista arma igual en todas: las rayas del camino (`meta`, las que van de lado a lado), los andenes y sus piedras. */
  readonly colores: { cal: number; meta: number; tierra: readonly number[]; piedra: number; madera: number; efectos: ColoresDeEfectos };
  /** Cuánta luz le llega a quien monta, y desde dónde, en las medidas de su llama. */
  readonly farol?: { readonly fuerza: number; readonly x: number; readonly y: number; readonly sentado: number };
  /** Pone cada cosa donde va, con la cámara ya en su lugar. No dibuja nada: con el título arriba la placa todavía puede estar armando. */
  cuadro(e: CuadroDeEdicion): void;
  /** Justo antes de cada dibujo de la escena: lo que se dibuja aparte, como el espejo del agua. */
  reflejar(): void;
  /** Lo que la placa hace una sola vez para lo que se dibuja aparte, repartido detrás del título (`tres/armado.ts`). */
  readonly aparte: LoAparte;
  /** Lo que la edición le suma a la fiesta de quien ganó. */
  fiesta(lugar: () => MundoDeFiesta["lugar"]): Partial<MundoDeFiesta>;
  /** Cambió la calidad en el medio del show. */
  alCambiarNivel(): void;
  soltar(): void;
}

export interface Fondo2D {
  armar(o: { w: number; h: number; u: number; metaX: number; pie: number }): void;
  cuadro(t: number, camX: number): void;
  apagar(): void;
  prender(): void;
}

/** Lo que se ve pero no se refleja va en esta capa: la cámara del espejo no la mira. */
export const SIN_REFLEJO = 1;
export const sinReflejo = <T extends Object3D>(o: T): T => {
  o.traverse((x) => x.layers.set(SIN_REFLEJO));
  return o;
};
