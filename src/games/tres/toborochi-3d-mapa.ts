import type { Clave } from "../../personajes/clave";
import type { Geo } from "../pixi/toborochi-arbol";
import { perfil, type PerfilMapa } from "./camara";
import type { EntradaBase } from "./tipos";

/**
 * El Toborochi en 3D, la cuenta pura: del árbol que el plan 2D ya puso (cada flor en píxeles de la pantalla) al mundo 3D,
 * y la cámara que mira lo mismo que el director del 2D. Sin three.js ni DOM: se prueba en Node.
 *
 * El mundo. El 2D dibuja el árbol de frente, con la `y` de la pantalla hacia abajo. El 3D lo mira igual (de frente, casi
 * a la altura de la vista) y por eso la `y` del 2D es una **altura**: `Y = suelo - y`. La profundidad de cada flor sale de
 * un hash de su lugar en la copa (nunca de quién es ni de quién gana) y es chica, para que el árbol tenga volumen sin que
 * ninguna se vea más grande que otra. La alfombra de abajo es el piso que viene hacia quien mira: lo que el 2D pone en la
 * franja de la alfombra, el 3D lo apoya en el piso a la profundidad en que la cámara en reposo lo ve en ese mismo lugar
 * de la pantalla (`aMundo`), así los nombres de la alfombra y las flores tendidas quedan juntos como en el 2D.
 *
 * La cámara. Mira al mismo punto que el director del 2D, a la distancia que encuadra lo mismo. Encima de eso solo suma
 * altura y un giro chico, y de la hora del show: nunca de quién gana.
 */

/** Cuántos píxeles de profundidad (en proporción al alto de la pantalla) tiene la copa de lado a lado. */
export const PROF_COPA = 0.05;
/** El campo de visión, igual que el de la carrera. */
export const FOV = (36 * Math.PI) / 180;

/** Una flor tal como el 2D la dejó en este cuadro, en píxeles de la pantalla. */
export interface FlorE {
  /** El centro de la flor y su giro sobre la pantalla (el que el 2D ya calculó con el viento, el temblor y la caída). */
  x: number;
  y: number;
  rot: number;
  /** El tamaño: 0 cerrada, 1 abierta; con el golpe, crece. */
  escala: number;
  /** Ya llegó a la alfombra. */
  suelo: boolean;
  /** Cuánto de su caída hizo, de 0 a 1 (0 si todavía está en el árbol). */
  cae: number;
  /** Cuánto brilla, de 0 a 1: la que se enciende cuando el colibrí toma de ella. */
  brillo: number;
  /** Dónde estaría en la copa en este cuadro, aunque ya se haya soltado: de ahí sale su bajada. */
  ox: number;
  oy: number;
  /** Dónde pisa su persona en la ronda, al pie del árbol. Se llena recién cuando se suelta. */
  px: number;
  py: number;
  /** En qué carril baja: quienes se cruzarían van uno más adelante que el otro. */
  carril: number;
  /** Hace cuántos segundos aterrizó. */
  hace: number;
  /** Cuánto se le aflojó la flor, de 0 a 1, justo antes de soltarse, y hace cuántos segundos se soltó, o -1. */
  suelta: number;
  solto: number;
  /** Cuánto cuelga su persona de un pétalo, de 0 (sentada) a 1. */
  cuelga: number;
  /** Cuánto se paró a festejar en su flor, de 0 a 1. Es 0 hasta que el colibrí toma de ella. */
  gana: number;
  /** Cuánto saluda, de 0 a 1: la nombran en la brisa del principio. */
  saluda: number;
  /** Su lugar en la copa unitaria: de ahí sale su profundidad. */
  u: number;
  v: number;
  /** Dónde se prende su ramita a la rama (la rama a la altura de su abanico), o NaN si ya no tiene. */
  rx: number;
  ry: number;
}

