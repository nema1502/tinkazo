/**
 * El toborochi antes de florecer (#626), Santa Cruz: va en el paseo y es la llegada de El Toborochi. El árbol de panza
 * ancha y cuello corto, con las ramas que se abren como una mano y la copa llena de pimpollos que respiran. En la
 * llegada se entreabren todos a la vez: la flor abierta del todo queda para el juego, que empieza con Florece.
 *
 * El Deber: "Cada año, entre mayo y junio, Santa Cruz de la Sierra se transforma." La flor es rosada con base amarilla.
 * Nada se suelta ni cae: en el juego las flores que se lleva el viento son las que salen.
 */

import "./toborochi.css";
import { AROS, CHISPA, O, P, R, capa, caja, figura, svg, type Capa, type Trazo } from "../dibujo";
import { icono, pieza, type Escena } from "./kit";

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) =>
    figura([
      // La llanura: una franja de monte bajo y lejano sobre el horizonte, sin cerros.
      ["monte-2", [R(dx, 14, 48, 10), R(dx + 2, 13.2, 9, 0.9), R(dx + 13, 13.5, 7, 0.6), R(dx + 24, 13, 11, 1.1), R(dx + 38, 13.4, 8, 0.7)]],
      // Dos nubes planas.
      ["nieve", [R(dx + 6, 4, 7, 1.4), R(dx + 7.5, 3.2, 3.5, 0.9), R(dx + 30, 6.5, 6, 1.2), R(dx + 31, 5.8, 3, 0.8)]],
    ]),
  );

const medio = (): string =>
  capa("v-medio", 24, 2, (dx) =>
    figura([["monte-2", [P(dx + 2, 21, dx + 3, 18.6, dx + 3.6, 20, dx + 4.4, 18.2, dx + 5, 21), P(dx + 13, 21, dx + 13.8, 19.2, dx + 14.6, 21), P(dx + 18, 21, dx + 18.8, 18.8, dx + 19.4, 20.1, dx + 20, 19.4, dx + 20.6, 21)]]]),
  );

const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) =>
      figura([
        ["monte", [R(dx, 21, 12, 3)]],
        ["adobe", [R(dx, 22.7, 12, 1.3)]],
        ["monte-2", [R(dx + 2, 21.6, 1.6, 0.4), R(dx + 8, 22, 2, 0.4)]],
      ]) + `<path class="v-linea" d="M${dx} 21H${dx + 12}"/>`,
    false,
  );

/** Dónde van los 14 racimos de la copa, repartidos en tres grupos que respiran por turno. */
const RACIMOS: readonly (readonly [number, number])[] = [
  [7.2, 4.8], [9.6, 2.6], [12.2, 1.2], [15, 0.4], [17.8, 1.2], [20.4, 2.6], [22.8, 4.8],
  [8.8, 6.4], [11.4, 4.4], [13.6, 2.8], [16.4, 2.8], [18.6, 4.4], [21.2, 6.4], [15, 4.6],
];

/** Un pimpollo: una gota cerrada de dos filas. */
const gota = (cx: number, cy: number): Trazo => P(cx, cy - 1.05, cx + 0.7, cy - 0.1, cx + 0.5, cy + 0.75, cx - 0.5, cy + 0.75, cx - 0.7, cy - 0.1);

/** Los pimpollos de un racimo: dos o tres, según el racimo. */
const racimo = (cx: number, cy: number, i: number): Trazo[] => [gota(cx - 0.8, cy + 0.3), gota(cx + 0.8, cy + 0.2), ...(i % 2 ? [] : [gota(cx, cy - 0.8)])];

/** Una flor entreabierta: cinco pétalos cortos en magenta, con la base ancha en crema y el centro amarillo chico. */
function flor(cx: number, cy: number): { petalos: Trazo[]; base: Trazo[]; centro: Trazo } {
  const petalos: Trazo[] = [];
  const base: Trazo[] = [];
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const q = (r: number, t: number): [number, number] => [cx + c * r - s * t, cy + s * r + c * t];
    petalos.push(P(...q(0.3, -0.45), ...q(1.25, -0.4), ...q(1.45, 0), ...q(1.25, 0.4), ...q(0.3, 0.45)));
    base.push(P(...q(0.25, -0.4), ...q(0.65, -0.42), ...q(0.65, 0.42), ...q(0.25, 0.4)));
  }
  return { petalos, base, centro: O(cx, cy, 0.38) };
}

