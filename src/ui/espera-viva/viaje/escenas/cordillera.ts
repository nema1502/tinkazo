/**
 * Los Andes y la salida (#626): va en el paseo y es la llegada de la carrera. La viajera trota por el camino de piedra,
 * con la pampa, la paja brava y la pirca, frente a cinco picos que no imitan ningún perfil conocido. El cóndor cruza alto
 * y lejos, de lado a lado, una vez por postal: nunca da vueltas sobre la viajera ni baja hacia ella.
 *
 * En la llegada pasa la ráfaga del altiplano y delante de la viajera se teje una franja de aguayo, sobre la que se planta.
 * Sin Illimani, sin apachetas ni ofrendas, sin meta ni bandera a cuadros, y una sola llama.
 */

import "./cordillera.css";
import { AROS, P, R, capa, figura, svg, type Trazo } from "../dibujo";
import { VB_LLAMA, parada, trote } from "../viajera";
import type { Escena } from "./kit";

/** Un pico en escalones: de la fila `cima` a la base, cada escalón más ancho. Devuelve el pico y su casquete. */
function pico(cx: number, cima: number, base: number): { roca: Trazo[]; nieve: Trazo[] } {
  const roca: Trazo[] = [];
  const nieve: Trazo[] = [];
  const paso = 1.3;
  let i = 0;
  for (let y = cima; y < base; y += paso, i++) {
    const w = 2.2 + i * 2.6;
    const t = R(cx - w / 2, y, w, base - y);
    roca.push(t);
    if (i < 2) nieve.push(R(cx - w / 2 + 0.2, y, w - 0.4, paso + 0.05));
  }
  return { roca, nieve };
}

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) => {
    // Cinco picos de alturas distintas, nunca tres cumbres seguidas: ninguno pasa de la fila 7, y el cóndor vuela por encima.
    const [a, b, c, d, e] = [pico(dx + 5, 10.2, 16), pico(dx + 14, 7.4, 16), pico(dx + 24, 11.4, 16), pico(dx + 33, 8.6, 16), pico(dx + 43, 10.8, 16)];
    return (
      figura([
        ["roca", [...a.roca, ...c.roca, ...e.roca]],
        ["roca-2", [...b.roca, ...d.roca]],
      ]) +
      // De día, casquetes de nieve en los dos más altos. De noche sin nieve, como en el juego.
      `<path class="f-nieve v-de-dia" d="${[...b.nieve, ...d.nieve].join("")}"/>`
    );
  });

/** La pampa con penachos de paja brava y un tramo de pirca cada 24 filas. */
const medio = (): string =>
  capa("v-medio", 24, 2, (dx) => {
    const paja = [1, 5.5, 9, 20.5].map((x) => P(dx + x, 19.4, dx + x + 0.6, 16.8, dx + x + 1.1, 18.2, dx + x + 1.7, 16.4, dx + x + 2.2, 18.4, dx + x + 2.8, 17.2, dx + x + 3.1, 19.4));
    const piedras = [R(dx + 12.5, 18.6, 2.2, 1.2), R(dx + 14.9, 18.6, 2, 1.2), R(dx + 17.1, 18.6, 2.3, 1.2), R(dx + 13.4, 17.3, 2.4, 1.2), R(dx + 16, 17.3, 2.2, 1.2)];
    return (
      figura([
        ["arena", [R(dx, 15.8, 24, 8.2)]],
        ["paja", paja],
        ["roca-2", piedras],
      ]) + `<path class="f-ink v-fino v-junta" d="${R(dx + 12.5, 18.5, 6.9, 0.12)}${R(dx + 14.75, 18.6, 0.12, 1.2)}${R(dx + 15.85, 17.3, 0.12, 1.2)}"/>`
    );
  });

/** El camino de piedra: lajas con juntas. */
const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) =>
      figura([["roca-2", [R(dx, 21, 12, 3)]]]) +
      `<path class="f-ink v-fino v-junta" d="${R(dx, 22.4, 12, 0.15)}${R(dx + 3.5, 21, 0.15, 1.4)}${R(dx + 8.2, 21, 0.15, 1.4)}${R(dx + 1.6, 22.4, 0.15, 1.6)}${R(dx + 6, 22.4, 0.15, 1.6)}${R(dx + 10.4, 22.4, 0.15, 1.6)}"/>` +
      `<path class="v-linea" d="M${dx} 21H${dx + 12}"/>`,
    false,
  );