export interface RamaE {
  /** El extremo de la rama en la pantalla (el pie es `geo.cx`, `geo.copa.base`). */
  x1: number;
  y1: number;
  /** 1 entera, 0 desvanecida (la rama que se quedó sin flores). */
  alfa: number;
}

export interface ColibriE {
  visible: boolean;
  x: number;
  y: number;
  /** 1 mira a la derecha, -1 a la izquierda, y en el medio se está dando vuelta. */
  mira: number;
  /** 1 quieto en su rama, 0 en el aire. */
  posado: number;
  /** Cuántos píxeles mide una unidad del dibujo del colibrí. */
  escala: number;
  /** 0 quieto, 1 aleteo a pleno. */
  aleteo: number;
  /** Cuánto adelante de la flor vuela, en radios de flor (negativo: atrás de la copa). Es igual para las dos visitas. */
  prof: number;
}

/** Lo que el 3D recibe en cada cuadro además de lo común: lo que el 2D ya puso, y nada de quién gana hasta el golpe. */
export interface EntradaToborochi extends EntradaBase {
  geo: Geo;
  n: number;
  /** La persona de cada flor, en el orden de la lista. Vacío, solo las flores. */
  claves: readonly Clave[];
  /** Quienes siguen en el árbol al final, por su puesto en la lista. Es solo para armar sus muñecos con el mundo: no se dibuja nada con esto antes. */
  quedan: readonly number[];
  flores: FlorE[];
  ramas: RamaE[];
  colibri: ColibriE;
  /** La fuerza del viento, de 0 a 1; por dónde va el frente (-1 si no hay ráfaga) y de qué ráfaga. */
  viento: number;
  frente: number;
  olaJ: number;
  /** Cuánto se nubla el cielo (solo el cielo), de 0 a 1. */
  nube: number;
  /** Segundos desde el golpe (-1 antes), y la hora en que quedan dos. */
  tau: number;
  tQuedan0: number;
  /** La hora en que el colibrí mete el pico (desde ahí la cámara se va sobre quien gana): solo para los medidores. */
  tPico: number;
  /** Quién gana, recién cuando cae el golpe (-1 antes). */
  ganador: number;
  /** De qué flor está tomando el colibrí en el silencio (-1 hasta que mete el pico en la última). */
  elige: number;
  /** Cuántos premios hay, desde que el colibrí levanta vuelo (0 antes). */
  premios: number;
  /** Hasta dónde llega la luz adentro del tronco, de 0 a 1 (`luzDelArbol`). */
  luz: number;
  /** Cuánto se apaga todo lo demás en el silencio, de 0 a 1. */
  apaga: number;
}

/** Lo que `pantallaDe` devuelve para una persona: (x, y) es su punto más alto, con su flor, y `alto` lo que mide de arriba abajo. */
export interface PantallaFlor {
  x: number;
  y: number;
  alto: number;
}

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
export const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};

/** La distancia de la cámara al árbol, en píxeles del dibujo, con la pantalla de alto `h` y sin acercamiento. */
export const distanciaDe = (h: number): number => h / (2 * Math.tan(FOV / 2));

/** La mayor profundidad de una flor hacia cada lado, en píxeles. */
export const profMax = (h: number): number => PROF_COPA * h;

/**
 * La profundidad de una flor: un hash de su lugar en la copa más una panza suave (el centro un poco más adelante).
 * Nunca depende de quién está en la flor. Entre -1 y 1 veces `profMax`.
 */
export function profundidadDe(u: number, v: number, h: number): number {
  const a = Math.floor((u + 1) * 500) * 7919 + Math.floor(v * 1000) * 104729;
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ 0x165667b1;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  const r = ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  const panza = 1 - u * u;
  return profMax(h) * (0.55 * (r * 2 - 1) + 0.45 * (panza * 2 - 1) * 0.5);
}

