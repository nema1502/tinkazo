/**
 * El patio del trompo (#626), Abancay, donde transcurre Los ríos profundos: va en el paseo y es la llegada del trompo.
 * Una pared de adobe con techo de teja, el patio empedrado, el ruedo de tiza y un solo trompo de madera que baila, con
 * las cinco franjas de la marca, así no es el de nadie. En la llegada salta, baja casi lentamente y canta.
 *
 * Arguedas: "El trompo dio su salto armonioso, bajó casi lentamente, cantando por todos sus ojos." Un solo trompo: varios
 * que chocan son la mecánica del juego. Nada se cae ni sale del ruedo.
 */

import "./patio.css";
import { AROS, O, P, R, capa, caja, figura, svg, type Capa, type Trazo } from "../dibujo";
import { icono, pieza, piezaEnCuadros, type Escena } from "./kit";

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) => {
    // Los bloques de adobe marcados, en hileras corridas.
    const juntas: Trazo[] = [];
    for (let fila = 0; fila < 5; fila++) {
      const y = 10 + fila * 2.2;
      juntas.push(R(dx, y, 48, 0.18));
      for (let x = (fila % 2) * 2; x < 48; x += 4) juntas.push(R(dx + x, y, 0.18, 2.2));
    }
    const tejas = Array.from({ length: 16 }, (_, i) => R(dx + i * 3 + 0.2, 7.4, 2.6, 0.7));
    return figura([
      ["adobe", [R(dx, 8.6, 48, 15.4)]],
      ["tierra", [R(dx, 8, 48, 0.9), ...tejas, ...juntas]],
      ["madera", [R(dx + 20, 12.6, 4.2, 8.4), R(dx + 35, 11.2, 3, 2.6)]],
    ]);
  });

/** La sombra plana de un árbol y un banco. */
const medio = (): string =>
  capa("v-medio", 24, 2, (dx) =>
    figura([
      ["sombra", [O(dx + 6, 17.5, 5, 3.4), O(dx + 9.5, 16, 3.4, 2.6)]],
      ["madera", [R(dx + 14, 18.2, 6, 0.8), R(dx + 14.6, 19, 0.7, 2), R(dx + 18.7, 19, 0.7, 2)]],
    ]),
  );

/** El empedrado: piedras redondas con juntas. */
const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) => {
      const piedras = [O(dx + 1.4, 22, 1.3, 0.8), O(dx + 4.2, 21.9, 1.4, 0.75), O(dx + 7.2, 22.1, 1.5, 0.85), O(dx + 10.3, 21.9, 1.4, 0.8), O(dx + 2.7, 23.5, 1.4, 0.7), O(dx + 5.8, 23.6, 1.5, 0.75), O(dx + 9, 23.5, 1.5, 0.7)];
      return figura([["roca-2", [R(dx, 21, 12, 3)]]]) + `<path class="v-junta-trazo v-fino" d="${piedras.join("")}"/><path class="v-linea" d="M${dx} 21H${dx + 12}"/>`;
    },
    false,
  );

/** Las cinco franjas de la marca, corridas una posición en cada cuadro: el trompo gira sin moverse nada adentro del SVG. */
const COLORES = ["magenta", "yellow", "teal", "orange", "purple"];
const CX = 15;
const BASE = 19.4;

/** El cuerpo del trompo: una pera dada vuelta en escalones, de 6 filas, con la púa abajo. */
function trompo(giro: number, abajo = BASE): Capa[] {
  const y = abajo - 6;
  const anchos = [3.2, 4.6, 5.2, 5, 4.2, 3, 1.8];
  const filas = anchos.map((w, i) => R(CX - w / 2, y + i * 0.72, w, 0.76));
  // Las franjas van por las filas del medio, recortadas al ancho de cada fila: sin recortes del SVG.
  const franjas: Capa[] = COLORES.map((c, k) => {
    const x0 = CX - 2.6 + ((k + giro) % 5) * 1.04;
    const trozos: Trazo[] = [];
    for (let i = 1; i <= 4; i++) {
      const w = anchos[i] ?? 0;
      const izq = Math.max(x0, CX - w / 2);
      const der = Math.min(x0 + 1.04, CX + w / 2);
      if (der > izq) trozos.push(R(izq, y + i * 0.72, der - izq, 0.76));
    }
    return [c, trozos];
  });
  return [
    ["madera", [...filas, P(CX - 0.6, y + 5.04, CX + 0.6, y + 5.04, CX, abajo + 0.5)]],
    ...franjas,
    ["madera", [R(CX - 1.2, y - 0.5, 2.4, 0.6)]],
  ];
}

