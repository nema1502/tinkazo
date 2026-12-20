/**
 * Las parabas azules del pantanal cruceño (#626), la pareja que trae cada postal. De perfil y en el morado de la marca
 * (la paleta no tiene azul, y la paraba azul es azul violácea), con el borde de tinta como la viajera, el pico grande y
 * curvo en #191919 en los dos temas, y el anillo amarillo del ojo y la franja amarilla del pico, que son finos.
 *
 * Aletean en dos cuadros cada 0,12 s y cruzan de izquierda a derecha en 0,9 s haciendo un arco: salen de detrás de la
 * viajera y se van adelante. Nunca se posan ni se quedan.
 */

import { O, P, R, dosCuadros, figura } from "./dibujo";

const CUERPO = [
  // La cola larga en punta.
  P(0, 2.1, 2.9, 1.5, 3, 2.5),
  // El cuerpo y la cabeza en escalones.
  R(2.6, 1.3, 3.1, 1.5),
  R(3.2, 1.05, 2.2, 1.9),
  R(5.2, 0.8, 1.5, 1.6),
];
const PICO = [P(6.6, 0.9, 7.5, 1.25, 7.55, 1.9, 7.05, 2.3, 6.6, 2.1)];
const ALA_ARRIBA = P(3.3, 1.5, 5.1, 1.5, 4.4, -0.75, 3.1, -0.3);
const ALA_ABAJO = P(3.3, 2.4, 5.1, 2.4, 4.6, 4.3, 3.3, 3.9);

const una = (ala: string): string =>
  figura(
    [
      ["purple", [...CUERPO, ala]],
      ["condor", PICO],
    ],
    { borde: true },
  ) +
  // El anillo del ojo y la franja de la base del pico: amarillos, chicos y finos.
  `<path class="f-yellow v-fino" d="${O(6.05, 1.35, 0.3)}${R(6.45, 0.95, 0.2, 1.05)}"/>`;

const VB = [-1, -1.8, 9.6, 7.2] as const;

/** Las dos parabas, cada una en su tira de dos cuadros. La segunda va un poco detrás y una fila más abajo. */
export function parabas(): string {
  const ave = (clase: string, y: number): string => dosCuadros(`v-paraba ${clase}`, 0, y, 9.6, 7.2, VB, una(ALA_ARRIBA), una(ALA_ABAJO));
  return `<span class="v-parabas"><span class="v-vuelo">${ave("v-paraba-1", 0)}</span><span class="v-vuelo v-vuelo-2">${ave("v-paraba-2", 1)}</span></span>`;
}