/** Un punto del 2D en el mundo 3D, en píxeles del dibujo: `X` a lo ancho, `Y` la altura sobre el piso, `Z` hacia quien mira. */
export interface PuntoMundo {
  X: number;
  Y: number;
  Z: number;
  /** Cuánto se achica lo que está ahí para verse del mismo tamaño que en el 2D (1 en el árbol; menos en la alfombra, que viene hacia la cámara). */
  k: number;
}

/**
 * De un punto de la pantalla 2D (`x`, `y`) al mundo. Por encima del suelo del árbol, es el plano del árbol con su
 * profundidad `dz`. Por debajo, la alfombra: el piso, a la profundidad en que la cámara en reposo lo vería en esa `y`
 * (la cámara está a la altura de `cy0` sobre el piso `suelo`), y corrido hacia el centro para caer en la misma `x`.
 */
export function aMundo(g: Geo, D: number, x: number, y: number, dz: number): PuntoMundo {
  if (y <= g.suelo) {
    // La profundidad se apaga hacia el suelo, para que una flor que cae se junte con la alfombra sin un salto.
    const m = c01((g.suelo - y) / Math.max(1, g.copa.alto * 0.3));
    return { X: x, Y: g.suelo - y, Z: dz * m, k: 1 };
  }
  const cy0 = (g.top + g.bottom) / 2;
  const Hc = Math.max(1, g.suelo - cy0);
  const d = Math.max(Hc, y - cy0);
  const k = Hc / d;
  return { X: g.cx + (x - g.cx) * k, Y: 0, Z: D * (1 - k), k };
}

/** La altura de la cámara sobre el horizonte en el show: entra un poco más arriba y baja; con el golpe, un contrapicado leve. */
export function elevacionEn(t: number, tau: number): number {
  return 0.17 * (1 - suave(t / 2.6)) - 0.07 * suave(tau / 0.6);
}

/** El giro de la cámara alrededor del árbol: desde «quedan dos», dos grados y medio hacia un lado fijo (el mismo siempre). */
export function azimutEn(t: number, tQuedan0: number): number {
  return 0.045 * suave((t - tQuedan0) / 2.2);
}

/** El perfil de la cámara de este cuadro: mira a la altura que el director mira, a la distancia que encuadra lo mismo. */
export function perfilEn(e: Pick<EntradaToborochi, "t" | "tau" | "tQuedan0" | "geo" | "cam">): PerfilMapa {
  return perfil({
    zc: 1,
    elevacion: elevacionEn(e.t, e.tau),
    azimut: azimutEn(e.t, e.tQuedan0),
    acerca: 1,
    tam: 1,
    // El centro de la cámara 2D es una `y` de pantalla; en el 3D es la altura sobre el piso.
    altoMira: e.geo.suelo - e.cam.y,
    pieMira: 0,
  });
}

/** La cámara del director, lista para el motor: sin la inclinación de la escena (el horizonte queda quieto, con tope de dos grados). */
export function camaraParaMotor(c: EntradaBase["cam"]): EntradaBase["cam"] {
  const tope = (2 * Math.PI) / 180;
  return { ...c, y: 0, rot: Math.max(-tope, Math.min(tope, c.rot || 0)) };
}