const AGUJEROS = (y: number): Trazo[] => [O(CX - 1.4, y + 1.1, 0.22), O(CX, y + 1.1, 0.22), O(CX + 1.4, y + 1.1, 0.22)];

const prota = (): string =>
  // El ruedo de tiza, una elipse en el suelo con trazo crema.
  caja("v-r-ruedo", 7, 18.4, 16, 4, svg(7, 18.4, 16, 4, `<ellipse class="v-tiza" cx="15" cy="20.4" rx="7.6" ry="1.6"/><ellipse class="v-tiza v-r-luz" cx="15" cy="20.4" rx="6.4" ry="1.15"/>`)) +
  // Lo que baila va en una caja del tamaño del protagonista, con el punto de giro en la púa.
  `<span class="v-p v-r-baila" style="--x:0;--y:0;--w:30;--h:20;--ox:15;--oy:19.9">` +
  // Las dos rayas de giro, crema, que se prenden alternadas.
  `<span class="v-r-rayas">${svg(0, 0, 30, 20, `<path class="f-luz v-r-raya-a" d="${R(10.2, 15.2, 2, 0.35)}${R(17.8, 16.6, 2, 0.35)}"/><path class="f-luz v-r-raya-b" d="${R(10.4, 16.8, 1.6, 0.35)}${R(18, 14.8, 1.6, 0.35)}"/>`)}</span>` +
  piezaEnCuadros("v-r-trompo", 11, 12.6, 8, 7.6, [trompo(0), trompo(1), trompo(2)]) +
  pieza("v-r-ojos v-fino", 11, 12.6, 8, 7.6, [["ink", AGUJEROS(BASE - 6)]], {}) +
  `<span class="v-r-polvo"><i></i><i></i></span>` +
  `</span>`;

/**
 * En la llegada el trompo se aplasta, salta girando, baja casi lentamente y canta: tres aros crema. La cuerda quedó
 * afuera: dibujada en bloques se leía como un mazo, y un golpe no va.
 */
const llegada = (): string =>
  [0, 1, 2].map((i) => caja(`v-r-canto v-r-c${i}`, 11, 8.4, 8, 8, AROS)).join("");

/** El ícono: el trompo en tinta y magenta, que bambolea con la púa fija y, en Ya casi, salta y le sale un aro. */
const iconoPatio = (): string => {
  const cuerpo = [R(-1.6, -3, 3.2, 0.76), R(-2.3, -2.28, 4.6, 0.76), R(-2.6, -1.56, 5.2, 0.76), R(-2.5, -0.84, 5, 0.76), R(-2.1, -0.12, 4.2, 0.76), R(-1.5, 0.6, 3, 0.76), R(-0.9, 1.32, 1.8, 0.76), P(-0.6, 2, 0.6, 2, 0, 3)];
  return icono("v-ico-trompo", [-3.4, -4.2, 6.8, 7.6], figura([["ink", cuerpo], ["magenta", [R(-2.6, -1.56, 5.2, 0.6), R(-2.5, -0.5, 5, 0.4)]]], { borde: true }) + `<circle class="v-aro v-ico-aro" cx="0" cy="-0.6" r="3.4"/>`);
};

export const PATIO: Escena = { ancla: 64, fondo, medio, prota, llegada, piso, icono: iconoPatio };
