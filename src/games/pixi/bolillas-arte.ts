import { planNombres } from "../nombres";
import { hashDe, sembrar } from "./kit/azar";
import { escalaChipLegible } from "./letra";
import {
  CANICA_R,
  CANICAS_MAX,
  CIRCULO_R,
  trayectoriaDe,
  type Datos,
  type EstadoCanica,
  type Pun,
  type Tiro,
  unitarioDe,
} from "./bolillas-plan";

/**
 * Bolillas: el arte, puro.
 *
 * Todo lo que la escena 2D (`bolillas.ts`) dibuja con retazos que no cambian de
 * una ronda a otra: la tiza a mano alzada, la tierra sembrada, el vidrio de cada
 * canica, el polvo del impacto, la mano de la pegadora con el agarre ñati y el
 * vaivén del titileo. Nada aquí toma decisiones: cada número sale de la semilla
 * fija del show o de la geometría del plan (`bolillas-plan.ts`), la misma para
 * la 2D y la 3D. Sin PixiJS y sin `Math.random`: se prueba en Node
 * (`bolillas-arte.test.ts`), como el plan.
 *
 * La mecánica de cada tirada es la cadena de S23: la mano de quien tira larga su
 * **canica de mano** desde `desde`, pega en **mi** canica en `choque` (a la hora
 * `tMano`), mi canica rueda y empuja a la del enemigo en `empuje.donde` (a la
 * hora `t`), y la del enemigo sale adelante hasta cruzar la tiza (S21). Las
 * horas de esa cadena (`cadenaDe`), la canica de la mano (`canicaDeManoDe`) y
 * los dos golpes (`golpesDe`) viven acá; la escena los dibuja y no vuelve a
 * animar por su cuenta. El segundo golpe trae el estallido de pelea (S22):
 * estrella, líneas de velocidad y micro-sacudida, más dramático que las chispas
 * de vidrio de S13, que siguen en el mismo golpe.
 *
 * Todo lo que dibuja (el cómo) vive en la escena; esto dice cuánto y dónde. La excepción es el vidrio de una canica
 * (`dibujarCanica`): se dibuja acá, contra el `Pincel` que le pasa la escena, porque su orden de trazos es justamente lo
 * que no puede volver a romperse (ver `arranqueDeArco`), y así se prueba en Node mirando los trazos que recibe el
 * renderer.
 */

/** La semilla fija del show: la misma tierra y la misma tiza en cualquier equipo. */
export const SEMILLA_FIJA = 0xb01a51a5;

/**
 * Lo que tarda la canica de la mano desde la largada hasta el primer impacto de la cadena (`tiro.tMano`), y su
 * deriva después hasta `tiro.mano.hasta` (S23): la mano de ñati suelta justo al principio de ese vuelo.
 */
export const TIRADOR = 0.55;
export const T_DESVIO = 0.45;

/* ------------------------------------------------------- la tiza, a mano */

/** Cuántos puntos tiene el trazo de la tiza (y uno más, para cerrar la vuelta). */
export const TIZA_PUNTOS = 44;
/** Cuánto se descarrila el trazo a mano alzada, en unidades del círculo: visible en la orilla, chico junto a una canica. */
export const TIZA_ONDA = 0.014;

/**
 * El círculo de tiza dibujado a mano: baja y sube con tres ondas sembradas,
 * siempre el mismo trazo para la misma semilla, y nunca tanto que una canica lo
 * confunda con la orilla (el desvío vive debajo de `CANICA_R`). En unidades del
 * círculo, alrededor del centro de la tierra.
 */
export function tizaCirculo(semilla: number): Pun[] {
  const r = sembrar(semilla);
  const fases = [r() * Math.PI, r() * Math.PI, r() * Math.PI];
  const ondas = [0.6, 0.3, 0.1];
  const onda = (a: number, i: number): number => Math.sin(a * (3 + 4 * i) + (fases[i] as number)) * (ondas[i] as number);
  return Array.from({ length: TIZA_PUNTOS + 1 }, (_, i) => {
    const a = (i / TIZA_PUNTOS) * Math.PI * 2;
    const w = 1 + TIZA_ONDA * (onda(a, 0) + onda(a, 1) + onda(a, 2));
    return { x: Math.cos(a) * w, y: Math.sin(a) * w };
  });
}

/* ---------------------------------------------------------- la tierra */

/** Una mancha de la tierra: dónde, cuánto mide, qué tan fuerte, y si oscurece o aclara. */
export interface Mancha {
  x: number;
  y: number;
  r: number;
  a: number;
  oscuro: boolean;
}

/** Cuántas manchas siembra el campo. */
export const MANCHAS_N = 42;

/**
 * La tierra, sembrada: manchas de tono alrededor del círculo (hasta un pelo
 * más lejos que la tiza), deterministas. En unidades del círculo.
 */
export function tierraManchas(semilla: number): Mancha[] {
  const r = sembrar(semilla);
  return Array.from({ length: MANCHAS_N }, () => {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 1.72;
    return {
      x: d * Math.cos(a),
      y: d * Math.sin(a),
      r: 0.06 + r() * 0.24,
      a: 0.05 + r() * 0.13,
      oscuro: r() < 0.5,
    };
  });
}

/* ----------------------------------------------------- el vidrio de las canicas */

/** Cómo se ve el vidrio de una canica: el color de fondo, la llama adentro y el borde. */
export interface ArteCanica {
  base: number;
  llama: number;
  llama2: number;
  oscuro: number;
}

/** Los vidrios de la bolsa: uno por asiento, todos distintos. */
const VIDRIOS = [
  0x8fd0c8, // turquesa
  0xd9a441, // ámbar
  0x7f9fd4, // azul
  0xd47f8f, // rosa
  0x9fbf6a, // verde
  0xbfc8d4, // blanco lechoso
  0xc99ad6, // violeta
  0xd4b06a, // miel
  0x6fbfa8, // jade
  0xcf8f66, // terracota
  0x86b9d6, // cielo
  0xb99fd4, // lavanda
];

/** Las llamas que remolinan adentro del vidrio, de las que sale cada canica. */
const LLAMAS = [0xffd24a, 0xff8a3c, 0xff5f4d, 0x49e0b5, 0x7ab8ff, 0xffe9a3];

/** El vidrio de la canica de la pegadora: cristal casi claro, aparte de los doce. */
const VIDRIO_TIRADOR: ArteCanica = { base: 0xe7d9c4, llama: 0xff8a3c, llama2: 0xffd24a, oscuro: 0x8d7a5e };

/** Vuelve un color de la casa hacia el negro. */
const oscurece = (c: number, f: number): number => {
  const r = (c >> 16) & 0xff, g = (c >> 8) & 0xff, b = c & 0xff;
  return (((r * (1 - f)) | 0) << 16) | (((g * (1 - f)) | 0) << 8) | ((b * (1 - f)) | 0);
};

/**
 * El arte de la canica de un asiento (o `-1`, la de la pegadora): siempre el
 * mismo vidrio para el mismo asiento, y llamas distintas entre sí, para que el
 * nombre de al lado no sea el único modo de reconocerla.
 */
export function coloresCanica(slot: number): ArteCanica {
  if (slot < 0) return VIDRIO_TIRADOR;
  const base = VIDRIOS[slot % VIDRIOS.length] as number;
  const i = Math.floor(hashDe(slot, 11) * LLAMAS.length);
  const llama = LLAMAS[i % LLAMAS.length] as number;
  const llama2 = LLAMAS[(i + 1 + Math.floor(hashDe(slot, 23) * (LLAMAS.length - 1))) % LLAMAS.length] as number;
  return { base, llama, llama2, oscuro: oscurece(base, 0.42) };
}

