/**
 * El carretón (#626), Santa Cruz: va en el paseo y es la llegada de la ruleta y de todo juego sin lugar propio, la
 * llegada de siempre. Un carretón de costado con su yunta y su carretero, que lleva el sombrero de saó, frente a las
 * lomas, los motacúes y un pahuichi. En la llegada se cruza con otro carretón y los carreteros se saludan con el saó.
 *
 * Kempff: "Encontrarse en el camino con otro carretón era motivo suficiente para detenerse y saludar." Sin látigo (lo
 * guiaba la voz) y a la velocidad de todas las escenas.
 */

import "./carreton.css";
import { AROS, O, P, R, capa, caja, figura, svg, type Capa, type Trazo } from "../dibujo";
import { icono, pieza, piezaEnCuadros, type Escena } from "./kit";

/* ------------------------------------------------------------------ el fondo, el medio y el piso */

/** Un motacú: tronco fino y una corona de siete hojas largas en arco, como una fuente. */
function motacu(x: number, base: number, alto: number): Capa[] {
  const top = base - alto;
  const hojas: Trazo[] = (
    [
    [-5.2, 2.6],
    [-4.2, 0.2],
    [-2.6, -1.4],
    [0, -2.2],
    [2.6, -1.4],
    [4.2, 0.2],
    [5.2, 2.6],
    ] as const
  ).map(([dx, dy]) => P(x - 0.35, top + 0.2, x + dx * 0.5, top + dy * 0.6 - 0.9, x + dx, top + dy, x + dx * 0.5, top + dy * 0.6 - 0.2, x + 0.35, top + 0.5));
  return [
    ["madera", [R(x - 0.5, top, 1, alto)]],
    ["monte-2", hojas],
  ];
}

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) => {
    const lomas = [R(dx, 13.6, 48, 10.4), R(dx + 3, 12.8, 15, 1), R(dx + 6, 12.2, 8, 0.8), R(dx + 26, 13, 17, 0.8), R(dx + 30, 12.5, 8, 0.6)];
    const m1 = motacu(dx + 8, 13.4, 7.5);
    const m2 = motacu(dx + 41, 13.6, 6.5);
    // El pahuichi: la casita con techo de hojas de palma a dos aguas, pared de adobe y puerta de madera.
    const casa: Capa[] = [
      ["adobe", [R(dx + 23, 11.2, 5.2, 2.8)]],
      ["paja", [P(dx + 22, 11.6, dx + 25.6, 8.6, dx + 29.2, 11.6), R(dx + 22.4, 11.2, 6.4, 0.6)]],
      ["madera", [R(dx + 25, 12, 1.3, 2), R(dx + 23.4, 10.4, 4.4, 0.25), R(dx + 24.3, 9.6, 2.6, 0.25)]],
    ];
    return figura([["monte", lomas], ...m1, ...m2, ...casa]);
  });

const medio = (): string =>
  capa("v-medio", 24, 2, (dx) =>
    figura([
      ["arena", [R(dx + 1, 19.8, 7, 1.4), R(dx + 2.5, 19.2, 3.5, 0.7), R(dx + 15, 20.2, 5, 1)]],
      ["monte-2", [R(dx + 10, 18.4, 3.6, 2.8), R(dx + 10.8, 17.6, 2, 0.9), R(dx + 20.5, 19.4, 2.4, 1.8)]],
    ]),
  );

const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) =>
      figura([
        ["arena", [R(dx, 21, 12, 3)]],
        ["adobe", [R(dx + 1, 22.4, 2.6, 0.5), R(dx + 7.2, 23.2, 3.2, 0.5), R(dx + 5, 21.8, 1.2, 0.4)]],
      ]) +
      // Las dos huellas de rueda, al 30 %, y el borde de arriba.
      `<path class="f-ink v-huella" d="${R(dx, 21.7, 12, 0.35)}${R(dx, 22.9, 12, 0.35)}"/><path class="v-linea" d="M${dx} 21H${dx + 12}"/>`,
    false,
  );

/* ------------------------------------------------------------------ el carretón */

/** Un buey de costado mirando a la derecha, con su joroba y los cuernos cortos hacia arriba. `abiertas`: el paso. */
function buey(x: number, y: number, tono: string, abiertas: boolean): Capa[] {
  const patas = abiertas ? [x + 0.8, x + 2.4, x + 4.9, x + 6.3] : [x + 1.5, x + 1.9, x + 5.5, x + 5.9];
  return [
    [
      tono,
      [
        R(x + 0.5, y + 1.7, 6.4, 3),
        R(x + 4.9, y + 1.1, 1.6, 0.8),
        R(x + 6.4, y + 1.9, 1.3, 2.1),
        R(x + 7.1, y + 2.5, 1.7, 2),
        ...patas.map((px) => R(px, y + 4.4, 0.9, 2.3)),
      ],
    ],
    // La cola, los cascos y los cuernos.
    ["madera", [R(x + 0.1, y + 2, 0.45, 2.8), ...patas.map((px) => R(px, y + 6.4, 0.9, 0.6)), P(x + 7.25, y + 2.6, x + 7.5, y + 1.4, x + 8.1, y + 0.95, x + 7.95, y + 1.5, x + 7.85, y + 2.55)]],
  ];
}

