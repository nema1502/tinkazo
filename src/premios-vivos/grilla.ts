/**
 * Del texto de un dibujo a lo que se pinta: los cuadritos de cada color, los párpados y el borde. El SVG y el lienzo usan lo
 * mismo, así que la foto y el video muestran el mismo premio que la página.
 */

import { DIBUJOS, REVERSO, type Dibujo, type PALETA } from "./dibujos";

/** Los cuadritos de cada lado. */
export const LADO = 16;

/** Lo que se puede pintar: un dibujo, o la otra cara de la moneda. */
export type Pintable = Dibujo | "reverso";

/** Una fila seguida de cuadritos del mismo color. */
export type Tramo = readonly [x: number, y: number, ancho: number, letra: keyof typeof PALETA];

export interface Trazos {
  /** El dibujo entero, con los ojos abiertos. */
  readonly dibujo: readonly Tramo[];
  /** Lo que se pinta encima para cerrar los ojos: la mitad de arriba de cada uno, del color que tiene al lado. */
  readonly parpados: readonly Tramo[];
  /** El borde, en medios cuadritos que se cuentan desde un cuadrito antes del dibujo (el 0 es la columna o la fila -1). */
  readonly borde: readonly Tramo[];
}

/** Los renglones de un dibujo. */
export const renglones = (cual: Pintable): string[] => (cual === "reverso" ? REVERSO : DIBUJOS[cual]).trim().split("\n");

/** Junta los cuadritos seguidos de cada fila que tienen la misma letra. Los que dan un punto no se pintan. */
function tramos(lado: number, letra: (x: number, y: number) => string): Tramo[] {
  const salida: Tramo[] = [];
  for (let y = 0; y < lado; y++) {
    for (let x = 0, ancho = 1; x < lado; x += ancho, ancho = 1) {
      const c = letra(x, y);
      while (x + ancho < lado && letra(x + ancho, y) === c) ancho++;
      if (c !== ".") salida.push([x, y, ancho, c as Tramo[3]]);
    }
  }
  return salida;
}

const hechos = new Map<Pintable, Trazos>();

/** Los trazos de un dibujo. Se arman una vez: son unos cincuenta y no crecen. */
export function trazos(cual: Pintable): Trazos {
  const hay = hechos.get(cual);
  if (hay) return hay;
  const filas = renglones(cual), en = (x: number, y: number): string => filas[y]?.[x] ?? ".";
  // El afuera es lo que se alcanza desde la esquina sin cruzar el dibujo. Un agujero del medio, como el del asa de una taza, no
  // cuenta y queda sin borde.
  const N = LADO + 2, afuera = new Set<number>(), faltan = [[-1, -1]];
  for (let p = faltan.pop(); p; p = faltan.pop()) {
    const [x = 0, y = 0] = p, lugar = (y + 1) * N + x + 1;
    if (x < -1 || y < -1 || x > LADO || y > LADO || afuera.has(lugar) || en(x, y) !== ".") continue;
    afuera.add(lugar);
    faltan.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const adentro = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N && !afuera.has(y * N + x);
  const nuevo: Trazos = {
    dibujo: tramos(LADO, (x, y) => en(x, y).replace("e", "k")),
    parpados: tramos(LADO, (x, y) => (en(x, y) === "e" && en(x, y - 1) !== "e" ? en(x - 1, y) : ".")),
    // Cada medio cuadrito de afuera que toca el dibujo, también en las esquinas.
    borde: tramos(2 * N, (mx, my) => {
      const x = mx >> 1, y = my >> 1, dx = x + (mx % 2 ? 1 : -1), dy = y + (my % 2 ? 1 : -1);
      return !adentro(x, y) && (adentro(dx, y) || adentro(x, dy) || adentro(dx, dy)) ? "k" : ".";
    }),
  };
  hechos.set(cual, nuevo);
  return nuevo;
}