/* ------------------------------------------- el vidrio de una canica, centrado en (0, 0) */

/**
 * Una vuelta de la llama del vidrio: el radio (en radios del vidrio), el tramo angular que recorre, el ancho de su
 * trazo y a cuál de las dos llamas del asiento pertenece.
 */
export interface VueltaLlama {
  r: number;
  de: number;
  hasta: number;
  ancho: number;
  alfa: number;
  cual: "llama" | "llama2";
}

/**
 * Las dos vueltas de la llama, concéntricas con el cuerpo de la canica: el remolino que hace que dos canicas del
 * mismo tamaño no se confundan aunque no se lea el nombre.
 */
export const VUELTAS: readonly VueltaLlama[] = [
  { r: 0.56, de: 0.4, hasta: 2.6, ancho: 0.3, alfa: 0.7, cual: "llama" },
  { r: 0.3, de: 2.9, hasta: 5.2, ancho: 0.24, alfa: 0.6, cual: "llama2" },
];

/** El aro que refracta por dentro del vidrio (en radios del vidrio): su radio, su ancho y su velo. */
export const ARO_VIDRIO = { r: 0.78, ancho: 0.2, alfa: 0.35 } as const;
/** El brillo del vidrio, arriba a la izquierda: dónde, cuánto mide y cuánto se ve, en radios del vidrio. */
export const BRILLO_VIDRIO = { x: -0.3, y: -0.35, r: 0.28, alfa: 0.5 } as const;
/** El contorno de la casa, encima de todo, en radios del vidrio. */
export const CONTORNO_VIDRIO = 0.3;

/**
 * El punto donde arranca un arco del vidrio: el `moveTo` que le da su subcamino propio.
 *
 * Existe por un bug de dibujo que la sala vio en el teléfono y no en el navegador sin placa: el `Graphics` de PixiJS
 * arranca cada subcamino en el último punto de la forma anterior (`_initNextPathLocation`), así que un `arc()` sin
 * `moveTo` se dibuja **unido** a lo que hubiera antes, un trazo de vidrio que cruza la canica, y, cuando la forma
 * anterior era un `circle()`, el punto que hereda queda en `undefined` y el trazo sale con un vértice no finito
 * (geometría basura, que cada placa pinta como quiere). Con el arranque explícito, ningún arco hereda nada.
 */
export function arranqueDeArco(radio: number, desde: number): Pun {
  return { x: Math.cos(desde) * radio, y: Math.sin(desde) * radio };
}

/**
 * Lo mínimo que sabe dibujar el vidrio de una canica: el `Graphics` de PixiJS (`bolillas.ts`) o el doble que anota los
 * trazos en la prueba. Estructural a propósito: este módulo no importa PixiJS ni toca el DOM (se prueba en Node).
 */
export interface Pincel {
  circle(x: number, y: number, r: number): void;
  arc(x: number, y: number, r: number, de: number, hasta: number): void;
  moveTo(x: number, y: number): void;
  fill(estilo: unknown): void;
  stroke(estilo: unknown): void;
}

/**
 * El vidrio de una canica (S13), **centrado en (0, 0)**: el cuerpo, el aro que refracta, las dos vueltas de la llama,
 * el brillo y el contorno de la casa. La escena pone el nodo en el punto de la canica y no compensa ninguna altura;
 * todas las formas se miden desde el centro del vidrio.
 *
 * Cada arco arranca con su `moveTo` (`arranqueDeArco`): es lo que impide que un trazo del vidrio se una con la forma
 * anterior y que aparezcan vértices no finitos en la geometría (ver la nota de `arranqueDeArco`). Puro: la escena solo
 * le pasa su `Graphics` y los colores.
 */
export function dibujarCanica(pincel: Pincel, r: number, arte: ArteCanica, tinta: number): void {
  // El vidrio: cuerpo y su aro que refracta (un anillo más oscuro por dentro).
  pincel.circle(0, 0, r);
  pincel.fill(arte.base);
  pincel.circle(0, 0, r * ARO_VIDRIO.r);
  pincel.stroke({ width: Math.max(1, r * ARO_VIDRIO.ancho), color: arte.oscuro, alpha: ARO_VIDRIO.alfa });
  // La llama adentro: dos manchas del color del fuego, rellenas. Sin trazos curvos (`arc`): en algunas placas de
  // video el arco del vidrio se dibujaba como una línea larga que salía del origen del gráfico, los rayos de color
  // que reportó la sala, y una mancha rellena no puede hacer eso.
  for (const vuelta of VUELTAS) {
    const radio = r * vuelta.r;
    const medio = (vuelta.de + vuelta.hasta) / 2;
    pincel.circle(Math.cos(medio) * radio * 0.5, Math.sin(medio) * radio * 0.5, radio * 0.55);
    pincel.fill({ color: vuelta.cual === "llama" ? arte.llama : arte.llama2, alpha: vuelta.alfa });
  }
  // El brillo del vidrio, arriba a la izquierda.
  pincel.circle(r * BRILLO_VIDRIO.x, r * BRILLO_VIDRIO.y, r * BRILLO_VIDRIO.r);
  pincel.fill({ color: 0xffffff, alpha: BRILLO_VIDRIO.alfa });
  // El contorno de la casa.
  pincel.circle(0, 0, r);
  pincel.stroke({ width: Math.max(1, r * CONTORNO_VIDRIO), color: tinta });
}

/* ------------------------------------------- el tamaño del dibujo de una canica (S17) */

/** El aire que la siembra del plan deja como mínimo entre dos canicas vecinas (lo verifica la prueba del S17). */
export const SIEMBRA_AIRE = 0.28;

/**
 * Cuánto se agranda el dibujo de una canica sobre su radio del plan (S17, S20): va al doble de lo que
 * medía hasta ahora, es lo que pidió la sala después de verla en el celular, y el tope lo pone la
 * siembra: dos canicas vecinas, con sus radios dibujados, jamás se tocan (`2 * CANICA_R * CANICA_ESCALA
 * <= SIEMBRA_AIRE`, y la prueba mide que el plan deja más aire que ese piso; con `SIEMBRA_AIRE = 0.28`
 * el tope de la siembra da 2.8, así el doble no obliga a achicar la siembra visual ni a robarle aire:
 * S20 se cumple entero sin tocar la geometría del plan). La geometría del plan no cambia: solo el
 * dibujo, en las dos escenas.
 */
export const CANICA_ESCALA = Math.min(2, SIEMBRA_AIRE / (2 * CANICA_R));

/** El radio con que se dibuja una canica, en unidades del círculo: su radio del plan, agrandado por la casa (S17, S20). */
export const RADIO_DIBUJO = CANICA_R * CANICA_ESCALA;

/**
 * El radio con que la escena dibuja de verdad el vidrio de una canica, en unidades del círculo: el `rr` de
 * `bolillas.ts` (`0.5 * CANICA_R * CANICA_ESCALA`, o sea la mitad de `RADIO_DIBUJO`, que mide el diámetro).
 * Sirve para las cosas que tienen que apartarse del vidrio, los guiones del anuncio (S28), sin adivinar el tamaño.
 */
export const RADIO_VIDRIO = RADIO_DIBUJO / 2;

/* ------------------------------------- la canica que sale del juego (S25) */

