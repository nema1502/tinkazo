/**
 * La cabeza: el cráneo, las orejas y el rubor, y encima la cara (`cara.ts`), que hace el mismo gesto que la de la lista. Es lo que hace
 * que alguien se encuentre sin leer su nombre.
 */
import { CARAS } from "../../../personajes/dibujos";
import { nuevas, suyas } from "./a-medida";
import { moldearLentes, moldearRasgo, moldearRasgosFijos } from "./cara";
import { HUESO, TINTA } from "./cosas";
import { alFrente, bulto, enAltura, LADOS, pot, suave, TAU, tramo, type Forma, type P3, type Reparto, type Silueta, type Taller } from "./malla";

/** El cráneo de la cabeza, con el cero en su centro. `giro` va de -90 a 90 grados y dice a qué altura cae. */
export interface Craneo extends Silueta {
  readonly altura: (giro: number) => number;
  readonly giro: (y: number) => number;
}
const ARRIBA = 12.8, M = 2.4;
const lentesDe = (cara: string): string | undefined => CARAS[cara]?.split(" ")[2];
/** La primera cara que lleva los mismos lentes que esa, o ninguno. */
export const conSusLentes = (cara: string): string => Object.keys(CARAS).find((c) => lentesDe(c) === lentesDe(cara)) ?? cara;
/** A qué altura está el centro del cráneo cuando la persona está parada. */
export const CENTRO = 43;
/** Lo que cuelga de la cabeza se queda un poco atrás cuando se mueve: el pelo largo, las trenzas, los cordones. */
export const cuelga = (p: P3): Reparto => [HUESO.cabeza, HUESO.pelo, suave(CENTRO + 2, CENTRO - 13, p[1])];

/** El cráneo de cada una de las cuatro cabezas de la lista: lo que cambia es el mentón. */
export function craneo(cabeza: string): Craneo {
  const abajo = cabeza === "larga" ? 14.6 : 13.2, m = cabeza === "recta" ? 3.7 : cabeza === "redonda" ? 3 : cabeza === "larga" ? 2.45 : 2.65;
  const cachete = cabeza === "redonda" ? 0.07 : 0.03;
  return {
    vuelta: 0.86,
    en(y) {
      const t = Math.min(1, y < 0 ? -y / abajo : y / ARRIBA), k = y < 0 ? m : M, r = (1 - t ** k) ** (1 / k) * (1 + cachete * Math.exp(-(((y + 5) / 4.5) ** 2)));
      return [13 * r, 11.9 * r, 0];
    },
    altura: (g) => (g < 0 ? abajo * pot(Math.sin(g), 2 / m) : ARRIBA * pot(Math.sin(g), 2 / M)),
    giro: (y) => (y < 0 ? -Math.asin(Math.min(1, -y / abajo) ** (m / 2)) : Math.asin(Math.min(1, y / ARRIBA) ** (M / 2))),
  };
}
/** La vuelta entera del cráneo, de abajo a arriba. */
const entero = (s: Craneo): Forma => (u, v) => enAltura(s, u, s.altura((v - 0.5) * Math.PI));

/**
 * Los gestos de una cara: qué dibujo va en cada hueso, y qué hueso se muestra para cada juego de ojos (los suyos, cerrados y de fiesta)
 * y de boca (la suya, la amplia, la de fiesta, la triste, la redonda y la chica). El que se repite no se moldea dos veces, y de lejos no hay pestañeo.
 * Con `despierta` cerrar los ojos quiere decir algo: quien los tiene riéndose, que son dos arcos, los lleva abiertos hasta que festeja, y
 * los cerrados van también de lejos, porque quien duerme tiene que verse dormido.
 */
export function gestos(cara: string, fino: boolean, despierta = false): { readonly piezas: ReadonlyMap<number, string>; readonly ojos: readonly number[]; readonly bocas: readonly number[] } {
  const [suyos, boca, , amplia, festeja, abre] = (CARAS[cara] ?? "").split(" "), ojos = despierta && suyos === "2" ? "0" : suyos, piezas = new Map<number, string>();
  const elige = (desde: number, dibujos: readonly (string | undefined)[]): number[] => dibujos.map((d, i) => {
    const igual = dibujos.indexOf(d);
    if (d && igual === i) piezas.set(desde + i, d);
    return desde + igual;
  });
  return { piezas, ojos: elige(HUESO.ojos, [ojos, fino || despierta ? ojos && "serenos" : ojos, abre || suyos]), bocas: elige(HUESO.boca, [boca, fino ? amplia : boca, festeja, "triste", "redonda", "chica"]) };
}

/** La cabeza sin pelo: cráneo, orejas, cachetes, nariz, y cada juego de ojos y de boca en su propio hueso, para cambiar de gesto. */
export function moldearCabeza(t: Taller, s: Craneo, cara: string, orejas = true, suma = "", despierta = false): void {
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.piel;
  // La coronilla no se moldea: siempre la tapa el pelo o el gorro.
  t.superficie(tramo(entero(s), 0, 1, 0.02, 0.8), 26, 11);
  for (const l of LADOS) {
    if (orejas) t.superficie(bulto([13.1 * l, -1.6, -0.8], [1.7, 3, 2.3]), 9, 6);
    if (orejas && t.fino) {
      t.tinta = TINTA.pielSombra;
      t.superficie(bulto([13.7 * l, -1.5, 0.1], [1.45, 1.7, 1.5]), 7, 4);
    }
    // El rubor se apaga hacia el borde.
    t.superficie((u, v) => {
      const x = 8 * l + 2.9 * (1 - v) * Math.sin(TAU * u), y = -5.5 - 2.3 * (1 - v) * Math.cos(TAU * u);
      return [x, y, alFrente(s, x, y) + 0.16 * Math.min(1, v * 2) - 0.03];
    }, 11, [0, 0.7, 1], undefined, [TINTA.piel, TINTA.rubor, TINTA.rubor]);
    t.tinta = TINTA.piel;
  }
  moldearRasgosFijos(t, s);
  for (const [hueso, cual] of gestos(cara, t.fino, despierta).piezas) {
    t.huesos = hueso;
    moldearRasgo(t, s, hueso < HUESO.boca, cual, suma);
  }
  const aparte = nuevas();
  (aparte?.lentes[cara.split(" ")[1]!] ?? moldearLentes)(t, s, cara);
  if (suma) suyas()?.adornarCabeza(t, s, suma);
  aparte?.barba(t, s, suma);
}
