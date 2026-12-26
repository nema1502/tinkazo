import type { Container } from "pixi.js";
import type { EnLaFila } from "../vineta/fila";
import { crearFila, type PiezasDeFila } from "../vineta/fila-vista";
import type { LugarDeVineta } from "../vineta/lugar";
import type { Vineta } from "../vineta/reglas";
import type { MarcoVivo } from "../vineta/tipos";
import { crearVineta, type PiezasDeVineta } from "../vineta/vista";

/**
 * Lo que se ve de quien se queda en el camino: la viñeta y la fila del picnic (`src/games/vineta/`), encima de la escena de la carrera y sin tocarla.
 * Las horas, en segundos de reloj.
 */
export interface LugarSalidas {
  w: number;
  h: number;
  /** Dónde va la viñeta. Null si en esta pantalla no entra. */
  vineta: LugarDeVineta | null;
  /** El rincón de la fila: dónde empieza, hasta dónde llega y cuánto mide de alto. */
  fila: { x0: number; x1: number; y: number; alto: number };
}

export interface Salidas {
  medir(l: LugarSalidas): void;
  /** Si hay una viñeta a la vista a esa hora, también mientras se va. En una pantalla donde no entra, nunca. */
  vineta(reloj: number): boolean;
  /** Qué tiene que dibujar el 3D adentro del marco en este cuadro. */
  marcos(reloj: number): MarcoVivo[];
  /** `vivas`: qué marcos dibujó el 3D. `donde`: la cabeza de alguien en la pantalla, si se la ve. `fila`: cuánto se ve la fila, de 0 a 1. */
  cuadro(reloj: number, vivas: ReadonlySet<string>, donde: (persona: number) => { x: number; y: number } | null, fila: number): void;
  /** Lo que ocupan, para que ningún nombre quede debajo ni pegado a una cara de la fila, donde se leería como el suyo. */
  cajas(): { clave: string; x0: number; y0: number; x1: number; y1: number }[];
}

/** `encima`: la capa de las caras que van en el aire, arriba de la tarjeta de nombres, que está entre las llamas y la fila. */
export function crearSalidas(padre: Container, encima: Container, vinetas: readonly Vineta[], enFila: readonly EnLaFila[], S: PiezasDeVineta & PiezasDeFila): Salidas {
  // Las que ya llegaron, detrás de la viñeta. Las que van en el aire, adelante: si no, la siguiente les tapaba la salida.
  const fila = crearFila(padre, encima, enFila, S), vineta = crearVineta(padre, vinetas, S);
  return {
    medir(l) {
      vineta.medir(l.vineta, l);
      fila.medir(l.fila);
    },
    vineta: (reloj) => vineta.en(reloj) !== null,
    marcos: (reloj) => vineta.marcos(reloj),
    cuadro(reloj, vivas, donde, cuantoFila) {
      vineta.cuadro(reloj, vivas, donde);
      fila.cuadro(reloj, (e) => (e.sola ? vineta.sale(e.quien) : donde(e.quien)), cuantoFila);
    },
    cajas() {
      const v = vineta.caja(), f = fila.caja();
      return [...(v ? [{ clave: "vineta", ...v }] : []), ...(f ? [{ clave: "fila", ...f }] : [])];
    },
  };
}