/**
 * Cuánto tarda en desvanecerse la canica que cruza la tiza (S25): un parpadeo, muy por debajo del segundo. La sala
 * leyó "todas las bolillas se salen del círculo" porque las eliminadas se quedaban dibujadas al 35% sobre el aro para
 * siempre; ahora la que cruza se apaga en este rato y no vuelve a dibujarse (ni su sombra, ni su ficha).
 */
export const SALIDA_VELO = 0.4;

/** El aire que el dibujo deja entre el borde de una canica en juego y la tiza (S25), con el radio ya doblado (S20). */
export const AIRE_TIZA = 0.03;

/** Hasta dónde llega el centro de una canica que sigue jugando: la tiza menos su cuerpo dibujado y el aire (S25). */
export const LIMITE_EN_JUEGO = CIRCULO_R - RADIO_DIBUJO - AIRE_TIZA;

/** Lo que la escena dibuja de una canica en el segundo `t`: dónde, entera o apagándose, y si sigue en juego. */
export interface DibujoCanica {
  /** El punto dibujado, en unidades del círculo: adentro de la tiza con aire mientras la canica juega (S25). */
  p: Pun;
  /** Lo mismo que dice `trayectoriaDe` del plan. */
  estado: EstadoCanica;
  /** Cuánto se ve: 1 entera; baja a 0 con la salida, en `SALIDA_VELO` segundos (S25). */
  velo: number;
  /** Si sigue jugando: se dibuja entera, con su sombra y su ficha. La que sale, no (S25). */
  enJuego: boolean;
}

/** El punto del plan apretado adentro de la tiza: conserva el rumbo y deja aire para el cuerpo dibujado (S25). */
function adentroDeLaTiza(p: Pun): Pun {
  const r = Math.hypot(p.x, p.y);
  if (!(r > LIMITE_EN_JUEGO)) return p;
  const k = LIMITE_EN_JUEGO / r;
  return { x: p.x * k, y: p.y * k };
}

/**
 * El dibujo de una canica en el segundo `t` (S25), el mismo que ven la 2D y la 3D: `null` cuando ya no se dibuja, la
 * canica cruzó la tiza y se desvaneció, o el punto y el velo con que la escena la pinta. La que sigue jugando se
 * dibuja entera y **nunca cruzando la tiza**: el plan la siembra con el radio del plan, pero el dibujo va al doble
 * (S20), así que el centro se aprieta al `LIMITE_EN_JUEGO` y su cuerpo queda adentro con aire (la ganadora que titila
 * sobre la tiza incluida). La que sale se ve entera hasta cruzar, la sala la ve irse (S21), y se apaga en
 * `SALIDA_VELO` segundos: después, ni cuerpo ni sombra ni ficha. Determinista: la misma hora, el mismo dibujo.
 */
export function dibujoDe(
  d: Pick<Datos, "posiciones" | "tiros" | "casi" | "duracion">,
  slot: number,
  t: number,
): DibujoCanica | null {
  const tray = trayectoriaDe(d, slot, t);
  const salida = d.tiros.find((x) => x.slot === slot);
  if (salida && t >= salida.t) {
    // Ya está saliendo: no juega más, y desde que cruza la tiza se apaga y se va del show.
    const cruza = salida.t + salida.salida.vuelo;
    if (t >= cruza + SALIDA_VELO) return null;
    return { p: tray.p, estado: tray.estado, velo: t <= cruza ? 1 : 1 - (t - cruza) / SALIDA_VELO, enJuego: false };
  }
  return { p: adentroDeLaTiza(tray.p), estado: tray.estado, velo: 1, enJuego: true };
}

/* ------------------------------------------------- el chip del nombre */

/** La fracción del diámetro del círculo que como mucho mide de alto la ficha del nombre: una etiqueta, no un cartel. */
export const CHIP_ALTO_FRACCION = 0.12;
/** Con poca gente la ficha puede crecer hasta este cociente de cuántos juegan; debajo de cuatro, manda el piso. */
export const CHIP_GENTE = 3;

/**
 * La escala de la ficha del nombre junto a una canica, para `S.chip(nombre, escala)`.
 *
 * La ficha es la etiqueta de una canica de vidrio, no la figura de una presentación: el kit la pidió
 * al tamaño de la cara y tapaba el círculo entero. Acá manda la regla de la sala, la letra más chica
 * que se lee (`escalaChipLegible`), que ya crece con la pantalla: móvil primero, la ficha más chica
 * que se puede leer. Por encima solo crece con poca gente, hasta un cuarto más (no tapan cuando son
 * pocas), y nunca desproporcionada con el juego: el alto de la ficha (22 * u * escala * 1.6 px) no
 * pasa de `CHIP_ALTO_FRACCION` del diámetro del círculo `e`. Si ese techo quedara debajo del piso,
 * manda la letra: se lee primero, tapa después. La cantidad entra por `viven` (los que juegan, `n`):
 * a más gente, menos ficha, y en el celular, donde el piso de la letra ya manda, la cantidad se ve
 * en el despeje de la casa (la pasada de `separarEtiquetas` del estadio), no en el tamaño.
 *
 * Pura: mismo argumento, misma escala, en la 2D, en la 3D y en la prueba.
 */
export function escalaChipDe(u: number, e: number, viven: number): number {
  const piso = escalaChipLegible(u);
  const techoAlto = (2 * e * CHIP_ALTO_FRACCION) / (22 * u * 1.6);
  const porGente = Math.min(piso * 1.25, CHIP_GENTE / Math.max(1, viven));
  return Math.max(piso, Math.min(porGente, techoAlto));
}

/* ------------------------------------------------------- el golpe y el polvo */

/** Cuánto sigue vibrando la canica golpeada después del impacto. */
export const COLA_GOLPE = 0.35;

/** Cuánto vive la marca del scuff que cada golpe deja en la tierra: se desvanece despacio. */
export const SCUFF_VIDA = 1.6;

/** Cuánto destella el golpe blando de la mano sobre el del vidrio contra vidrio (S23): menos de la mitad. */
export const GOLPE_MANO = 0.45;

/**
 * El canal de la semilla del golpe de la mano: el polvo y las chispas del primer impacto salen con otra semilla
 * que las del vidrio contra vidrio, así la misma tirada no repite dos veces la misma nube.
 */
export const CANAL_MANO = 0x1000;

/** Cuántos granos de polvo levanta cada choque. */
export const POLVO_N = 10;

/** Un grano de polvo: cuánto se corre (por segundo, en unidades del círculo), cuánto vive y cuánto mide. */
export interface Grano {
  dx: number;
  dy: number;
  vida: number;
  r: number;
}

/**
 * La nube de polvo de un impacto: corre para donde viaja la canica golpeada,
 * abierta a los costados, determinista por tiro (la misma tirada levanta la
 * misma nube). En unidades del círculo por segundo.
 */
export function polvoDe(i: number, impacto: Pun, dir: Pun): Grano[] {
  const r = sembrar(Math.imul(i + 1, 0x27d4eb2d));
  const perp = { x: -dir.y, y: dir.x };
  return Array.from({ length: POLVO_N }, () => {
    const largo = 0.06 + r() * 0.22;
    const ancho = (r() - 0.5) * 0.24;
    return {
      dx: dir.x * largo + perp.x * ancho,
      dy: dir.y * largo + perp.y * ancho,
      vida: 0.25 + r() * 0.35,
      r: 0.015 + r() * 0.03,
    };
  });
}

/* ---------------------------------------------------- las chispas del vidrio */

