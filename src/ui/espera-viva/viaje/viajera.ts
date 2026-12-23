/**
 * La viajera del viaje (#626): la llama del logo, en magenta, con su borde y su sombra dura, sin cara ni ropa y mirando a
 * la derecha.
 *
 * Trota en dos cuadros quietos que se turnan cada 0,18 s, en una tira que salta con `steps()` dentro de una ventana
 * recortada: nada se mueve adentro del SVG. En la llegada se planta y saluda, también en dos cuadros (la pata arriba y la
 * pata abajo). Nunca festeja: el papel picado es de quien gana.
 */

import { P, caja, figura, svg, type Trazo } from "./dibujo";

/** Un rectángulo de la grilla del logo girado `g` grados sobre (cx, cy). */
function girado(x: number, y: number, w: number, h: number, g: number, cx: number, cy: number): Trazo {
  const a = (g * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts = (
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ] as const
  ).flatMap(([px, py]) => [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c]);
  return P(...pts);
}

/** El lugar que ocupa la llama en la grilla del logo, con el aire del salto. El piso está en 24. */
const CAJA = { x: -6, y: -11, ancho: 37, alto: 37 } as const;

/** El cuerpo de la llama sin las patas: cola, cuerpo, cuello, cabeza y oreja, como en el logo. */
const CUERPO: Trazo[] = [girado(0, 9, 3, 4, -30, 3, 11), girado(2, 11, 16, 7, 0, 0, 0), girado(15, 2, 4, 11, 0, 0, 0), girado(14, -1, 8, 4, 0, 0, 0), girado(20, -3, 2, 3, 0, 0, 0)];

/** Una pata del logo girada sobre su punta de arriba. */
const pata = (x: number, g: number): Trazo => girado(x, 16, 2.5, 8, g, x + 1.25, 18);

/** Un cuadro de la llama: el cuerpo y las patas. Adelante lleva la sombra, el halo y el borde; en el botón, solo el borde. */
const cuadro = (patas: Trazo[], frente = true): string => figura([["magenta", [...CUERPO, ...patas]]], frente ? { frente: true } : { borde: true });

const PATAS_TROTE: readonly [Trazo[], Trazo[]] = [
  [pata(3, 26), pata(8, -18), pata(12.5, 22), pata(16, -26)],
  [pata(3, -14), pata(8, 20), pata(12.5, -20), pata(16, 14)],
];
const PATAS_PARADA: Trazo[] = [pata(3, 0), pata(8, 0), pata(12.5, 0), pata(16, 0)];

/** Los dos cuadros del trote: las patas de a pares, abiertas y cerradas. */
export const trote = (frente = true): readonly [string, string] => [cuadro(PATAS_TROTE[0], frente), cuadro(PATAS_TROTE[1], frente)];

/** Los dos cuadros del saludo: la pata de adelante arriba y un poco más abajo. */
export const SALUDO: readonly [string, string] = [
  cuadro([pata(3, 0), pata(8, 0), pata(12.5, 0), girado(16, 16.5, 2.5, 6.5, -135, 17.25, 16.5)]),
  cuadro([pata(3, 0), pata(8, 0), pata(12.5, 0), girado(16, 16.5, 2.5, 6.5, -100, 17.25, 16.5)]),
];

/** De pie y quieta, para la postal quieta y el botón en Ya casi. */
export const parada = (frente = true): string => cuadro(PATAS_PARADA, frente);

/** La caja de la llama en la grilla del logo, para un `viewBox`. */
export const VB_LLAMA = [CAJA.x, CAJA.y, CAJA.ancho, CAJA.alto] as const;

const VB = VB_LLAMA;
/** La caja de la llama mide 37 unidades: la llama, de la oreja a las patas, 27. Con 12 filas de alto, la caja mide esto. */
export const LADO = (CAJA.ancho * 12) / 27;
/** Dónde quedan las patas dentro de la caja (y = 24 en la grilla del logo). */
const PATAS = (24 - CAJA.y) / CAJA.alto;

/**
 * La viajera entera, ubicada en filas desde su punto de apoyo: la ventana del trote, la del saludo, la parada, su sombra
 * y tres motas de polvo crema que quedan atrás.
 */
export function viajera(): string {
  const arriba = -LADO * PATAS;
  const izq = -LADO / 2;
  const ventana = (clase: string, a: string, b: string): string => {
    const tira = svg(VB[0], VB[1], VB[2] * 2, VB[3], a + `<g transform="translate(${VB[2]} 0)">${b}</g>`);
    return caja(`v-tira ${clase}`, izq, arriba, LADO, LADO, `<span class="v-cuadros">${tira}</span>`);
  };
  return (
    `<span class="v-viajera">` +
    `<span class="v-v-sombra"></span>` +
    `<span class="v-polvo"><i></i><i></i><i></i></span>` +
    `<span class="v-v-cuerpo">` +
    ventana("v-trote", ...trote()) +
    ventana("v-saluda", SALUDO[0], SALUDO[1]) +
    caja("v-parada", izq, arriba, LADO, LADO, svg(VB[0], VB[1], VB[2], VB[3], parada())) +
    `</span></span>`
  );
}