/** El cóndor con las alas abiertas en escalones y las puntas como dedos, el collar blanco y la mancha blanca de las alas. */
function condor(): string {
  const cuerpo = [
    R(3.2, 1.6, 1.9, 1.1),
    R(2.3, 1.45, 1, 0.8),
    P(1.8, 1.65, 2.35, 1.6, 2.35, 2.05, 2, 2.0),
    R(5, 1.85, 1.1, 0.6),
    P(0.4, 1.3, 3.4, 1.55, 3.4, 2.4, 0.8, 2.1),
    P(4.9, 1.55, 7.9, 1.1, 7.6, 2.0, 4.9, 2.4),
    R(-0.5, 1.2, 1.1, 0.28),
    R(-0.35, 1.62, 1, 0.28),
    R(-0.15, 2.02, 0.9, 0.28),
    R(7.6, 0.95, 1.1, 0.28),
    R(7.5, 1.38, 1, 0.28),
    R(7.3, 1.8, 0.9, 0.28),
  ];
  return svg(-1, 0, 10.2, 3.6, figura([["condor", cuerpo], ["nieve", [R(3.15, 1.45, 0.45, 1.05), R(1.3, 1.62, 1.9, 0.3), R(5.1, 1.6, 2.2, 0.3)]]], { borde: true }));
}

/** El cielo: el cóndor que cruza de derecha a izquierda una vez por postal, con una ondulación de una fila. */
const cielo = (): string => `<span class="v-a-vuela"><span class="v-a-condor"><span class="v-a-onda">${condor()}</span></span></span>`;

/** Una raya de viento crema de la ráfaga. */
const rafaga = (): string => `<span class="v-a-rafaga"><i></i><i></i><i></i></span>`;

/** La franja de aguayo de la salida, como la de `tejido` sin la lanzadera: bandas y rombos, tejida de borde a borde. */
function aguayo(): string {
  const largo = 132;
  const rombos: Trazo[] = [];
  const rombos2: Trazo[] = [];
  for (let x = 1.5; x < largo; x += 3) (Math.round(x / 3) % 2 ? rombos2 : rombos).push(P(x, 1.4, x + 0.7, 2.1, x, 2.8, x - 0.7, 2.1));
  return (
    `<span class="v-a-aguayo"><span class="v-a-telar">` +
    `<svg viewBox="0 0 ${largo} 4.2" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">` +
    figura(
      [
        ["magenta", [R(0, 0, largo, 0.6), R(0, 3.6, largo, 0.6)]],
        ["ink", [R(0, 0.6, largo, 0.15), R(0, 3.45, largo, 0.15)]],
        ["yellow", [R(0, 0.75, largo, 0.45), R(0, 3, largo, 0.45)]],
        ["teal", [R(0, 1.2, largo, 1.8)]],
        ["orange", rombos],
        ["magenta", rombos2],
      ],
      { borde: true },
    ) +
    `</svg></span><span class="v-a-luz"></span></span>`
  );
}

/** Lo ancho de la llegada: la ráfaga, el aguayo y el aro que late detrás de la viajera. */
const ancho = (): string => rafaga() + aguayo() + `<span class="v-a-aro">${AROS}</span>`;

/** El ícono: la llama de la carrera al trote en dos cuadros, en tinta y magenta. En Ya casi se planta y levanta la cabeza. */
const iconoCordillera = (): string => {
  const [a, b] = trote(false);
  const [x, y, w, h] = VB_LLAMA;
  return (
    `<span class="v-ico v-ico-llama"><span class="v-tira v-ico-trote"><span class="v-cuadros">${svg(x, y, w * 2, h, a + `<g transform="translate(${w} 0)">${b}</g>`)}</span></span>` +
    `<span class="v-ico-planta">${svg(x, y, w, h, parada(false))}</span></span>`
  );
};

export const CORDILLERA: Escena = { ancla: 64, cielo, fondo, medio, prota: () => "", ancho, piso, icono: iconoCordillera };