/** Cuántas chispas de vidrio saltan por cada choque. */
export const CHISPAS_N = 7;
/** Cuánto vive la chispa más longevo: todas mueren antes (el brillo es un instante). */
export const CHISPA_VIDA = 0.3;

/** Una chispa de vidrio: su rumbo (por segundo, en unidades del círculo), su vida corta y el largo del rayo que deja. */
export interface Chispa {
  dx: number;
  dy: number;
  vida: number;
  largo: number;
}

/**
 * Las chispas de un impacto: el destello del vidrio que se roza, más vivas y
 * más cortas que el polvo. Salen por donde viaja la canica golpeada, abiertas
 * en un cono, cada una con su velocidad; determinista por tiro, con la semilla
 * aparte del polvo (`polvoDe`), así la misma tirada echa las mismas chispas.
 * En unidades del círculo por segundo.
 */
export function chispasDe(i: number, impacto: Pun, dir: Pun): Chispa[] {
  const r = sembrar(Math.imul(i + 1, 0x5bd1e9f5));
  return Array.from({ length: CHISPAS_N }, () => {
    const a = (r() - 0.5) * 1.5;
    const c = Math.cos(a), s = Math.sin(a);
    const v = 0.45 + r() * 0.65;
    return {
      dx: (dir.x * c - dir.y * s) * v,
      dy: (dir.y * c + dir.x * s) * v,
      vida: 0.12 + r() * (CHISPA_VIDA - 0.12),
      largo: 0.018 + r() * 0.03,
    };
  });
}

/* --------------------------------------------- el estallido de pelea (S22) */

/** Cuánto vive el estallido: más que las chispas de vidrio, el golpe de pelea se siente, y menos que el scuff (S26 lo acorta). */
export const ESTALLO_VIDA = 0.32;
/** Lo que se estira el estallido del último golpe: la cámara lenta del cierre (S31). */
export const ESTALLO_LENTO = 3.4;
/** Las puntas de la estrella del destello: manga, no un sol de jardín. */
export const ESTALLO_PUNTAS = 10;
/** Cuántas líneas de velocidad radian del impacto. */
export const ESTALLO_LINEAS = 9;
/**
 * El tamaño del estallido (S26), medido en canicas dibujadas (`RADIO_DIBUJO`): la estrella llega a 1,35 a 1,65 radios
 * dibujados, o sea mide a lo ancho 1,35 a 1,65 canicas, cómoda debajo de las dos canicas que pidió la sala, el hueco
 * queda a poco menos de la mitad, y las líneas de velocidad son cortas y no se van del golpe.
 */
export const ESTALLO_NUCLEO = 0.45;
export const ESTALLO_PUNTA_MIN = 1.35;
export const ESTALLO_PUNTA_VARIA = 0.3;
/** El tope del radio de la estrella: dos radios dibujados, su ancho, cuatro radios, es el de dos canicas, (S26). */
export const ESTALLO_PUNTA_TOPE = 2;
/** Lo que más corre una línea de velocidad desde el centro del golpe, en radios dibujados (S26). */
export const ESTALLO_ALCANCE = 2.4;
/** Los velos del estallido (S26: suaves, no una nube): el borde de la paleta, el corazón blanco y las líneas. */
export const ESTALLO_ALFA_BORDE = 0.28;
export const ESTALLO_ALFA_CORAZON = 0.5;
export const ESTALLO_ALFA_LINEA = 0.45;

/** Una línea de velocidad del estallido: su ángulo, dónde nace, cuánto mide, su ancho y su vida (unidades del círculo). */
export interface LineaVelocidad {
  a: number;
  de: number;
  largo: number;
  ancho: number;
  vida: number;
}

/**
 * El estallido de pelea de un golpe (S22): la estrella del destello, las líneas de velocidad que radian del impacto
 * y el micro-sacudón de la escena. Todo alrededor del impacto, el punto queda en (0,0), y en unidades del círculo.
 */
export interface Estallido {
  /** Los vértices de la estrella, alternando punta y hueco, alrededor del impacto. */
  estrella: Pun[];
  /** El radio de la punta y el del hueco de la estrella. */
  punta: number;
  nucleo: number;
  /** Las líneas de velocidad: nacen junto a la estrella y corren hacia afuera. */
  lineas: LineaVelocidad[];
  /** Cuánto vive el destello. */
  vida: number;
  /** Lo que corre la escena con el golpe, en unidades del círculo (micro: menos que media canica). */
  sacudida: number;
}

/**
 * El estallido de pelea de un golpe (S22): la ráfaga de estrella, las líneas de velocidad y el micro-sacudón, más
 * dramáticos que las chispas de vidrio de S13 (que siguen, ahí mismo, aparte). Determinista y sembrado por el lugar del
 * tiro en la lista: la misma tirada estalla igual en cualquier equipo, y el golpe de la mano no lleva estallido (es el
 * blando). `dir` es el rumbo de la canica golpeada: el abanico de las líneas mira hacia adelante, por donde sale.
 * S26 lo afinó: el golpe mide canicas, no escenario, estrella de no más de dos canicas de ancho (tope
 * `ESTALLO_PUNTA_TOPE`), destello suave y corto, y líneas de velocidad que no se van del impacto (`ESTALLO_ALCANCE`).
 */
export function estalloDe(i: number, punto: Pun, dir: Pun): Estallido {
  // La geometría sale relativa al impacto (que la escena dibuja en `punto`): acá solo la semilla y el rumbo.
  const r = sembrar(Math.imul(i + 1, 0x7feb352d));
  const fase = r() * Math.PI * 2;
  const base = Math.atan2(dir.y, dir.x);
  const vidrio = RADIO_DIBUJO;
  // S26: el golpe es del tamaño de la canica golpeada, no del escenario.
  const nucleo = vidrio * ESTALLO_NUCLEO;
  const punta = Math.min(vidrio * ESTALLO_PUNTA_TOPE, vidrio * (ESTALLO_PUNTA_MIN + r() * ESTALLO_PUNTA_VARIA));
  const estrella = Array.from({ length: ESTALLO_PUNTAS * 2 }, (_, k) => {
    const a = fase + (k * Math.PI) / ESTALLO_PUNTAS;
    const radio = k % 2 === 0 ? punta : nucleo;
    return { x: Math.cos(a) * radio, y: Math.sin(a) * radio };
  });
  const lineas = Array.from({ length: ESTALLO_LINEAS }, () => {
    const de = punta * (0.6 + r() * 0.4);
    return {
      // El abanico se abre alrededor del rumbo del golpe: nada de líneas para cualquier lado.
      a: base + (r() - 0.5) * 2.4,
      de,
      // Cortas, y nunca más allá del alcance del golpe: el tope vale aunque la sala retoque el largo.
      largo: Math.min(vidrio * (0.3 + r() * 0.45), vidrio * ESTALLO_ALCANCE - de),
      ancho: vidrio * (0.08 + r() * 0.1),
      vida: 0.2 + r() * (ESTALLO_VIDA - 0.2),
    };
  });
  return { estrella, punta, nucleo, lineas, vida: ESTALLO_VIDA, sacudida: vidrio * (0.12 + r() * 0.06) };
}

/** El alpha máximo del destello del impacto (S26: antes el velo blanco tapaba la escena). */
export const FLASH_ALFA = 0.32;

