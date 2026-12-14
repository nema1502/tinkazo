import { cabe, type Caja, type Vista, type Zona } from "./encuadre";
import type { WheelFrame } from "./wheel-zoom-final";

/**
 * La corona de la ruleta: cómo llega la cámara a la rueda entera cuando sale el cartel (issue 507). Puro, sin Pixi ni
 * DOM, para probarlo en Node: `wheel.ts` lo usa tal cual.
 *
 * El cartel dura tres segundos reales y la cámara llega a la rueda entera en uno (`docs/juegos/ruleta.md`). Hasta el 13
 * de diciembre de 2026 el golpe se sostenía 0,6 s y volvía en 1,1 s de juego, y en la corona la hora del juego corre a
 * la mitad de la real (el ritmo normal la estira por dos): el acercamiento duraba casi todo el cartel, la cámara no
 * terminaba de llegar y la caja del relator tapaba la parte de abajo de la rueda. Con varios premios, ahí está la
 * medalla de alguno (revisión de producción, `?pose=wheel&nw=3`: la del premio 2 tapada hasta los 2,4 s).
 *
 * Ahora todo va en segundos reales: el golpe entra igual de fuerte y en el mismo instante, pero se sostiene un cuarto
 * de segundo y vuelve en seis décimas; la cámara se aleja más seca a medida que pasa el primer segundo; y desde que llega
 * la rueda entera queda protegida, con su aro y sus medallas, entre el cartel y la caja del relator.
 */

/** Cuándo llega la cámara a la rueda entera, en segundos reales desde que sale el cartel. */
export const LLEGA_S = 1;
/**
 * El golpe de la corona, en segundos reales: entra en la décima de juego de siempre (`ATAQUE_GOLPE`), se sostiene hasta
 * el cuarto de segundo y vuelve en seis décimas. Termina antes de que la cámara llegue.
 */
export const GOLPE_SOSTEN_S = 0.25;
export const GOLPE_VUELTA_S = 0.6;
/** Qué tan seco llegaba la cámara a la corona, en la hora del juego: nunca llega más despacio que antes. */
export const RITMO_DE_ANTES = 6;
/** Cuánto más chica que lo que entra queda la rueda al final: el margen para el sacudón y para el último trecho. */
export const HOLGURA = 0.01;

/** El golpe de la corona en la hora de la cámara, que es la del juego: `f` son los segundos reales por segundo de juego. */
export function golpeDeLaCorona(f: number): { sosten: number; vuelta: number } {
  const ritmo = f > 0 ? f : 1;
  return { sosten: GOLPE_SOSTEN_S / ritmo, vuelta: GOLPE_VUELTA_S / ritmo };
}

/**
 * Qué tan seco llega la cámara (el ritmo de `cam.lookAt`, en la hora del juego) `real` segundos reales después de que
 * sale el cartel. En segundos reales va de 3 a 7 en el primer segundo: arranca como antes, cuando el golpe todavía la
 * sostiene, y se va haciendo más seca para que el último trecho no se arrastre. Nunca más despacio que antes.
 */
export function ritmoDeLaCorona(real: number, f: number): number {
  const avance = Math.min(1, Math.max(0, real) / LLEGA_S);
  return Math.max(RITMO_DE_ANTES, (3 + 4 * avance) * (f > 0 ? f : 1));
}

/** Dónde va cada medalla, como fracción del radio, y su radio: los mismos de `wheel.ts`. */
export const MEDALLA_EN = 0.94;
export const radioDeMedalla = (R: number, u: number): number => Math.max(R * 0.07, 11 * u, 9);

/**
 * La rueda en el mundo, con el centro en el origen: el aro, la medalla que sobresale del aro (con su borde de tinta) y,
 * arriba, el gajo de la flecha como lo cuida el golpe (hasta 1,02 R). Con `sombra`, también la sombra, corrida 10u a la
 * derecha y 12u hacia abajo: lo que encuadra la cámara. Sin sombra, lo que no se puede cortar. El gajo de quien gana
 * sale 16u hacia afuera desde 0,86 R: pasaría del aro con una rueda de menos de 115u de radio, y las que arma `wheel.ts`
 * son más grandes.
 */
export function cajaDeLaRueda(R: number, u: number, sombra: boolean, conMedallas = true): Caja {
  const r = radioDeMedalla(R, u);
  const borde = conMedallas ? MEDALLA_EN * R + r + Math.max(1.5, r * 0.14) / 2 : R;
  const lado = Math.max(R, borde);
  const arriba = Math.max(1.02 * R, borde);
  const derecha = sombra ? Math.max(lado, R + 10 * u) : lado;
  const abajo = sombra ? Math.max(lado, R + 12 * u) : lado;
  return { x: -lado, y: -arriba, w: lado + derecha, h: arriba + abajo };
}

/**
 * La toma de la corona: la rueda entera (`caja`, de `cajaDeLaRueda`) adentro de la zona, lo más grande que entra con la
 * holgura y sin pasar de `zMax`. De alto, al medio de la zona; de ancho, donde la deja la disposición, acercada hacia el
 * medio como la acerca la cámara, y sin salirse de la zona. Devuelve el punto del mundo que va al centro de la pantalla y
 * el acercamiento, como los pide `cam.lookAt`.
 */
export function tomaDeLaCorona(g: WheelFrame, caja: Caja, zona: Zona, zMax: number, holgura = HOLGURA): Vista {
  const z = Math.max(0.3, Math.min(zMax, cabe(caja, zona) * (1 - holgura)));
  const cy = (zona.y0 + zona.y1) / 2 - z * (caja.y + caja.h / 2);
  const lejos = g.sw / 2 + (g.cx - g.sw / 2) * z;
  const cx = Math.min(Math.max(lejos, zona.x0 - z * caja.x), zona.x1 - z * (caja.x + caja.w));
  return { x: (g.sw / 2 - cx) / z, y: (g.sh / 2 - cy) / z, z };
}
