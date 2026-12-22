/**
 * Los huesos de una persona y dónde está cada uno con ella parada, los pies en `y = 0` y mirando a `+z`. Cada pieza se arma
 * alrededor de su hueso, y mover a alguien es mover sus huesos (`poses.ts`).
 */
import type { Bulto, V3 } from "./molde";

const NOMBRES = ["pelvis", "pecho", "cabeza", "brazoI", "antebrazoI", "manoI", "dedosI", "brazoD", "antebrazoD", "manoD", "dedosD", "indiceD", "musloI", "piernaI", "pieI", "musloD", "piernaD", "pieD", "cuelga", "cosa"] as const;
export type NombreDeHueso = (typeof NOMBRES)[number];
/** El número de cada hueso. La I es la izquierda de quien mira, y la D su derecha: la mano que saluda en la lista. */
export const H = /* @__PURE__ */ (() => Object.fromEntries(NOMBRES.map((n, i) => [n, i])))() as Readonly<Record<NombreDeHueso, number>>;
export const HUESOS = NOMBRES.length;

/** Las medidas del cuerpo, en celdas. La cabeza sola es casi la mitad de la persona. */
export const M = {
  cadera: 13.6, muslo: 5, pierna: 5, tobillo: 3.6, piernas: 4.4,
  cintura: 14.6, hombro: 27.4, hombros: 9.3, brazo: 6, antebrazo: 5.4, nudillos: 3.6,
  cuello: 30.6, alto: 60,
} as const;

const brazo = (s: number): V3[] => [[s * M.hombros, M.hombro, 0], [s * M.hombros, M.hombro - M.brazo, 0], [s * M.hombros, M.hombro - M.brazo - M.antebrazo, 0], [s * M.hombros, M.hombro - M.brazo - M.antebrazo - M.nudillos, 0]];
const pierna = (s: number): V3[] => [[s * M.piernas, M.cadera, 0], [s * M.piernas, M.cadera - M.muslo, 0], [s * M.piernas, M.tobillo, 0]];
/** Dónde está cada hueso con la persona parada y los brazos caídos, en el orden de `H`. */
export const REPOSO: readonly V3[] = /* @__PURE__ */ (() => {
  const d = brazo(1);
  return [[0, M.cadera, 0], [0, M.cintura, 0], [0, M.cuello, 0], ...brazo(-1), ...d, d[3] as V3, ...pierna(-1), ...pierna(1), [0, M.cuello, 0], [0, 0, 0]] satisfies V3[];
})();

/** La cabeza les hace sombra a los hombros, y el cuerpo a las piernas y a lo de adentro de los brazos. */
export const BULTOS: readonly Bulto[] = [
  { c: [0, 44, 0], r: 13.5, salvo: (h) => h === H.cabeza || h === H.cuelga },
  { c: [0, 21, 0], r: 8.6, salvo: (h) => h === H.pecho || h === H.pelvis },
];