/**
 * El destello del impacto (S22) en el punto del choque: un círculo de poco más de una canica dibujada, que nace con el
 * golpe y se apaga con la cola. El de la mano es más blando por su `brillo` (`GOLPE_MANO`). S26 lo achicó y lo
 * aclaró: el golpe se lee alrededor de la canica golpeada, no encima del círculo ni del cartel.
 */
export function flashDe(golpe: { flash: number; brillo: number }, radio: number = RADIO_DIBUJO): { r: number; alfa: number } {
  return { r: radio * (0.95 + 0.5 * golpe.flash), alfa: FLASH_ALFA * golpe.flash * golpe.brillo };
}

/** Lo que pasa en el instante del choque: el tiro en curso, la palpitación de la golpeada, el destello y el retroceso del tiro. */
export interface EfectosDeGolpe {
  tiro: Tiro;
  /** La palpitación de la canica golpeada (0 a 1: sube y baja adentro de la cola). */
  squash: number;
  /** El destello del impacto (1 al instante del golpe, se muere con la cola). */
  flash: number;
  /** Cuánto se corre el tiro hacia atrás del golpe, en unidades del círculo. */
  retro: Pun;
}

/**
 * Los efectos del golpe en el segundo `t`: valen en la ventana de la cola
 * (`COLA_GOLPE`) y solo para el tiro que acaba de pegar. Toda la geometría sale
 * del plan; `null` fuera de la ventana. (Es la vista del segundo golpe de la
 * cadena, mi canica sobre la del enemigo; la cadena entera está en `golpesDe`.)
 */
export function efectosDe(d: Pick<Datos, "tiros">, t: number): EfectosDeGolpe | null {
  const tiro = d.tiros.find((x) => t >= x.t && t < x.t + COLA_GOLPE);
  if (!tiro) return null;
  const cola = colaDe(t, tiro.t);
  const ida = unitarioDe({ x: tiro.impacto.x - tiro.desde.x, y: tiro.impacto.y - tiro.desde.y });
  const retro = 0.07 * (1 - cola.u);
  return {
    tiro,
    squash: cola.pulso,
    flash: cola.flash,
    retro: { x: -ida.x * retro, y: -ida.y * retro },
  };
}

/** La cola de un golpe: la palpitación y el destello que se mueren, juntos, con `COLA_GOLPE`. */
function colaDe(t: number, t0: number): { u: number; pulso: number; flash: number } {
  const edad = t - t0;
  const vivo = edad >= 0 && edad < COLA_GOLPE;
  const u = Math.min(1, Math.max(0, edad / COLA_GOLPE));
  return { u, pulso: vivo ? Math.sin(Math.PI * u) : 0, flash: vivo ? 1 - u : 0 };
}

/** Los dos tipos de golpe de la cadena (S23): el de la mano sobre mi canica y el de mi canica sobre la del enemigo. */
export type TipoGolpe = "mano" | "canica";

/** Un golpe de la cadena en su segundo: dónde pega, para dónde sigue y qué efectos levanta. */
export interface Golpe {
  tipo: TipoGolpe;
  tiro: Tiro;
  /** El lugar del turno en la lista: la semilla de sus efectos. */
  i: number;
  /** El segundo del golpe, de la cadena del plan. */
  t: number;
  /** Dónde pega. */
  punto: Pun;
  /** Para dónde siguen el polvo, las chispas y el estallido. */
  dir: Pun;
  /** La canica que se lleva el golpe, por su asiento. */
  slot: number;
  /** Cuánto hace que pegó, en segundos. */
  edad: number;
  /** La palpitación de la canica golpeada (0 a 1). */
  pulso: number;
  /** El destello del impacto (1 al instante, se muere con la cola). */
  flash: number;
  /** Cuánto destella ese golpe: el de la mano es más blando (`GOLPE_MANO`). */
  brillo: number;
  /** La semilla de su polvo y sus chispas: cada golpe la suya (la mano no repite la nube del vidrio contra vidrio). */
  semilla: number;
  /** El estallido de pelea (S22): solo en el golpe de mi canica sobre la del enemigo. */
  estallo: Estallido | null;
}

/**
 * Los golpes de la cadena (S23) que están vivos en el segundo `t`: el de la mano en `choque` (a la hora `tMano`) y el de
 * mi canica en `empuje.donde` (a la hora `t`), cada uno con su tiempo, su rumbo y sus efectos. El de la mano es el
 * blando, polvo, chispas de vidrio, un destello corto; el de mi canica lleva encima el estallido de pelea (S22). Todo
 * sale del plan: la escena dibuja lo que esta cuenta dice, en el orden que dice.
 */
/**
 * El estallido del último golpe dura más y sus líneas también: la cámara lenta del cierre (S31). La geometría no
 * cambia, lo que se estira es el tiempo, así que el golpe se ve igual de chico, pero la sala llega a verlo.
 */
export function estallidoLento(e: Estallido, ultimo: boolean): Estallido {
  if (!ultimo) return e;
  return { ...e, vida: e.vida * ESTALLO_LENTO, lineas: e.lineas.map((l) => ({ ...l, vida: l.vida * ESTALLO_LENTO })) };
}

export function golpesDe(d: Pick<Datos, "tiros">, t: number): Golpe[] {
  const out: Golpe[] = [];
  d.tiros.forEach((tiro, i) => {
    const dos: { tipo: TipoGolpe; t: number; punto: Pun; dir: Pun; slot: number }[] = [
      // La mano pega en mi canica, y mi canica rueda por el rumbo del empuje: el polvo vuela para adelante.
      { tipo: "mano", t: tiro.tMano, punto: tiro.choque, dir: tiro.empuje.dir, slot: tiro.mio },
      // Mi canica pega en la del enemigo, que sale por el rumbo de la salida (S21).
      { tipo: "canica", t: tiro.t, punto: tiro.empuje.donde, dir: tiro.salida.dir, slot: tiro.slot },
    ];
    for (const g of dos) {
      const edad = t - g.t;
      if (edad < 0 || edad >= SCUFF_VIDA) continue;
      const cola = colaDe(t, g.t);
      // Cada golpe siembra su propio polvo y sus chispas: el de la mano no repite la nube del vidrio contra vidrio.
      const semilla = g.tipo === "mano" ? CANAL_MANO + i : i;
      out.push({
        tipo: g.tipo,
        tiro,
        i,
        t: g.t,
        punto: g.punto,
        dir: g.dir,
        slot: g.slot,
        edad,
        pulso: cola.pulso,
        flash: cola.flash,
        brillo: g.tipo === "mano" ? GOLPE_MANO : 1,
        semilla,
        estallo: g.tipo === "canica" ? estallidoLento(estalloDe(i, g.punto, g.dir), i === d.tiros.length - 1) : null,
      });
    }
  });
  return out;
}

/**
 * La palpitación de una canica en el segundo `t` (0 a 1): late la que acaba de recibir un golpe, mi canica cuando la
 * toca la mano, la del enemigo cuando la empuja la mía, y muere en cero con la cola del golpe. Pura: la escena la
 * usa para el squash del vidrio y no inventa pulsos propios.
 */
export function palpitoDe(d: Pick<Datos, "tiros">, slot: number, t: number): number {
  for (const tiro of d.tiros) {
    if (tiro.mio === slot && t >= tiro.tMano && t < tiro.tMano + COLA_GOLPE) return colaDe(t, tiro.tMano).pulso;
    if (tiro.slot === slot && t >= tiro.t && t < tiro.t + COLA_GOLPE) return colaDe(t, tiro.t).pulso;
  }
  return 0;
}

/* ------------------------------------------------- la pegadora de ñati */