/** Una entrada vacía, con los arreglos ya armados: el 2D la llena en cada cuadro sin crear nada. */
export function entradaVacia(n: number, geo: Geo, claves: readonly Clave[] = []): EntradaToborochi {
  return {
    t: 0,
    w: geo.w,
    h: geo.h,
    u: 1,
    cam: { x: geo.w / 2, y: (geo.top + geo.bottom) / 2, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    geo,
    n,
    claves,
    quedan: [],
    flores: Array.from({ length: n }, () => ({ x: 0, y: 0, rot: 0, escala: 0, suelo: false, cae: 0, brillo: 0, ox: 0, oy: 0, px: 0, py: 0, carril: 0, hace: 0, suelta: 0, solto: -1, cuelga: 0, gana: 0, saluda: 0, u: 0, v: 0, rx: Number.NaN, ry: Number.NaN })),
    ramas: [],
    colibri: { visible: false, x: 0, y: 0, mira: 1, posado: 0, escala: 10, aleteo: 0, prof: 0 },
    viento: 0,
    frente: -1,
    olaJ: -1,
    nube: 0,
    tau: -1,
    tQuedan0: Number.POSITIVE_INFINITY,
    tPico: Number.POSITIVE_INFINITY,
    ganador: -1,
    elige: -1,
    premios: 0,
    luz: 0,
    apaga: 0,
  };
}

/** Qué parte de la bajada va en `v`, de 0 a 1: la flor hace de paracaídas, así que baja pareja, y solo arranca y toca el piso con suavidad. */
export function bajada(v: number): number {
  const x = c01(v), A = 0.16, B = 0.22, V = 1 / (1 - (A + B) / 2);
  if (x < A) return (V * x * x) / (2 * A);
  if (x <= 1 - B) return V * (x - A / 2);
  return 1 - (V * (1 - x) * (1 - x)) / (2 * B);
}

/**
 * Cuánto se lleva la mirada de los demás quien baja, de 0 a 1: entra cuando se suelta y se va cuando está por pisar el pasto. Sale de su
 * hora y no del cuadro anterior: de una persona a la otra las cabezas giran, y nunca saltan.
 */
export const seLlevaLaMirada = (f: Pick<FlorE, "suelo" | "solto" | "cae" | "gana">): number =>
  f.suelo || f.solto < 0 || f.cae <= 0 || f.cae >= 1 || f.gana > 0 ? 0 : suave(f.solto / 0.3) * (1 - suave((f.cae - 0.8) / 0.2));

/** La fiesta del golpe a la hora `tau` (los segundos desde que cae, o menos de cero si todavía no). */
export interface FiestaE {
  /** Cuánto se encendió la copa, de 0 a 1. */
  copa: number;
  /** Los segundos que llevan abriéndose los frutos. */
  frutos: number;
  /** Cuánto festejan los que bajaron, de 0 a 1. */
  festejan: number;
  /** El sombrero de la persona `i`: cuánto subió, en radios de flor, y cuánto giró. Sube y vuelve a su cabeza. */
  sombrero(i: number): { alto: number; vuelta: number };
}
const QUIETO = { alto: 0, vuelta: 0 };
export function fiestaEn(tau: number): FiestaE {
  const hay = tau >= 0;
  return {
    copa: hay ? suave(tau / 0.3) : 0,
    frutos: hay ? Math.max(0, tau - 0.12) : 0,
    festejan: hay ? suave(tau / 0.3) : 0,
    sombrero(i) {
      const h = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, va = tau - 0.04 - 0.3 * h, dura = 1.25 + 0.35 * h;
      if (va <= 0) return QUIETO;
      const u = (va % dura) / dura;
      return { alto: (1.1 + 0.9 * h) * 4 * u * (1 - u), vuelta: u * Math.PI * 2 * (h > 0.5 ? 1 : -1) };
    },
  };
}

/**
 * Un punto del mundo traído más cerca de quien mira, por la línea de la mirada, hasta quedar delante de `z`. Se ve en el mismo lugar, y
 * con `mide` también del mismo tamaño. Si ya está delante, queda donde está. Nunca llega a menos de un tercio del camino al ojo.
 */
export function porLaMirada(ojo: readonly [number, number, number], [X, Y, Z]: readonly [number, number, number], z: number): { X: number; Y: number; Z: number; mide: number } {
  const lejos = ojo[2] - Z, mide = z > Z && lejos > 0 ? Math.max(1 / 3, Math.min(1, (ojo[2] - z) / lejos)) : 1;
  return { X: ojo[0] + (X - ojo[0]) * mide, Y: ojo[1] + (Y - ojo[1]) * mide, Z: ojo[2] - lejos * mide, mide };
}
