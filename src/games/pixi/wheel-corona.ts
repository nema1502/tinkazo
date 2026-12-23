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
 * Ahora todo va en segundos reales. El cuadro del cartel es el de siempre: el golpe entra igual de fuerte y en el mismo
 * instante, y la guardia del gajo de la flecha usa la misma zona. Después el golpe se sostiene un cuarto de segundo y
 * vuelve en seis décimas, la cámara se aleja cada vez más seca pero nunca más rápido que `ALEJA_MAX`, y desde que llega
 * la rueda entera queda protegida, con su aro y sus medallas, entre el cartel y la caja del relator. Mientras el cartel
 * entra con su rebote, el gajo ganador queda debajo de su borde de verdad.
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
/**
 * Lo más rápido que se aleja la escena en la corona, pasado el cuadro del cartel: 1,6 por segundo real en escala
 * logarítmica, un 2,5 % por cuadro a 64 cuadros por segundo. Antes del 13 de diciembre de 2026 la escena se alejaba hasta
 * un 2,6 % por cuadro sin llegar nunca; con la cámara que llega en un segundo y sin este freno, hasta un 3,2 %.
 */
export const ALEJA_MAX = 1.6;

/** El golpe de la corona en el 3D: cuánto se suma al zoom de la caída hacia quien ganó. */
export const GOLPE_3D = 0.65;
/** Qué parte del alto de la pantalla ocupa quien ganó en la caída del 3D, con el golpe encima: en una ancha, y en un celular. Y hasta dónde llega la cámara para eso. */
export const PARTE_DE_QUIEN_GANO = { ancha: 0.3, cerca: 0.24 } as const;
export const ZOOM_A_LA_CARA_MAX = 2.2;

/**
 * El zoom de la caída hacia quien ganó. Con poca gente, el de siempre (`minimo`). Con mucha, cada persona es chica y la cámara se acerca
 * más: si no, el golpe caía sobre alguien que no se distinguía. `alto` es lo que mide en la pantalla con zoom 1, y `parte`, lo que tiene que ocupar.
 * En una pantalla ancha hay más lugar a los lados: ahí ocupa más del alto.
 */
export function zoomALaCara(alto: number, sh: number, parte: number, minimo: number): number {
  if (!(alto > 0) || !(sh > 0)) return minimo;
  return Math.max(minimo, Math.min(ZOOM_A_LA_CARA_MAX, (parte * sh) / (alto * (1 + GOLPE_3D))));
}

/** El golpe de la corona en la hora de la cámara, que es la del juego: `f` son los segundos reales por segundo de juego. */
export function golpeDeLaCorona(f: number): { sosten: number; vuelta: number } {
  const ritmo = f > 0 ? f : 1;
  return { sosten: GOLPE_SOSTEN_S / ritmo, vuelta: GOLPE_VUELTA_S / ritmo };
}

/**
 * Qué tan seco llega la cámara (el ritmo de `cam.lookAt`, en la hora del juego) `real` segundos reales después de que
 * sale el cartel. En segundos reales va de 3 a 14 en el primer segundo: arranca como antes, cuando el golpe todavía la
 * sostiene, y se va haciendo más seca para que el último trecho no se arrastre. Lo que la frena al principio es
 * `ALEJA_MAX` (`ritmoSinSaltos`). Nunca más despacio que antes.
 */
export function ritmoDeLaCorona(real: number, f: number): number {
  const avance = Math.min(1, Math.max(0, real) / LLEGA_S);
  return Math.max(RITMO_DE_ANTES, (3 + 11 * avance) * (f > 0 ? f : 1));
}

/**
 * El ritmo de `cam.lookAt` frenado para que en el cuadro que viene la escena no se aleje más que `ALEJA_MAX`. `zoom` es
 * el de la cámara ahora y `destino` el de la toma; `escala`, la de la escena en el último cuadro, con el golpe y lo que
 * corrigió la guardia; `golpe`, el zoom del golpe en el cuadro que viene; `dt`, el paso del juego, y `f`, los segundos
 * reales por segundo de juego. La cámara llega igual a la toma, sin salto: el punto y el acercamiento van juntos, como
 * siempre. Acercarse no se frena, así que el golpe entra como siempre.
 */