/** Cuánto tarda la mano en llegar y armarse antes de soltar. */
export const MANO_PREPARA = 0.5;
/** Cuánto dura el flick: la pinza abre de golpe y la canica parte en ese mismo instante. */
export const MANO_SUELTA = 0.14;
/** Cuánto tarda la mano en retirarse después del flick. */
export const MANO_COBRA = 0.32;

/** La mano de la pegadora, en el segundo `t`: dónde agarra, para dónde se corre, cuán abierta está la pinza y cuánto se ve. */
export interface Mano {
  /** Dónde está la pinza: la largada del plan (y, retirándose, un poco más lejos). */
  en: Pun;
  /** El rumbo hacia afuera del círculo: por ahí entra el brazo y se retira la mano. */
  radial: Pun;
  /** La pinza: 0 cerrada (con la canica agarrada), 1 abierta de golpe (el flick de ñati). */
  pinza: number;
  /** Cuánto se ve la mano: 1 entrando, 0 ya retirada. */
  velo: number;
}

/**
 * La mano que tira, en la hora del plan. Entra antes de la largada de su canica de mano
 * (`largadaDe(tiro) - MANO_PREPARA`), agarra la canica con la pinza cerrada (el interior del índice y el exterior del
 * pulgar, como se agarra para dar con ñati), suelta con el flick exactamente cuando la canica parte, y se retira antes
 * de que esa canica toque mi bolilla. Toda hora y lugar salen de la cadena del plan: la escena no vuelve a tirar por su
 * cuenta.
 */
export function manoDe(d: Pick<Datos, "tiros">, t: number): Mano | null {
  for (const tiro of d.tiros) {
    const r0 = largadaDe(tiro);
    if (t < r0 - MANO_PREPARA || t >= r0 + MANO_SUELTA + MANO_COBRA) continue;
    const pinza = t < r0 ? 0 : Math.min(1, (t - r0) / MANO_SUELTA);
    const cobra = t < r0 + MANO_SUELTA ? 0 : (t - r0 - MANO_SUELTA) / MANO_COBRA;
    const radial = unitarioDe(tiro.desde);
    const correr = 0.22 * cobra;
    return {
      en: { x: tiro.desde.x + radial.x * correr, y: tiro.desde.y + radial.y * correr },
      radial,
      pinza,
      velo: 1 - cobra,
    };
  }
  return null;
}

/* --------------------------------------------- la cadena del turno (S21, S23) */

/**
 * La cadena de un turno, con sus horas en segundos del plan: la mano larga su canica, la canica de la mano toca mi
 * canica, mi canica empuja a la del enemigo, y la del enemigo cruza la tiza (S21). La escena dibuja estas horas.
 */
export interface Cadena {
  tiro: Tiro;
  /** La mano larga su canica desde `tiro.desde`. */
  larga: number;
  /** La canica de la mano pega en mi canica (`tiro.choque`): el primer impacto, el blando. */
  toca: number;
  /** Mi canica golpea a la del enemigo (`tiro.empuje.donde`): el segundo impacto, el fuerte. */
  empuja: number;
  /** La canica del enemigo termina de cruzar la tiza. */
  cruza: number;
  /** La canica de la mano se frena en `tiro.mano.hasta` y se retira. */
  frena: number;
}

/** La hora en que la mano de quien tira suelta su canica: `TIRADOR` antes de tocar mi canica. */
export function largadaDe(tiro: Tiro): number {
  return tiro.tMano - TIRADOR;
}

/** Las horas de una tirada de la cadena (S23), todas del plan: la escena no las recalcula. */
export function cadenaDeTiro(tiro: Tiro): Cadena {
  return {
    tiro,
    larga: largadaDe(tiro),
    toca: tiro.tMano,
    empuja: tiro.t,
    cruza: tiro.t + tiro.salida.vuelo,
    frena: tiro.tMano + T_DESVIO,
  };
}

/**
 * La tirada cuya **canica de mano** está en escena en el segundo `t`, de la largada a que se frena, S23, o `null`
 * fuera de eso. Hay una sola a la vez (los turnos están a `ENTRE_TIROS` de distancia y la ventana mide menos), así la
 * escena nunca dibuja dos canicas de mano. El resto de la cadena (`empuja`, `cruza`) viaja en el resultado: la canica
 * del enemigo la mueve `trayectoriaDe`, no esta cuenta.
 */
export function cadenaDe(d: Pick<Datos, "tiros">, t: number): Cadena | null {
  for (const tiro of d.tiros) {
    const c = cadenaDeTiro(tiro);
    if (t >= c.larga && t < c.frena) return c;
  }
  return null;
}

/** La canica de la mano en el segundo `t` de su cadena: dónde va, en qué tramo y cuánto se ve. */
export interface CanicaDeMano {
  tiro: Tiro;
  /** Dónde está, en unidades del círculo. */
  p: Pun;
  /** "vuela": de la largada a `choque`; "deriva": del primer golpe a `mano.hasta`. */
  fase: "vuela" | "deriva";
  /** Cuánto va del tramo, de 0 a 1. */
  u: number;
  /** Cuánto se ve: entera hasta el freno, y se apaga al final. */
  velo: number;
}

const entre = (a: Pun, b: Pun, u: number): Pun => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
/** La curva suave de la casa (0 y 1 quietos, sin saltos en las puntas). */
const alisar = (u: number): number => u * u * (3 - 2 * u);

/**
 * La canica de la mano (S23), en el segundo `t`: sale de `tiro.desde` y llega a `tiro.choque` a la hora `tiro.tMano`
 * (el primer impacto de la cadena), y después deriva hasta `tiro.mano.hasta` y se apaga. Fuera de su ventana,
 * `null`: la escena no tiene reloj propio para la mano. Determinista: función del plan y de `t`, nada más.
 */
export function canicaDeManoDe(d: Pick<Datos, "tiros">, t: number): CanicaDeMano | null {
  const c = cadenaDe(d, t);
  if (!c) return null;
  const { tiro } = c;
  if (t < c.toca) {
    const u = c.toca > c.larga ? (t - c.larga) / (c.toca - c.larga) : 1;
    return { tiro, p: entre(tiro.desde, tiro.choque, u), fase: "vuela", u, velo: 1 };
  }
  const u = c.frena > c.toca ? (t - c.toca) / (c.frena - c.toca) : 1;
  return {
    tiro,
    p: entre(tiro.choque, tiro.mano.hasta, alisar(u)),
    fase: "deriva",
    u,
    // Se apaga en el último tramo de la deriva: se frena y se retira, sin saltar.
    velo: u < 0.6 ? 1 : Math.max(0, 1 - (u - 0.6) / 0.4),
  };
}

/* --------------------------------------------------- el titileo del cierre */

/** Cuántos vaivenes da la canica que gana antes de quedarse quieta sobre la tiza. */
export const TITILA_OLAS = 9;
/** Cuánto mece el vaivén, en radianes, en su primer empujón. */
export const TITILA_AMPLE = 0.3;

/**
 * El vaivén de la canica que casi cruza: empuja fuerte apenas llega a la tiza,
 * cada empujón es más chico, y al final muere en cero exacto, la canica se
 * queda, y la escena no tiembla ni un pelo después. `u` es cuánto va del
 * titileo al golpe (de 0 a 1, con el reloj del plan).
 */
export function titilazo(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return Math.sin(u * Math.PI * TITILA_OLAS) * (1 - u) * TITILA_AMPLE;
}