/** El tronco: la panza abajo, ancha y en escalones, el cuello corto y las cinco ramas que se abren como una mano. */
const TRONCO: Trazo[] = [
  R(11, 14, 8, 6),
  R(10.4, 15.4, 9.2, 4.6),
  R(11.8, 13, 6.4, 1.2),
  R(12.8, 12, 4.4, 1.2),
  R(13.6, 9.2, 2.8, 3),
  P(13.7, 10, 14.6, 9.6, 8.6, 5, 7.6, 5.8),
  P(14.1, 9.6, 14.9, 9.4, 11, 2.4, 10, 3),
  P(14.4, 9.6, 15.6, 9.6, 15.5, 1, 14.5, 1),
  P(15.1, 9.4, 15.9, 9.6, 20, 3, 19, 2.4),
  P(15.4, 9.6, 16.3, 10, 22.4, 5.8, 21.4, 5),
];

/** Las doce espinas, triangulitos de una fila. */
const ESPINAS: Trazo[] = (
  [
    [10.4, 16.2, -1], [10.4, 18.2, -1], [11, 14.6, -1], [19.6, 16, 1], [19.6, 18.4, 1], [19, 14.6, 1],
    [12.8, 12.6, -1], [17.2, 12.6, 1], [13.6, 10.6, -1], [16.4, 10.6, 1], [12.6, 17, -1], [17.4, 16.6, 1],
  ] as const
).map(([x, y, d]) => P(x, y - 0.35, x + d * 0.7, y, x, y + 0.35));

const grupo = (cual: number): Trazo[] => RACIMOS.flatMap(([x, y], i) => (i % 3 === cual ? racimo(x, y, i) : []));

/** Una capa de la copa: ocupa de la fila -2 a la 10, en las coordenadas del protagonista. */
const deLaCopa = (clase: string, capas: readonly Capa[]): string => caja(clase, 0, 0, 30, 12, svg(0, -2, 30, 12, figura(capas, { frente: true })), [15, 7]);

const prota = (): string =>
  pieza("v-t-arbol", 7, 0, 16, 20, [["tronco", TRONCO]], { frente: true }, [15, 20]) +
  // Las espinas son de menos de una fila: se esconden donde la franja es chica.
  pieza("v-t-espinas v-fino", 7, 8, 16, 12, [["madera", ESPINAS]], {}) +
  `<span class="v-p v-t-copa" style="--x:0;--y:-2;--w:30;--h:12;--ox:15;--oy:12">` +
  [0, 1, 2].map((g) => deLaCopa(`v-t-pimpollos v-t-g${g}`, [["pimpollo", grupo(g)]])).join("") +
  `</span>` +
  (
    [
      [5, 0.6],
      [21, 1.2],
      [9.6, -1.4],
      [18, -1.8],
    ] as const
  )
    .map(([x, y], i) => caja(`v-chispa v-t-ch${i}`, x, y, 1.5, 1.5, CHISPA))
    .join("");

/** En la llegada se entreabren todos a la vez, y un aro magenta rodea la copa. */
const llegada = (): string => {
  const flores = RACIMOS.map(([x, y]) => flor(x, y));
  return (
    caja("v-t-aro", 6, -6, 18, 18, AROS) +
    `<span class="v-p v-t-flores" style="--x:0;--y:-2;--w:30;--h:12;--ox:15;--oy:7">` +
    caja(
      "v-t-flores-dentro",
      0,
      0,
      30,
      12,
      svg(
        0,
        -2,
        30,
        12,
        figura(
          [
            ["pimpollo", flores.flatMap((f) => f.petalos)],
            ["luz", flores.flatMap((f) => f.base)],
            ["yellow", flores.map((f) => f.centro)],
          ],
          { frente: true },
        ),
      ),
    ) +
    `</span>`
  );
};

/** El ícono: un pimpollo de tinta y magenta que respira y, en Ya casi, se entreabre en cinco pétalos con la base en papel. */
const iconoToborochi = (): string => {
  const f = flor(0, 0);
  return icono(
    "v-ico-pimpollo",
    [-2.2, -2.2, 4.4, 4.4],
    `<g class="v-ico-cerrado" transform="scale(1.5)">${figura([["magenta", [gota(0, 0.2)]]], { borde: true })}</g>` +
      `<g class="v-ico-abierto">${figura([["magenta", f.petalos], ["paper", f.base], ["ink", [f.centro]]], { borde: true })}</g>`,
  );
};

export const TOBOROCHI: Escena = {
  ancla: 64,
  // El medio sol crema de la tardecita, en el horizonte a la derecha.
  cielo: () => `<span class="v-t-sol v-de-noche"></span>`,
  fondo,
  medio,
  prota,
  llegada,
  piso,
  icono: iconoToborochi,
};
