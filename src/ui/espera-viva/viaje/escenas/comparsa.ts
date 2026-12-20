/**
 * La comparsa y la tamborita (#626), Santa Cruz: solo va en el paseo, y es lo camba alegre. Adelante un bombo y una caja
 * más chica, y detrás cinco figuras de bloques de cuerpo entero, sin cara y todas iguales (la misma casaca turquesa, el
 * mismo pantalón blanco y el mismo sombrero de ala corta), que saltan en ola al ritmo del bombo, frente a fachadas con
 * galería y una guirnalda de banderines lisos.
 *
 * Gandarilla: las comparsas "permanecen como unidad social durante todo el año y hasta toda la vida de sus integrantes".
 * Sin cerveza, marcas, reinas, mascaritas ni pintura. Ninguna figura se destaca de las otras.
 */

import "./comparsa.css";
import { O, P, R, capa, figura, type Capa } from "../dibujo";
import { pieza, type Escena } from "./kit";

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) => {
    const pilares = [0, 6, 12, 18, 24, 30, 36, 42].map((x) => R(dx + x + 2.6, 11.4, 0.8, 4.8));
    const huecos = [0, 12, 24, 36].map((x) => R(dx + x + 7, 12, 2.6, 4.2));
    return figura([
      ["adobe", [R(dx, 9.6, 48, 14.4)]],
      ["madera", [R(dx, 8.4, 48, 1.4), R(dx, 10.8, 48, 0.6), ...pilares, ...huecos]],
      // Las tejas: una franja con escalones.
      ["tierra", [R(dx, 7.6, 48, 0.9), ...[0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44].map((x) => R(dx + x + 0.4, 7.2, 3.2, 0.5))]],
    ]);
  });

/** La guirnalda de banderines triangulares lisos de los cinco colores, sin calados. */
const medio = (): string =>
  capa("v-medio", 24, 2, (dx) => {
    const tonos = ["magenta", "yellow", "teal", "orange", "purple"];
    const capas: Capa[] = tonos.map((t, k) => [t, [0, 1].map((j) => {
      const x = dx + (k + j * 5) * 2.4;
      return P(x + 0.2, 2.2 + Math.sin((k + j * 5) / 1.6) * 0.3, x + 2.2, 2.2 + Math.sin((k + j * 5 + 1) / 1.6) * 0.3, x + 1.2, 4.6);
    })]);
    return figura([["madera", [R(dx, 2, 24, 0.2)]], ...capas], { borde: true });
  });

const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) =>
      figura([
        ["adobe", [R(dx, 21, 12, 3)]],
        ["madera", [R(dx + 0.5, 22.2, 4.6, 0.35), R(dx + 6.4, 23.2, 4.8, 0.35)]],
      ]) + `<path class="v-linea" d="M${dx} 21H${dx + 12}"/>`,
    false,
  );

/** Una figura de la comparsa: sombrero de ala corta, casaca turquesa y pantalón blanco, sin cara. */
function figuraDeComparsa(x: number): Capa[] {
  return [
    ["luz", [R(x + 1, 11.4, 1.8, 1.7)]],
    ["teal", [R(x + 0.5, 13.1, 2.8, 3.4), R(x, 13.3, 0.6, 2.8), R(x + 3.2, 13.3, 0.6, 2.8)]],
    ["nieve", [R(x + 0.7, 16.5, 1.1, 3), R(x + 2, 16.5, 1.1, 3)]],
    ["madera", [R(x + 0.6, 19.5, 1.2, 0.5), R(x + 2, 19.5, 1.2, 0.5)]],
    // El sombrero de ala corta: rompe la cúpula lisa de la cabeza.
    ["paja", [R(x + 0.4, 11, 3, 0.55), R(x + 0.9, 10.1, 2, 1)]],
    ["magenta", [R(x + 0.9, 10.75, 2, 0.3)]],
  ];
}

const prota = (): string =>
  [0, 1, 2, 3, 4].map((i) => pieza(`v-k-fig v-k-f${i}`, 1.5 + i * 3.6, 9.4, 4.2, 10.8, figuraDeComparsa(1.5 + i * 3.6), { frente: true }, [3.6 + i * 3.6, 20])).join("") +
  // La caja, más chica.
  pieza("v-k-caja", 19.6, 15.4, 3.6, 4.6, [["madera", [R(19.8, 16, 3.2, 3.6)]], ["luz", [R(19.8, 15.6, 3.2, 0.6)]], ["ink", [R(19.8, 17.6, 3.2, 0.25)]]]) +
  // El bombo, adelante: el aro de madera, el parche crema que late y las cuerdas.
  pieza("v-k-bombo", 22.8, 13.6, 6.4, 6.4, [["madera", [O(26, 16.8, 3.1)]], ["ink", [P(23.6, 15, 28.4, 18.6, 28.2, 19, 23.4, 15.4), P(23.6, 18.6, 28.4, 15, 28.6, 15.4, 23.8, 19)]]]) +
  pieza("v-k-parche", 23.8, 14.6, 4.4, 4.4, [["luz", [O(26, 16.8, 2.1)]]], { borde: true }, [26, 16.8]);

export const COMPARSA: Escena = { ancla: 62, fondo, medio, prota, piso };