/* --------------------------------------------------- el trazo punteado (S19) */

/**
 * Un trazo recto en tramos punteados: corta la recta `a`-`b` en tramos de a lo
 * sumo `paso`, con el mismo aire de hueco entre uno y otro, de modo que la
 * mitad del trazo queda pintada y la otra mitad, aire. Pura y sin azar: la
 * escena dibuja cada tramo como una tirada de tiza. En un tramo más corto que
 * `paso` queda un solo tramo: el guión nuevo nunca borra una línea vieja.
 */
export function punteadoDe(a: Pun, b: Pun, paso: number): [Pun, Pun][] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const largo = Math.hypot(dx, dy);
  if (!(largo > 0)) return [];
  const n = Math.max(1, Math.min(64, Math.ceil(largo / (2 * paso))));
  const tramo = largo / (2 * n);
  return Array.from({ length: n }, (_, i) => {
    const t0 = (2 * i) / (2 * n);
    const t1 = t0 + tramo / largo;
    return [
      { x: a.x + dx * t0, y: a.y + dy * t0 },
      { x: a.x + dx * t1, y: a.y + dy * t1 },
    ];
  }) as [Pun, Pun][];
}

/* --------------------------------------------------- el anuncio de la diana (S19) */

/** El paso de la línea del anuncio (S28), en radios del vidrio: un guión más su aire. */
export const GUION_PASO = 4.2;
/** Lo que el paso se pinta: un poco más de la mitad, para que el guión se lea como guión. */
export const GUION_PARTE = 0.6;
/** Cuánto se aparta la línea de cada canica, en radios del vidrio: el guión no se monta sobre el vidrio (S28). */
export const GUION_AIRE = 1.2;
/** Lo más que el apartado puede comerse de una punta: así una línea corta siempre deja tinta. */
export const GUION_AIRE_TOPE = 0.2;

/**
 * Los guiones de la línea del anuncio (S28), parejos: todos del mismo largo, con el mismo aire entre uno y otro y
 * apartados de las dos puntas por `recorte`, el aire sobre las canicas. A diferencia de `punteadoDe` (que reparte el
 * trazo entero, así que el guión se estira con el largo de la línea), acá el guión es siempre el mismo: la línea se lee
 * igual en cualquier tiro y en cualquier pantalla. El recorte nunca se come más de `GUION_AIRE_TOPE` de la línea por
 * punta, así una línea entre dos canicas vecinas siempre deja al menos un guión; una línea más corta que un guión deja
 * uno solo, y una de largo cero no deja ninguno. Pura y determinista: mismos puntos, mismos guiones.
 */
export function guionesDe(a: Pun, b: Pun, paso: number, recorte = 0): [Pun, Pun][] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const largo = Math.hypot(dx, dy);
  if (!(largo > 0)) return [];
  const aparta = Math.min(Math.max(0, recorte), largo * GUION_AIRE_TOPE);
  const desde = aparta;
  const hasta = largo - aparta;
  if (!(hasta - desde > 0)) return [];
  const periodo = Math.max(1e-6, paso);
  const guion = periodo * Math.min(1, Math.max(0.05, GUION_PARTE));
  const ux = dx / largo;
  const uy = dy / largo;
  const punto = (s: number): Pun => ({ x: a.x + ux * s, y: a.y + uy * s });
  const out: [Pun, Pun][] = [];
  for (let s = desde; s < hasta && out.length < 64; s += periodo) {
    const e = Math.min(hasta, s + guion);
    // Un muñón no se pinta: mejor un aire más largo que un guión mocho (la línea queda pareja).
    if (e - s < guion * 0.35) break;
    out.push([punto(s), punto(e)]);
  }
  // Más corta que un guión: queda uno, del largo que haya (nunca una línea sin tinta).
  if (!out.length) out.push([punto(desde), punto(hasta)]);
  return out;
}

/** Los colores del aguayo que ya usa la casa, para las rayas del anillo. */
export const AGUAYO = [0xe93d9c, 0xffc629, 0x00a896] as const;

/** Cuánto dura el anuncio de la diana antes del impacto: la entrada de la mano del plan (`TIRADOR + MANO_PREPARA`) con un aire más. */
export const ANUNCIO_DIANA = 1.2;

/** Una raya del anillo: su ángulo, el radio donde nace y donde termina, y su color del aguayo (unidades del círculo). */
export interface Rayita {
  a: number;
  de: number;
  hasta: number;
  color: number;
}

/** Lo que se anuncia a la sala antes de un tiro: qué tiro viene, su pulso (0 a 1, muerto antes del golpe) y el anillo de rayas alrededor de la diana. */
export interface AnuncioDiana {
  tiro: Tiro;
  /** El pulso del anuncio: nace en cero, sube y muere antes de que el tiro aterrice. */
  pulso: number;
  /** El radio del anillo, en unidades del círculo: rodea a la canica sin tocarla. */
  anillo: number;
  /** Las rayas del anillo, alrededor de la diana. */
  rayas: Rayita[];
  /**
   * La línea punteada que dice QUÉ canica va a golpear (S28): los guiones parejos del idioma de la casa, desde la
   * canica de quien tira (`choque`) hasta la del enemigo que va a salir (`empuje.donde`), apartados del vidrio de las
   * dos para no montarse encima (`GUION_AIRE`). Negra y fina: se lee sobre la tierra y no tapa la escena.
   */
  linea: [Pun, Pun][];
}

/** El tramo del pulso que vive antes del aterrizaje: lo demás de la ventana queda sin pulso, sin salto (el anuncio muere antes del golpe). */
const PULSO_VIDA = 0.8;

/**
 * El anuncio de la canica que le va a tocar a la tirada: el plan ya fijó la diana de cada tiro
 * (`tiros[].diana`, en orden), así que la sala puede ver a cuál le va a pegar la pegadora. En la
 * ventana de la largada de ese tiro (`tiro.t - ANUNCIO_DIANA` a `tiro.t`), alrededor de la canica
 * golpeada se lee un anillo con rayas al aguayo que late con su pulso; al momento del impacto la
 * ventana cierra: la canica ya está siendo golpeada y el anillo sobra. Nunca la canica que gana:
 * su casi es un rodado, no un golpe (queda garantizado por doble llave: el plan jamás la anuncia,
 * y acá la guarda aparte). Toda la geometría sale del plan y del hash del tiro; sin `Math.random`.
 */
export function anuncioDeDiana(d: Pick<Datos, "tiros"> & { ganador: number }, t: number): AnuncioDiana | null {
  for (const tiro of d.tiros) {
    if (t < tiro.t - ANUNCIO_DIANA || t >= tiro.t) continue;
    // El casi es un rodado, no un golpe: la ganadora no se anuncia, también acá.
    if (tiro.diana === d.ganador) return null;
    const u = (t - (tiro.t - ANUNCIO_DIANA)) / ANUNCIO_DIANA;
    const i = d.tiros.indexOf(tiro);
    const fase = hashDe(i, 71) * Math.PI * 2;
    const anillo = CANICA_R * CANICA_ESCALA * 1.5;
    const largo = anillo * 0.3;
    return {
      tiro,
      pulso: u < PULSO_VIDA ? Math.sin((Math.PI * u) / PULSO_VIDA) : 0,
      anillo,
      rayas: Array.from({ length: 12 }, (_, j) => ({
        a: fase + (j * Math.PI * 2) / 12,
        de: anillo,
        hasta: anillo + largo,
        color: AGUAYO[j % AGUAYO.length] as number,
      })),
      linea: guionesDe(tiro.choque, tiro.empuje.donde, RADIO_VIDRIO * GUION_PASO, RADIO_VIDRIO * GUION_AIRE),
    };
  }
  return null;
}