/** La rueda: madera, ocho rayos gruesos y el cubo crema. La caja HTML que la lleva es la que gira. */
function rueda(cx: number, cy: number, r: number): string {
  const rayos: Trazo[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const w = 0.4;
    const l = r - 0.4;
    rayos.push(P(cx - s * w, cy + c * w, cx + c * l - s * w, cy + s * l + c * w, cx + c * l + s * w, cy + s * l - c * w, cx + s * w, cy - c * w));
  }
  // El aro con su hueco: el círculo de adentro va al revés.
  const hueco = `M${cx - r + 0.9} ${cy}a${r - 0.9} ${r - 0.9} 0 1 0 ${2 * (r - 0.9)} 0a${r - 0.9} ${r - 0.9} 0 1 0 ${-2 * (r - 0.9)} 0z`;
  return figura(
    [
      ["madera", [O(cx, cy, r) + hueco, ...rayos]],
      ["luz", [O(cx, cy, 1.1)]],
    ],
    { frente: true },
  );
}

/** El carretero: una figura de bloques de cuerpo entero, sin cara, de camisa crema y pantalón remangado. */
function carretero(x: number, y: number, abiertas: boolean): Capa[] {
  const [a, b] = abiertas ? [x + 0.7, x + 2.5] : [x + 1.3, x + 1.9];
  return [
    ["luz", [R(x + 1.2, y + 1.3, 1.6, 1.7), R(x + 0.9, y + 3, 2.3, 3.2), R(abiertas ? x + 0.2 : x + 0.5, y + 3.2, 0.7, 2.6), R(abiertas ? x + 3.3 : x + 3.1, y + 3.2, 0.7, 2.6), R(a + 0.05, y + 7.9, 0.75, 1.7), R(b + 0.05, y + 7.9, 0.75, 1.7)]],
    ["madera", [R(x + 1, y + 6.1, 2.1, 1.9), R(a, y + 9.5, 1.1, 0.5), R(b, y + 9.5, 1.1, 0.5)]],
  ];
}

/** El sombrero de saó: copa redondeada en escalones, ala plana mediana, dos franjas de tejido y la cinta magenta. */
function sao(x: number, y: number): Capa[] {
  return [
    ["paja", [R(x, y + 2.5, 6, 0.65), R(x + 1.4, y + 0.6, 3.2, 2), R(x + 1.9, y + 0.15, 2.2, 0.6)]],
    ["madera", [R(x + 1.4, y + 1.05, 3.2, 0.2), R(x + 0.35, y + 2.75, 5.3, 0.15)]],
    ["magenta", [R(x + 1.4, y + 1.85, 3.2, 0.6)]],
  ];
}

/** El carretón entero, mirando a la derecha. Lo usa el paso y, en espejo, el que viene en la llegada. */
function carreton(clase = ""): string {
  const caja0: Capa[] = [
    ["madera", [R(2.5, 10, 12.5, 5), P(14.5, 13.6, 25.6, 12.9, 25.6, 13.5, 14.5, 14.5)]],
    ["arena", [R(4.4, 7.6, 3.4, 2.6), R(4.8, 7.2, 2.6, 0.6), R(8.4, 8, 3.6, 2.2), R(8.8, 7.6, 2.8, 0.6)]],
    ["ink", [R(2.5, 11.6, 12.5, 0.3), R(2.5, 13.2, 12.5, 0.3)]],
  ];
  return (
    `<span class="v-p v-c-grupo${clase}" style="--x:0;--y:0;--w:30;--h:20;--ox:15;--oy:20">` +
    piezaEnCuadros("v-c-buey v-c-buey-2", 18.6, 12, 9.2, 7, [buey(18.6, 12, "adobe", false), buey(18.6, 12, "adobe", true)], { frente: true }, [25, 15]) +
    pieza("v-c-caja", 2, 6.8, 24, 9, caja0) +
    caja("v-c-rueda", 3.5, 11, 9, 9, svg(3.5, 11, 9, 9, rueda(8, 15.5, 4.5))) +
    piezaEnCuadros("v-c-buey v-c-buey-1", 17.8, 13, 9.2, 7, [buey(17.8, 13, "arena", true), buey(17.8, 13, "arena", false)], { frente: true }, [24, 16]) +
    pieza("v-c-yugo", 23.6, 12.2, 3.4, 1.4, [["madera", [R(23.7, 12.5, 3.1, 0.8)]]], { frente: true }, [25.2, 12.9]) +
    piezaEnCuadros("v-c-carretero", 14.6, 10, 4.2, 10, [carretero(14.6, 10, true), carretero(14.6, 10, false)]) +
    pieza("v-c-sao", 13.7, 8.6, 6, 3.3, sao(13.7, 8.6), { frente: true }, [16.7, 11.2]) +
    `<span class="v-polvo-rueda"><i></i><i></i><i></i></span>` +
    `</span>`
  );
}

const prota = (): string => carreton();

/** En la llegada entra otro carretón en espejo, frena a 6 filas, y detrás late un aro magenta. */
const llegada = (): string => caja("v-c-aro", 26.7, 4, 6, 6, AROS) + carreton(" v-c-otro");

/** El ícono: el saó de costado, en tinta con la cinta magenta. La rueda sola no va: girando se lee como ruleta. */
const iconoCarreton = (): string =>
  icono(
    "v-ico-sao",
    [-0.5, -0.5, 7, 4.4],
    `<path class="f-ink" d="${R(0, 2.5, 6, 0.65)}${R(1.4, 0.6, 3.2, 2)}${R(1.9, 0.15, 2.2, 0.6)}"/><path class="f-magenta" d="${R(1.4, 1.85, 3.2, 0.6)}"/>`,
  );

export const CARRETON: Escena = { ancla: 60, fondo, medio, prota, llegada, piso, icono: iconoCarreton };