export function ritmoSinSaltos(ritmo: number, zoom: number, destino: number, escala: number, golpe: number, dt: number, f: number): number {
  if (!(dt > 0) || !(escala > 0) || !(destino < zoom)) return ritmo;
  const paso = 1 - Math.exp(-ritmo * dt);
  const piso = (escala * Math.exp(-ALEJA_MAX * dt * (f > 0 ? f : 1))) / (1 + golpe);
  if (zoom + (destino - zoom) * paso >= piso) return ritmo;
  const frenado = Math.max(0, Math.min(paso, (zoom - piso) / (zoom - destino)));
  return frenado > 0 ? -Math.log(1 - frenado) / dt : 0;
}

/**
 * Cómo queda un gajo en la corona, `e` de 0 a 1: el de quien gana sale y queda prendido, y los demás se apagan. La rueda gira tres
 * veces como mucho y el cartel nombra hasta a diez: `gana` vale para todos, también para quien no tuvo su giro. `recien`, el del
 * último giro, que ya había salido. `apagado`, el de quien ganó antes.
 */
export function gajoEnLaCorona(g: { gana: boolean; recien: boolean; apagado: boolean }, e: number): { afuera: number; alfa: number } {
  if (!g.gana) return { afuera: 0, alfa: Math.min(g.apagado ? 0.45 : 1, 1 - 0.55 * e) };
  return { afuera: g.recien ? 1 : e, alfa: g.apagado && !g.recien ? 0.45 + 0.55 * e : 1 };
}

/** Dónde va cada medalla, como fracción del radio, y su radio: los mismos de `wheel.ts`. */
export const MEDALLA_EN = 0.94;
export const radioDeMedalla = (R: number, u: number): number => Math.max(R * 0.07, 11 * u, 9);

/**
 * El gajo de la flecha como lo cuida la guardia desde el golpe: de 1,02 R (el aro con su borde) a 0,4 R, y 0,4 R de
 * ancho. Es la caja de siempre: el cuadro del cartel no cambia.
 */
export const gajoDeLaFlecha = (R: number): Caja => ({ x: -0.2 * R, y: -1.02 * R, w: 0.4 * R, h: 0.62 * R });
/** Dónde empieza, de alto, la banda del gajo ganador que mira el auditor de emoción (`S.ganadorEn`): 0,95 del radio. */
export const BANDA_DEL_GAJO = 0.95;

/**
 * El borde de abajo del cartel en el cuadro que viene. `ahora` es el del último cuadro dibujado (la corona se acomoda
 * después de la cámara) y `antes` el del anterior: mientras el cartel baja, se suma lo que bajó, hasta `tope`; mientras
 * sube, queda el de ahora, que tapa más. Null si el cartel no se ve.
 */
export function cartelQueViene(antes: number | null, ahora: number | null, tope: number): number | null {
  if (ahora === null) return null;
  if (antes === null) return ahora;
  return ahora + Math.min(tope, Math.max(0, ahora - antes));
}

/**
 * El techo de la guardia del gajo mientras el cartel entra: el cartel crece con un rebote hasta 1,18 de su tamaño y
 * pasa de `placaBajo`, y la cámara, que ya se aleja, dejaba la banda del gajo ganador (`BANDA_DEL_GAJO`) unos píxeles
 * debajo del cartel (comprobación del issue 507: 4,6 px en 1440x900 con tres premios, contra 2 px libres antes). Con
 * `cartel`, el borde de verdad (`cartelQueViene`), la banda queda debajo con `margen` de aire. La guardia cuida desde
 * 1,02 R, así que a ese borde se le resta lo que hay entre los dos con la `escala` del último cuadro. Sin cartel, nada.
 */
export function techoDelRebote(cartel: number | null, escala: number, R: number, margen: number): number {
  if (cartel === null || !(escala > 0)) return -Infinity;
  return cartel + margen - (1.02 - BANDA_DEL_GAJO) * R * escala;
}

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