/* --------------------------------------------------- el acercamiento a la ganadora */

/** Cuánto tarda la cámara en llegar de cerca: el mismo tramo del rodado del casi (en el 3D es `LLEGADA_TITILA`). */
export const CERCA_ENTRA = 2;
/** Cuánto tarda la cámara en soltar la toma de cerca antes del golpe. */
export const CERCA_VUELVE = 1.1;

/**
 * Cuánto manda el acercamiento a la canica que gana en el segundo `t` (0: la
 * cámara del director; 1: la toma de cerca). Entra con el rodado del casi,
 * la canica va hacia la tiza y la cámara la va a buscar y se queda con ella
 * mientras titila y gira, y suelta apenas a tiempo para que la coronación
 * caiga sobre el encuadre de siempre. Es la cuenta que comparten la cámara
 * del 3D y el velo de los chips del 2D: una sola, para las dos escenas.
 * Continua en los cuatro bordes, determinista, cosmética.
 */
export function cercaDe(d: Pick<Datos, "casi" | "duracion">, t: number): number {
  const t0 = d.casi.t;
  const t1 = t0 + CERCA_ENTRA;
  const suave = (x: number): number => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
  };
  if (t <= t0) return 0;
  if (t < t1) return suave((t - t0) / CERCA_ENTRA);
  // La toma se queda hasta el final: el show termina con la canica que gana en grande, sin volver al plano entero.
  return 1;
}

/* ------------------------------------- la persecución de la ganadora (S24) */

/** Cuánto tarda la toma en meterse detrás de la canica, y en soltarla después del golpe. */
export const PERSEC_ENTRA = 0.28;
export const PERSEC_SALE = 0.6;
/** Las rayitas de velocidad que el 2D dibuja detrás de la canica: cuántas, y cuánto vive la más larga. */
export const PERSEC_ESTELAS = 9;
export const PERSEC_ESTELA_VIDA = 0.22;

/** Una rayita de velocidad del 2D: dónde nace detrás de la canica, para dónde corre y cuánto vive. */
export interface Estela {
  /** Qué tan atrás de la canica arranca, en unidades del círculo. */
  atras: number;
  /** Cuánto se corre de costado. */
  lado: number;
  /** Lo que mide la rayita, hacia atrás. */
  largo: number;
  /** Cuánto vive, en segundos. */
  vida: number;
}

/** La toma de la ganadora: su canica, el rumbo del empuje y, para el 2D, las rayitas de la velocidad. */
export interface Persecucion {
  /** El peso de la toma: 0 fuera de la ventana, 1 durante el rodado. */
  peso: number;
  /** Dónde está la canica de la ganadora en este segundo. */
  p: Pun;
  /** El rumbo del empuje: hacia la canica del enemigo. */
  dir: Pun;
  /** Las rayitas de velocidad, para el 2D (el 3D pone la cámara en su lugar). */
  estelas: Estela[];
}

/**
 * La persecución de la ganadora (S24): el último turno, cuando adentro solo quedan ella y la rival, se mira desde
 * su lado. La ventana va de un suspiro antes de que la mano toque su canica (`tMano`) hasta un rato después del
 * golpe; el peso entra y sale suave, así la cámara no salta y el cierre del `casi` (S14) toma el relevo limpio.
 * Pura y determinista: la canica sale de `trayectoriaDe` y los números de las rayitas de la semilla fija.
 */
export function persecucionDe(
  d: Pick<Datos, "posiciones" | "tiros" | "casi" | "duracion">,
  t: number,
): Persecucion | null {
  const ultimo = d.tiros.at(-1);
  if (!ultimo) return null;
  const desde = ultimo.tMano - PERSEC_ENTRA;
  const hasta = ultimo.t + PERSEC_SALE;
  if (t < desde || t > hasta) return null;
  const suave = (x: number): number => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
  };
  const peso =
    t < ultimo.tMano ? suave((t - desde) / PERSEC_ENTRA) : t <= ultimo.t ? 1 : 1 - suave((t - ultimo.t) / PERSEC_SALE);
  const r = sembrar(0x9e3779b9);
  const estelas = Array.from({ length: PERSEC_ESTELAS }, () => ({
    atras: 0.06 + r() * 0.42,
    lado: (r() - 0.5) * 0.34,
    largo: 0.14 + r() * 0.26,
    vida: 0.1 + r() * (PERSEC_ESTELA_VIDA - 0.1),
  }));
  return { peso, p: trayectoriaDe(d, ultimo.mio, t).p, dir: { ...ultimo.empuje.dir }, estelas };
}

/* --------------------------------------------------- el nombre de la ficha (S33) */

/**
 * El nombre corto de una ficha: el primer nombre y las iniciales del resto ("Ana SV"), para que la etiqueta no tape
 * media escena cuando hay mucha gente. Un solo nombre queda entero; un nombre vacío, vacío.
 */
export function nombreCorto(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter((p) => p.length > 0);
  const primero = partes[0] ?? "";
  if (!primero) return "";
  const iniciales = partes.slice(1).map((p) => (p[0] ?? "").toUpperCase()).join("");
  return iniciales ? `${primero} ${iniciales}` : primero;
}

/** Una misma etiqueta desde la presentación hasta la última canica, aunque el homónimo ya haya salido. */
export function etiquetasDe(nombres: readonly string[], acortar: (s: string, max: number) => string): string[] {
  const clave = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();
  const { formas, ordinal } = planNombres(nombres);
  const cortos = nombres.map((s) => acortar(nombreCorto(s.normalize("NFC")), 20));
  const veces = new Map<string, number>();
  for (const s of cortos) veces.set(clave(s), (veces.get(clave(s)) ?? 0) + 1);
  const etiquetas = formas.map((f, i) => {
    const corto = cortos[i] as string;
    // Conservar las iniciales si distinguen y evitan agrandar otro nombre por un choque ajeno.
    const preferirCorto = nombres.length <= CANICAS_MAX || f[2].length > 20;
    if (preferirCorto && ordinal[i] === 1 && veces.get(clave(corto)) === 1 && !/\s[^\p{L}]/u.test(corto)) return corto;
    return acortar(f[2], 20);
  });

  // Reservar primero lo que se lee de verdad en S.chip. Un sufijo escrito a mano no desplaza un ordinal.
  const puestos = new Map<string, number>();
  etiquetas.forEach((s, i) => {
    const anterior = puestos.get(clave(s));
    if (anterior === undefined || ((ordinal[i] ?? 1) > 1 && ordinal[anterior] === 1)) puestos.set(clave(s), i);
  });
  return etiquetas.map((s, i) => {
    if (puestos.get(clave(s)) === i) return s;
    // Reservar espacio para el ordinal y la posición incluso si otro nombre ya trae esa marca.
    const repeticion = (ordinal[i] ?? 1) > 1 ? ` (${ordinal[i]})` : "";
    const base = s.slice(0, s.length - repeticion.length);
    let intento = 0;
    let visible: string;
    do {
      const marca = `${repeticion} #${i + 1}${intento ? "." + intento : ""}`;
      visible = acortar(base, 20 - marca.length) + marca;
      intento++;
    } while (puestos.has(clave(visible)));
    puestos.set(clave(visible), i);
    return visible;
  });
}
