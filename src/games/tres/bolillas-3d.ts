import {
  AdditiveBlending, BackSide, BufferGeometry, CircleGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial,
  type Material, MeshLambertMaterial, MeshPhongMaterial, Object3D, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, Vector3,
} from "three";
import type { Basura } from "./motor";
import { definir3D } from "./motor";
import { crearAmbiente } from "./escena";
import { crearGeometrias, Materiales, pieza, type Geometrias } from "./figuras";
import { hash } from "./ids";
import { perfilFiel, type Mapa, type PerfilMapa, type Pose3D } from "./camara";
import type { EntradaBase, Fabrica3D, Lanzador, Montaje3D } from "./tipos";
import {
  CANICA_R, CIRCULO_R, PEGADORA_DIST, TIZA_DE, contactoDe, unitarioDe,
  type Datos, type Mapeo, type Pun, type Tiro,
} from "../pixi/bolillas-plan";
import {
  dibujoDe, anuncioDeDiana, coloresCanica, tizaCirculo, AGUAYO, CANICA_ESCALA, RADIO_MANO, RADIO_VIDRIO, lejos3D, SEMILLA_FIJA, type ArteCanica,
} from "../pixi/bolillas-arte";
/**
 * Bolillas en 3D: la troya de verdad, la tierra con su relieve, el círculo de yeso, las canicas de vidrio y la mano
 * con el agarre ñati que suelta cada tiro. El plan puro (`pixi/bolillas-plan.ts`) decide todo: esta vista solo dibuja
 * lo que el plan ya puso, cuadro a cuadro, y suena cuando las canicas chocan (el clic de la casa, mudo incluido).
 * No guarda nada que cambie lo que pasa: cada cuadro es función de la hora `t` y del plan que le pasa el 2D.
 *
 * Todo el mundo vive en un grupo (`mundo`) medido en **unidades del círculo** (la tiza queda a `CIRCULO_R`): el grupo
 * se apoya donde el 2D puso el círculo con la cuenta de la casa (`lugarDelMundo`, `mapa.a3D`), así las canicas caen
 * donde el plan las sembró y los nombres, que siguen siendo de PixiJS, se apoyan encima con la misma proyección.
 *
 * El cableado es el de la casa (`src/games/tres/README.md`): este archivo se registra solo (el registro de
 * `registro.ts` descubre todo `*-3d.ts` que exporte `lanzador3D`), y Bolillas ya entró a `JUEGOS_CON_3D`: se ve en 3D
 * por defecto en todo equipo que lo permite, como los demás juegos de la lista (`?motor=3d` solo lo fuerza en los juegos
 * que no están). El enchufe del otro lado es `bolillasPixi3D` en `pixi/bolillas.ts` (el patrón de `guajojo` y
 * `toborochi`: `anfitrion3D` con lienzo transparente y la `EntradaBolillas` de cada cuadro). Si ese enchufe faltara,
 * `lanzador3D` devuelve el juego en 2D y nada se rompe.
 */

/* ===================================================================== lo que el 2D le pasa */

/**
 * La entrada de cada cuadro: lo de siempre (`EntradaBase`) más el plan y el mapeo del círculo. El 2D la arma una vez
 * y la va llenando (`Object.assign(en, entradaBase(S, t))`, como el guajojo), sin crear objetos nuevos por cuadro.
 */
export interface EntradaBolillas extends EntradaBase {
  /** El plan de la ronda (los `datos` del plan), o null mientras no esté. */
  plan: Datos | null;
  /** Cómo cae el círculo en el mundo del 2D: el `mapeo` de la escena (centro y píxeles por unidad del círculo). */
  mapeo: Mapeo;
}

/** La entrada vacía, para armar la escena antes del primer plan (la llena el 2D cuadro a cuadro). */
export function entradaBolillasVacia(): EntradaBolillas {
  return {
    t: 0, w: 0, h: 0, u: 1,
    cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    plan: null,
    mapeo: { cx: 0, cy: 0, e: 100 },
  };
}

/* ===================================================================== las cuentas puras (se prueban en Node) */

/** Lo que dura el vuelo de la mano de afuera antes de tocar mi canica (igual que el 2D): cosmética, no el reloj. */
export const TIRADOR = 0.55;
/** Lo que tarda el tiro en frenar después del golpe (igual que el 2D). */
export const T_DESVIO = 0.45;
/** Lo que la canica que gana tarda en llegar a la orilla desde el roce (el `2` de `trayectoriaDe`). */
export const LLEGADA_TITILA = 2;
/** Cuánto titila, en radianes: se ve, no decide. */
export const TEETER_ALTO = 0.25;
/** El vaivén del titileo, en radianes por segundo. */
export const TEETER_FRECUENCIA = 12;
/** La elevación de la cámara: desde arriba, para que el círculo se lea como círculo. */
export const ELEVACION = 0.93;
/**
 * El radio dibujado de una canica: el mismo vidrio que dibuja el 2D (`RADIO_VIDRIO`), que es el que usa el plan para que
 * nada se encime. Hasta el 13 de diciembre de 2026 el 3D tomaba `CANICA_R * CANICA_ESCALA`, que en el 2D es el
 * diámetro: dibujaba cada canica al doble y en todas las rondas se encimaban (en los empujes, hasta un 49 %).
 */
export const R_DIBUJO = RADIO_VIDRIO;
/** El radio dibujado de la canica de la mano: el del 2D (`RADIO_MANO`), un pelo más chica que las demás. */
export const R_MANO_3D = RADIO_MANO;
/**
 * A qué distancia del centro de mi canica se frena la de la mano en el 3D: la suma de los dos radios que dibuja esta
 * vista, con los vidrios pegados y nunca encima. Con los radios del plan es el contacto del plan (`CONTACTO_MANO`).
 */
export const CONTACTO_MANO_3D = R_DIBUJO + R_MANO_3D;
/**
 * La mano se modeló alrededor de una canica de radio 0,085: va del tamaño de su canica, así
 * el agarre ñati sigue calzando y la mano no tapa la tiza.
 */
export const MANO_ESCALA = R_MANO_3D / 0.085;
/** Cuánto adelante de la palma va la canica en el agarre, con la mano en su tamaño de modelo. */
const AGARRE = 0.05;
const FOV = (32 * Math.PI) / 180;
/**
 * Dónde queda el grupo del mundo en el espacio 3D: la cuenta de la casa lleva el centro del círculo del 2D, y la
 * escala pasa de unidades del círculo a unidades del mundo (en profundidad, estirada por `zc` como en todo el 3D).
 */
export function lugarDelMundo(mapa: Mapa, m: Mapeo): { px: number; pz: number; K: number; Kz: number } {
  const [px, , pz] = mapa.a3D(m.cx, m.cy, 0);
  return { px, pz, K: m.e * mapa.s, Kz: m.e * mapa.s * mapa.perfil.zc };
}

/**
 * El perfil de cámara de Bolillas: desde arriba, fiel a las proporciones del piso del 2D. Mira a la altura del centro de las
 * canicas (`alto`, en píxeles del mundo), así cada una cae donde el director la puso y el cartel nunca le queda encima. `pie`
 * corre la escena apenas hacia arriba, en píxeles de la pantalla: por eso se divide por el acercamiento.
 */
export const perfilBolillas = (o: { u: number; zoom: number; parada: boolean; alto: number } = { u: 1, zoom: 1, parada: false, alto: 0 }): PerfilMapa =>
  perfilFiel(ELEVACION, { fov: FOV, acerca: lejos3D(o.parada), tam: 1, altoMira: o.alto, pieMira: (o.parada ? 0 : 20 * o.u) / Math.max(0.3, o.zoom) });

export type EstadoTiro = "ida" | "desvio";

/** Dónde está la canica de la mano durante su tiro: la ida hasta el primer choque y el desvío hasta su freno. */
export interface PoseTiro {
  x: number;
  y: number;
  estado: EstadoTiro;
  /** El avance en el tramo (0 a 1): lo recorrido, que en el desvío frena como en el 2D. */
  f: number;
}

/** Dónde toca la canica de la mano a la mía en el 3D: sobre su rumbo de ida, a la suma de los radios de esta vista. */
export const contactoDe3D = (tiro: Pick<Tiro, "desde" | "choque">): Pun => contactoDe(tiro.desde, tiro.choque, CONTACTO_MANO_3D);

/**
 * La pose de la mano en el segundo `t`, puntada por puntada del plan (S23): en la largada está en `desde`, en
 * `tiro.tMano` toca **mi** canica (el primer choque de la cadena, no la del enemigo) con los dos vidrios pegados
 * (`contactoDe3D`: los radios que dibuja el 3D, nunca encima), y al final del desvío queda en `mano.hasta`, frenando
 * como en el 2D. Fuera de la ventana no hay tiro (null). Sin azar: todo sale de `t` y del plan.
 */
export function poseTiro(tiro: Tiro, t: number, vuelo = TIRADOR, desvio = T_DESVIO): PoseTiro | null {
  if (t < tiro.tMano - vuelo || t > tiro.tMano + desvio) return null;
  const contacto = contactoDe3D(tiro);
  if (t <= tiro.tMano) {
    const f = Math.min(1, Math.max(0, (t - (tiro.tMano - vuelo)) / vuelo));
    return {
      x: tiro.desde.x + (contacto.x - tiro.desde.x) * f,
      y: tiro.desde.y + (contacto.y - tiro.desde.y) * f,
      estado: "ida",
      f,
    };
  }
  const u = Math.min(1, (t - tiro.tMano) / desvio);
  // Se corre y se frena con el mismo andar que el 2D (`alisar` del arte): arranca quieta mientras mi canica sale. El
  // avance es lo recorrido del tramo, así el rodado gira lo que la canica anda.
  const f = u * u * (3 - 2 * u);
  return {
    x: contacto.x + (tiro.mano.hasta.x - contacto.x) * f,
    y: contacto.y + (tiro.mano.hasta.y - contacto.y) * f,
    estado: "desvio",
    f,
  };
}

/** El tiro cuya mano se ve en el segundo `t`: desde un rato antes de soltar hasta un rato después del desvío. */
export function tiroDeLaMano(tiros: readonly Tiro[], t: number): Tiro | undefined {
  return tiros.find((tiro) => t >= tiro.tMano - TIRADOR - 0.45 && t <= tiro.tMano + T_DESVIO + 0.25);
}

/** Dónde está la mano en el segundo `t`: detrás de `desde`, sobre su rumbo de ida, y cómo se arma y suelta. */
export function manoDe3D(tiro: Tiro, t: number): { x: number; y: number; dir: Pun } {
  const dir = unitarioDe({ x: tiro.choque.x - tiro.desde.x, y: tiro.choque.y - tiro.desde.y });
  const suelte = tiro.tMano - TIRADOR;
  let atras: number;
  if (t < suelte - 0.15) atras = 0.16 - 0.07 * suave((t - (suelte - 0.45)) / 0.3);
  else if (t < suelte) atras = 0.09 + 0.05 * suave((t - (suelte - 0.15)) / 0.15);
  else atras = 0.14 + 0.06 * suave((t - suelte) / 0.2);
  atras *= MANO_ESCALA;
  return { x: tiro.desde.x - dir.x * atras, y: tiro.desde.y - dir.y * atras, dir };
}

/**
 * La canica de la mano en el segundo `t`: en el agarre hasta que la mano la suelta, después la pose del plan
 * (`poseTiro`), y en el último tramo del desvío se apaga como en el 2D. Después no se ve: ya no vuelve a la mano.
 */
export function canicaDeMano3D(tiro: Tiro, t: number): { x: number; y: number; velo: number; pose: PoseTiro | null } | null {
  const pose = poseTiro(tiro, t);
  if (pose) {
    const u = pose.estado === "desvio" ? Math.min(1, (t - tiro.tMano) / T_DESVIO) : 0;
    return { x: pose.x, y: pose.y, velo: u < 0.6 ? 1 : Math.max(0, 1 - (u - 0.6) / 0.4), pose };
  }
  if (t > tiro.tMano) return null;
  const mano = manoDe3D(tiro, t);
  return { x: mano.x + mano.dir.x * AGARRE * MANO_ESCALA, y: mano.y + mano.dir.y * AGARRE * MANO_ESCALA, velo: 1, pose: null };
}

/** Las ventanas del turno (S23), en los segundos del plan: cuándo la mano suelta, toca mi canica y la cadena sigue. */
export interface VentanaCadena {
  /** La mano suelta la canica de afuera (`tiro.tMano - TIRADOR`). */
  suelte: number;
  /** La mano toca mi canica: el primer choque. */
  tMano: number;
  /** Mi canica golpea a la del enemigo: el segundo choque, y la salida. */
  t: number;
  /** La mano se frena después del primer choque. */
  finMano: number;
  /** La canica del enemigo cruza la tiza. */
  tiza: number;
}

/** Las horas del turno, todas del plan: la escena no vuelve a medir la cadena por su cuenta. */
export function ventanaCadena(tiro: Tiro): VentanaCadena {
  return {
    suelte: tiro.tMano - TIRADOR,
    tMano: tiro.tMano,
    t: tiro.t,
    finMano: tiro.tMano + T_DESVIO,
    tiza: tiro.t + tiro.salida.vuelo,
  };
}

/** Lo que rueda una canica: sobre qué eje del piso (`y` es la profundidad) y cuántos radianes. */
export interface Rodado {
  eje: Pun;
  giro: number;
}

/**
 * El rodado de una canica que va de `de` a `a`: el eje perpendicular al viaje, en el plano del piso, y los radianes
 * que rueda, la distancia recorrida sobre su radio, sin patinar. `f` es el avance del tramo (0 a 1, recortado);
 * sin viaje no hay giro. Puro y determinista: la escena solo lo aplica al quaternion.
 */
export function rodadoDe(de: Pun, a: Pun, f: number, radio = R_DIBUJO): Rodado {
  const dx = a.x - de.x;
  const dy = a.y - de.y;
  const largo = Math.hypot(dx, dy);
  const eje = largo > 1e-9 ? { x: dy / largo, y: -dx / largo } : { x: 0, y: 1 };
  const k = Math.min(1, Math.max(0, f));
  return { eje, giro: (k * largo) / Math.max(1e-9, radio) };
}

/**
 * El rodado de la canica del asiento `slot` en el segundo `t` (S21/S23): la del enemigo gira al cruzar la tiza y
 * mi canica gira mientras el empuje la lleva de `choque` a `empuje.hasta`; en la hora del segundo choque se frena
 * y se queda quieta (null). La misma ley de `trayectoriaDe` (el plan), aplicada al dibujo.
 */
export function rodadoDelTurno(d: Pick<Datos, "tiros">, slot: number, t: number, radio = R_DIBUJO): Rodado | null {
  const salida = d.tiros.find((x) => x.slot === slot);
  if (salida && t >= salida.t) {
    const f = salida.salida.vuelo > 1e-9 ? Math.min(1, (t - salida.t) / salida.salida.vuelo) : 1;
    return rodadoDe(salida.empuje.donde, salida.salida.tiza, f, radio);
  }
  // El último empuje de esta canica que ya empezó (los turnos pueden repetir): el mismo que dibuja `trayectoriaDe`.
  let empuje: Tiro | undefined;
  for (const tiro of d.tiros) {
    if (tiro.mio !== slot) continue;
    if (t < tiro.tMano) break;
    empuje = tiro;
  }
  if (!empuje || t >= empuje.t) return null;
  const f = empuje.t > empuje.tMano ? (t - empuje.tMano) / (empuje.t - empuje.tMano) : 1;
  const suaveRodado = f * f * (3 - 2 * f);
  return rodadoDe(empuje.choque, empuje.empuje.hasta, suaveRodado, radio);
}

/**
 * Cuánto titila una canica apoyada en la tiza, en radianes: el vaivén de la lección del sapo, un envolvente de seno
 * que nace y muere en cero, así no hay salto ni de entrada ni de salida, y dentro titila de verdad. Sin azar.
 */
export function titileo(t: number, t0: number, t1: number, alto = TEETER_ALTO, frec = TEETER_FRECUENCIA): number {
  if (!(t1 > t0)) return 0;
  const u = (t - t0) / (t1 - t0);
  if (u <= 0 || u >= 1) return 0;
  return alto * Math.sin(Math.PI * u) * Math.sin((t - t0) * frec);
}

/**
 * El titileo de la canica que gana: empieza cuando llega a la orilla (`casi.t + LLEGADA_TITILA`, el mismo tramo que
 * anima `trayectoriaDe`) y muere exactamente con el golpe del cartel. Determinista, cero en los dos bordes.
 */
export function teeterDelCasi(d: Pick<Datos, "casi" | "duracion">, t: number): number {
  return titileo(t, d.casi.t + LLEGADA_TITILA, d.duracion);
}

/** De la cámara `a` a la `b` con peso `w` (0: `a`; 1: `b`), en línea recta: sin saltos (la lección de la moneda del sapo). */
export function mezclarPose(a: Pose3D, b: Pose3D, w: number): Pose3D {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const l = (x: number, y: number): number => x + (y - x) * w;
  return {
    pos: [l(a.pos[0], b.pos[0]), l(a.pos[1], b.pos[1]), l(a.pos[2], b.pos[2])],
    mira: [l(a.mira[0], b.mira[0]), l(a.mira[1], b.mira[1]), l(a.mira[2], b.mira[2])],
    fov: l(a.fov, b.fov),
    giro: l(a.giro, b.giro),
  };
}

/* --------------------------------------------------- el estallido de pelea (S22) */

/** Los dos choques de la cadena: la mano contra mi canica (el suave) y mi canica contra la del enemigo (el grande). */
export type GolpeCadena = "mano" | "enemigo";
/** Cuánto vive el estallido de pelea de cada choque, en segundos: el grande dura más (y los dos son un parpadeo, S26). */
export const ESTALLIDO_MANO = 0.28;
export const ESTALLIDO_ENEMIGO = 0.42;
/** Las puntas de la estrella del destello y las líneas de velocidad que radian del impacto. */
export const ESTRELLA_PUNTAS = 8;
export const LINEAS_N = 12;
/** Lo más que se sacude la vista, en unidades del círculo: un temblor de pelea, no un salto de encuadre. */
export const SACUDIDA_MAX = 0.035;
/**
 * El tamaño del estallido 3D (S26), medido en canicas dibujadas (`R_DIBUJO`): la estrella no pasa de dos canicas de
 * ancho y ninguna línea se va más allá del alcance, el golpe se lee alrededor de la canica golpeada, no encima del
 * círculo ni del cartel. Los topes valen aunque la receta se retoque.
 */
export const ESTALLIDO_RADIO_TOPE = 2;
export const ESTALLIDO_ALCANCE_TOPE = 2.2;
/** Los velos del estallido (S26: suaves, no una nube blanca): el plato del centro, las puntas y las líneas. */
export const ESTALLO_VELO_CENTRO = 0.5;
export const ESTALLO_VELO_PUNTA = 0.7;
export const ESTALLO_VELO_LINEA = 0.6;
/** Cuánto vive el destello del vidrio sobre la canica golpeada (S13): un parpadeo corto (S26). */
export const DESTELLO_VIDA = 0.2;
/** Lo más que crece el destello del vidrio, en radios dibujados: el gemelo del `flashDe` del 2D (S26). */
export const DESTELLO_RADIO_TOPE = 1.5;
export const DESTELLO_ALFA = 0.5;

/**
 * El destello del vidrio sobre la canica golpeada (S13) en su avance `u` (0 al golpe, 1 ya apagado): dónde flota, cuánto
 * mide y cuánto se ve. S26 lo achicó y lo aclaró, antes era un globo blanco de casi tres canicas de radio encima del
 * círculo, así que ahora el golpe se lee alrededor de la canica y no encima de la escena. Puro y determinista.
 */
export function destelloDe(u: number, radio = R_DIBUJO): { alto: number; r: number; alfa: number } {
  const k = Math.min(1, Math.max(0, u));
  const s = Math.sin(Math.PI * k);
  return {
    alto: radio * (1 + 0.4 * s),
    r: Math.min(radio * DESTELLO_RADIO_TOPE, radio * (1 + 0.45 * s)),
    alfa: DESTELLO_ALFA * (1 - k),
  };
}

/** Una punta de la estrella: su ángulo y su largo (unidades del círculo). */
export interface PuntoEstrella {
  a: number;
  largo: number;
}

/** Una línea de velocidad: su ángulo, dónde nace y dónde muere (unidades del círculo). */
export interface LineaVelocidad {
  a: number;
  de: number;
  hasta: number;
}

/** Lo que se dibuja en un choque (S22): estrella, líneas de velocidad y micro-sacudida, todo del plan y del hash. */
export interface Estallido {
  golpe: GolpeCadena;
  tiro: Tiro;
  /** La hora del choque. */
  t0: number;
  /** El punto del choque, en unidades del círculo. */
  x: number;
  y: number;
  edad: number;
  vida: number;
  /** El avance del estallido (0 en el choque, tiende a 1 al morir). */
  u: number;
  /** El rumbo del choque: para donde sale lo golpeado. */
  dir: Pun;
  /** El radio de la estrella ya crecida. */
  radio: number;
  /** El velo de la estrella y las líneas (1 al choque, 0 al morir). */
  velo: number;
  puntas: PuntoEstrella[];
  lineas: LineaVelocidad[];
  /** La micro-sacudida de la vista en este instante. */
  sacudida: Pun;
}

/** La receta de cada choque: cuánto vive, cuánto mide su estrella y cuánto sacude (el grande manda, S26 los achicó). */
const RECETA: Record<GolpeCadena, { vida: number; sacudida: number; semilla: number; radio: (tiro: Tiro) => number }> = {
  mano: {
    vida: ESTALLIDO_MANO,
    sacudida: SACUDIDA_MAX * 0.4,
    semilla: 0x51a3,
    radio: () => R_DIBUJO * 0.75,
  },
  enemigo: {
    vida: ESTALLIDO_ENEMIGO,
    sacudida: SACUDIDA_MAX,
    semilla: 0x2e17,
    radio: (tiro) => R_DIBUJO * (1.1 + 0.3 * tiro.salida.fuerza),
  },
};

/**
 * El estallido de pelea de un choque de la cadena en el segundo `t` (S22): el de la mano pega suave en `choque` a
 * la hora `tMano`; el grande pega en `empuje.donde` a la hora `t`, con la estrella más grande y la vida más larga.
 * Las puntas, las líneas y el temblor salen del hash de la hora del choque y de la geometría del plan: la misma
 * tirada estalla igual en cualquier equipo, y nada decide nada. Null fuera de la ventana del choque.
 */
export function estallidoDe(tiro: Tiro, golpe: GolpeCadena, t: number): Estallido | null {
  const rec = RECETA[golpe];
  const t0 = golpe === "mano" ? tiro.tMano : tiro.t;
  const edad = t - t0;
  if (edad < 0 || edad >= rec.vida) return null;
  const u = edad / rec.vida;
  const clave = Math.round(t0 * 1000) + rec.semilla;
  const crece = suave(Math.min(1, edad / (rec.vida * 0.35)));
  // El tope de S26 vale aunque la receta se retoque: la estrella nunca pasa de dos canicas de ancho.
  const base = Math.min(R_DIBUJO * ESTALLIDO_RADIO_TOPE, rec.radio(tiro) * (0.45 + 0.75 * crece));
  const dir = golpe === "mano"
    ? unitarioDe({ x: tiro.choque.x - tiro.desde.x, y: tiro.choque.y - tiro.desde.y })
    : tiro.salida.dir;
  const x = golpe === "mano" ? tiro.choque.x : tiro.empuje.donde.x;
  const y = golpe === "mano" ? tiro.choque.y : tiro.empuje.donde.y;
  const fase = hash(clave, 61) * Math.PI * 2;
  const amp = rec.sacudida * Math.pow(1 - u, 3) * (0.35 + 0.65 * crece) * 0.5;
  return {
    golpe,
    tiro,
    t0,
    x,
    y,
    edad,
    vida: rec.vida,
    u,
    dir,
    radio: base,
    velo: (1 - u) * (1 - u),
    puntas: Array.from({ length: ESTRELLA_PUNTAS }, (_, j) => ({
      a: fase + (j * Math.PI * 2) / ESTRELLA_PUNTAS + (hash(clave + j, 62) - 0.5) * 0.16,
      largo: base * (0.55 + 0.45 * hash(clave + j, 63)),
    })),
    lineas: Array.from({ length: LINEAS_N }, (_, j) => {
      const de = base * (0.5 + 0.35 * u);
      return {
        a: (j * Math.PI * 2) / LINEAS_N + (hash(clave + j, 64) - 0.5) * 0.22,
        de,
        // Cortas (S26), y nunca más allá del alcance del golpe: el tope vale aunque se retoque el largo.
        hasta: de + Math.min(base * (0.35 + 0.4 * hash(clave + j, 65)) * (0.3 + 0.7 * u), R_DIBUJO * ESTALLIDO_ALCANCE_TOPE - de),
      };
    }),
    sacudida: {
      x: amp * Math.sin(edad * 118 + fase),
      y: amp * Math.sin(edad * 97 + fase * 1.7),
    },
  };
}

/** Los estallidos vivos en el segundo `t`: los de cada tiro, en el orden del plan (los dos choques pueden solaparse). */
export function estallidosDe(d: Pick<Datos, "tiros">, t: number): Estallido[] {
  const vivos: Estallido[] = [];
  for (const tiro of d.tiros) {
    const mano = estallidoDe(tiro, "mano", t);
    if (mano) vivos.push(mano);
    const enemigo = estallidoDe(tiro, "enemigo", t);
    if (enemigo) vivos.push(enemigo);
  }
  return vivos;
}

/** La micro-sacudida sumada de los estallidos vivos, en unidades del círculo. */
export function sacudidaDe(vivos: readonly Estallido[]): Pun {
  let x = 0, y = 0;
  for (const e of vivos) {
    x += e.sacudida.x;
    y += e.sacudida.y;
  }
  return { x, y };
}

/**
 * La pose con la micro-sacudida del choque: corre la cámara un pelo hacia donde tiembla el impacto, con la mezcla
 * de la casa (la misma del acercamiento), sin tocar la mira, el campo ni el giro. Chica a propósito: el encuadre
 * del director manda, y esto es un temblor de pelea, no un cambio de toma.
 */
export function poseSacudida(pose: Pose3D, sac: Pun, K: number, Kz: number, peso = 1): Pose3D {
  if (!sac.x && !sac.y) return pose;
  const movida: Pose3D = { ...pose, pos: [pose.pos[0] + K * sac.x, pose.pos[1], pose.pos[2] + Kz * sac.y] };
  return mezclarPose(pose, movida, Math.min(1, Math.max(0, peso)));
}

/* ===================================================================== la paleta */

const PIEL = 0xb87a4c;
const PIEL_CLARA = 0xcf9566;
const MANGA = 0xe93d9c;
const CHALK: Record<"claro" | "oscuro", number> = { claro: 0xf6f2e8, oscuro: 0xd8d2c4 };
const TIERRA: Record<"claro" | "oscuro", number> = { claro: 0xc9a877, oscuro: 0x66492f };
const TIERRA_BARRIDA: Record<"claro" | "oscuro", number> = { claro: 0xbfa070, oscuro: 0x573d28 };
const PIEDRA: Record<"claro" | "oscuro", number> = { claro: 0x8a7a64, oscuro: 0x544438 };
const POLVO: Record<"claro" | "oscuro", number> = { claro: 0xd8c09a, oscuro: 0x6a5442 };
/** La opacidad del vidrio de una canica: translúcida, y se apaga entera cuando la canica sale del juego (S25). */
const VIDRIO_OPACIDAD = 0.42;
/** La opacidad de la sombra de contacto de cada canica (S13): se va con su canica (S25). */
const SOMBRA_OPACIDAD = 0.34;
/** La luz de color que deja pasar el vidrio, adentro de la sombra. */
const LUZ_OPACIDAD = 0.4;

const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/* ===================================================================== el polvo de la tierra */

/**
 * El polvo del choque: ráfagas de piedritas de tierra que saltan del punto del golpe. Cada partícula es función de
 * `t - t0` y de un hash de su número (la misma ronda levanta el mismo polvo). Vive dentro del grupo del mundo, así
 * que habla en unidades del círculo.
 */
class Polvo {
  private readonly malla: InstancedMesh;
  private readonly d = new Object3D();
  private readonly eventos: { t0: number; x: number; z: number; fuerza: number; serie: number }[] = [];
  private serie = 0;
  private readonly vistos = new Set<number>();
  static readonly POR = 9;
  static readonly MAX = 6;
  static readonly VIDA = 0.65;

  constructor(padre: Object3D, geo: BufferGeometry, mat: MeshLambertMaterial, basura: Basura) {
    this.malla = new InstancedMesh(geo, mat, Polvo.POR * Polvo.MAX);
    this.malla.count = 0;
    this.malla.frustumCulled = false;
    basura.add({ dispose: () => this.malla.dispose() });
    padre.add(this.malla);
  }

  /** Registra una ráfaga una sola vez (por su hora). */
  nuevo(t: number, x: number, z: number, fuerza: number): void {
    const clave = Math.round(t * 1000);
    if (this.vistos.has(clave)) return;
    this.vistos.add(clave);
    this.eventos.push({ t0: t, x, z, fuerza, serie: this.serie++ });
    if (this.eventos.length > Polvo.MAX) this.eventos.shift();
  }

  actualizar(t: number): void {
    const d = this.d;
    let n = 0;
    for (const e of this.eventos) {
      const edad = t - e.t0;
      if (edad < 0 || edad > Polvo.VIDA) continue;
      for (let j = 0; j < Polvo.POR; j++) {
        const a = hash(e.serie * 17 + j, 31) * Math.PI * 2;
        const v = (0.1 + 0.25 * hash(e.serie * 17 + j, 32)) * e.fuerza;
        const vy = (0.25 + 0.4 * hash(e.serie * 17 + j, 33)) * e.fuerza;
        const avance = (1 - Math.exp(-5 * edad)) / 5;
        d.position.set(e.x + Math.cos(a) * v * avance * 3, Math.max(0.004, 0.012 + vy * edad - 2.2 * edad * edad), e.z + Math.sin(a) * v * avance * 3);
        d.scale.setScalar(0.012 * (1 - edad / Polvo.VIDA) + 0.002);
        d.updateMatrix();
        this.malla.setMatrixAt(n++, d.matrix);
      }
    }
    this.malla.count = n;
    this.malla.instanceMatrix.needsUpdate = true;
  }
}

/* ============================================================== las chispas del vidrio */

/**
 * Las chispas del choque: rayitos de brillo que saltan del impacto, más rápidos y más cortos que el polvo, el
 * destello del vidrio que se roza. Cada chispa es función de `t - t0` y de un hash de su número (la misma tirada
 * suelta las mismas chispas), y sale por el rumbo de la canica golpeada que trae el plan. Vive dentro del grupo del
 * mundo (unidades del círculo), igual que el polvo.
 */
class Chispas {
  private readonly malla: InstancedMesh;
  private readonly d = new Object3D();
  private readonly eventos: { t0: number; x: number; z: number; dx: number; dz: number; serie: number }[] = [];
  private serie = 0;
  private readonly vistos = new Set<number>();
  static readonly POR = 7;
  static readonly MAX = 5;
  static readonly VIDA = 0.38;

  constructor(padre: Object3D, geo: BufferGeometry, basura: Basura) {
    this.malla = new InstancedMesh(
      geo,
      basura.add(new MeshBasicMaterial({ color: 0xffefb8, transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false })),
      Chispas.POR * Chispas.MAX,
    );
    this.malla.count = 0;
    this.malla.frustumCulled = false;
    basura.add({ dispose: () => this.malla.dispose() });
    padre.add(this.malla);
  }

  /** Registra una ráfaga una sola vez (por su hora), con el rumbo de la canica golpeada. */
  nuevo(t: number, x: number, z: number, dx: number, dz: number): void {
    const clave = Math.round(t * 1000);
    if (this.vistos.has(clave)) return;
    this.vistos.add(clave);
    this.eventos.push({ t0: t, x, z, dx, dz, serie: this.serie++ });
    if (this.eventos.length > Chispas.MAX) this.eventos.shift();
  }

  actualizar(t: number): void {
    const d = this.d;
    let n = 0;
    for (const e of this.eventos) {
      const edad = t - e.t0;
      if (edad < 0 || edad > Chispas.VIDA) continue;
      const base = Math.atan2(e.dz, e.dx);
      for (let j = 0; j < Chispas.POR; j++) {
        const a = base + (hash(e.serie * 29 + j, 51) - 0.5) * 1.9;
        const v = 0.35 + 0.55 * hash(e.serie * 29 + j, 52);
        const vy = 0.3 + 0.5 * hash(e.serie * 29 + j, 53);
        const avance = (1 - Math.exp(-7 * edad)) / 7;
        d.position.set(
          e.x + Math.cos(a) * v * avance,
          Math.max(0.004, R_DIBUJO * 0.9 + vy * edad - 3.2 * edad * edad),
          e.z + Math.sin(a) * v * avance,
        );
        d.scale.setScalar(Math.max(0.001, 0.22 * R_DIBUJO * (1 - edad / Chispas.VIDA)));
        d.updateMatrix();
        this.malla.setMatrixAt(n++, d.matrix);
      }
    }
    this.malla.count = n;
    this.malla.instanceMatrix.needsUpdate = true;
  }
}

/* ================================================== el estallido de pelea en la tierra */

/**
 * El dibujo del estallido de pelea (S22): la estrella de destello y las líneas de velocidad que radian del impacto,
 * planas en la tierra, aditivas y de pocos polígonos (el estilo de la casa). La geometría y el velo salen de la
 * cuenta pura (`estallidoDe`, `estallidosDe`); esta clase solo los pone en el mundo, en unidades del círculo.
 */
class Estallidos {
  private readonly unidades: { grupo: Group; centro: Mesh; puntas: Mesh[]; lineas: Mesh[] }[] = [];
  static readonly MAX = 3;

  constructor(padre: Object3D, geo: BufferGeometry, basura: Basura) {
    for (let i = 0; i < Estallidos.MAX; i++) {
      const grupo = new Group();
      const matCentro = basura.add(new MeshBasicMaterial({ color: 0xfff4c2, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      const matPunta = basura.add(new MeshBasicMaterial({ color: 0xffd24a, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      const matLinea = basura.add(new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      const centro = new Mesh(geo, matCentro);
      centro.renderOrder = 5;
      grupo.add(centro);
      const puntas = Array.from({ length: ESTRELLA_PUNTAS }, () => {
        const malla = new Mesh(geo, matPunta);
        malla.renderOrder = 6;
        grupo.add(malla);
        return malla;
      });
      const lineas = Array.from({ length: LINEAS_N }, () => {
        const malla = new Mesh(geo, matLinea);
        malla.renderOrder = 6;
        grupo.add(malla);
        return malla;
      });
      grupo.visible = false;
      padre.add(grupo);
      this.unidades.push({ grupo, centro, puntas, lineas });
    }
  }

  actualizar(vivos: readonly Estallido[]): void {
    for (let i = 0; i < this.unidades.length; i++) {
      const u = this.unidades[i] as { grupo: Group; centro: Mesh; puntas: Mesh[]; lineas: Mesh[] };
      const est = vivos[i];
      u.grupo.visible = est !== undefined;
      if (!est) continue;
      u.grupo.position.set(est.x, 0.02, est.y);
      // El destello del centro: un plato aditivo que late con el velo de la estrella.
      u.centro.scale.set(est.radio * 1.1, 1, est.radio * 1.1);
      (u.centro.material as MeshBasicMaterial).opacity = ESTALLO_VELO_CENTRO * est.velo;
      // Las puntas de la estrella: radian del impacto, cada una con su largo del hash.
      for (let j = 0; j < u.puntas.length; j++) {
        const p = est.puntas[j] as PuntoEstrella;
        const malla = u.puntas[j] as Mesh;
        const mid = p.largo / 2;
        malla.position.set(Math.cos(p.a) * mid, 0.001 + j * 0.0004, Math.sin(p.a) * mid);
        malla.rotation.y = -p.a;
        malla.scale.set(p.largo, 1, est.radio * 0.16);
        (malla.material as MeshBasicMaterial).opacity = ESTALLO_VELO_PUNTA * est.velo;
      }
      // Las líneas de velocidad: más afuera que la estrella, y corren hacia afuera mientras el golpe vive.
      for (let j = 0; j < u.lineas.length; j++) {
        const l = est.lineas[j] as LineaVelocidad;
        const malla = u.lineas[j] as Mesh;
        const mid = (l.de + l.hasta) / 2;
        malla.position.set(Math.cos(l.a) * mid, 0.002 + j * 0.0004, Math.sin(l.a) * mid);
        malla.rotation.y = -l.a;
        malla.scale.set(l.hasta - l.de, 1, est.radio * 0.07);
        (malla.material as MeshBasicMaterial).opacity = ESTALLO_VELO_LINEA * est.velo;
      }
    }
  }
}

/* ===================================================================== la fábrica */

type Pun3 = [number, number, number];
const SUBE = new Vector3(0, 1, 0);
/** El centro de la canica en el agarre, en radios de la canica de la mano. */
const AGARRE_U = (AGARRE * MANO_ESCALA) / R_MANO_3D;
/** Lo que se achica en profundidad un cuerpo para salir con su forma en el mundo estirado (`perfilFiel`). */
const APLANA = Math.sin(ELEVACION);

/**
 * Suelda un grupo de piezas en una sola malla, con el color de cada una en sus vértices. Una mano son treinta piezas y el patio
 * más de cien: dibujadas de a una, a un celular mediano no le alcanzaba y el show caía al 2D.
 */
function soldar(grupo: Group, B: Basura): Mesh {
  const posiciones: number[] = [];
  const colores: number[] = [];
  const v = new Vector3();
  grupo.updateMatrixWorld(true);
  grupo.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const geo = o.geometry as BufferGeometry;
    const pos = geo.getAttribute("position");
    const color = (o.material as MeshLambertMaterial).color;
    const indice = geo.index;
    const n = indice ? indice.count : pos.count;
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, indice ? indice.getX(i) : i).applyMatrix4(o.matrixWorld);
      posiciones.push(v.x, v.y, v.z);
      colores.push(color.r, color.g, color.b);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(posiciones, 3));
  geo.setAttribute("color", new Float32BufferAttribute(colores, 3));
  geo.computeVertexNormals();
  return new Mesh(B.add(geo), B.add(new MeshLambertMaterial({ vertexColors: true, flatShading: true })));
}

/** Una cinta torcida que cruza la canica de lado a lado: la llama que se ve adentro del vidrio. En radios de la canica. */
function cintaDelRemolino(): BufferGeometry {
  const N = 26;
  const puntos: number[] = [];
  for (let i = 0; i <= N; i++) {
    const y = -0.8 + (1.6 * i) / N;
    const w = 0.66 * Math.sqrt(Math.max(0, 1 - (y / 0.84) ** 2));
    const a = y * 1.7;
    puntos.push(-w * Math.cos(a), y, -w * Math.sin(a), w * Math.cos(a), y, w * Math.sin(a));
  }
  const caras: number[] = [];
  for (let i = 0; i < N; i++) caras.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(puntos, 3));
  g.setIndex(caras);
  g.computeVertexNormals();
  return g;
}

/** Una vuelta de tiza a mano alzada: una cinta plana sobre el trazo del 2D (`tizaCirculo`), con el ancho que baila apenas. */
function trazoDeTiza(radio: number, ancho: number): BufferGeometry {
  const linea = tizaCirculo(SEMILLA_FIJA);
  const puntos: number[] = [];
  const caras: number[] = [];
  linea.forEach((q, i) => {
    const a = (i / (linea.length - 1)) * Math.PI * 2;
    const w = ancho * (1 + 0.16 * Math.sin(5 * a + 1) + 0.1 * Math.sin(13 * a));
    for (const r of [radio - w / 2, radio + w / 2]) puntos.push(q.x * r, 0, q.y * r);
    if (i) caras.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(puntos, 3));
  g.setIndex(caras);
  g.computeVertexNormals();
  return g;
}

/**
 * Las cosas del patio, en unidades del círculo. Lo que parece azar sale de `hash`. Devuelve cómo se acomodan: el brazo de quien
 * tira entra desde afuera por cualquier lado, así que lo que quedaría en su camino cambia de lugar o no está (nada atraviesa nada).
 */
function patio(mundo: Group, g: Geometrias, mat: Materiales, tema: "claro" | "oscuro", B: Basura): (tiros: readonly Tiro[]) => void {
  /** Un objeto del patio: sus piezas soldadas en una malla, en un grupo que se acomoda después. */
  const cuerpo = (piezas: Group): Group => {
    const c = new Group();
    c.scale.z = APLANA;
    c.visible = false;
    c.add(soldar(piezas, B));
    mundo.add(c);
    return c;
  };
  const pasto = [mat.plano(tema === "claro" ? 0x7fa650 : 0x5f8a45), mat.plano(tema === "claro" ? 0x94b85f : 0x74a052)];
  // Tres matas distintas, repetidas: cada clase es una sola malla con sus copias.
  const lugaresDeMata = Array.from({ length: 27 }, (_, i) => {
    const a = hash(i, 81) * Math.PI * 2;
    const r = 2 + hash(i, 82) * 1.6;
    return { x: r * Math.cos(a), y: r * Math.sin(a) };
  });
  const matas = Array.from({ length: 3 }, (_, i) => {
    const una = new Group();
    for (let j = 0; j < 6; j++) {
      const b = (j / 6) * Math.PI * 2 + hash(i * 6 + j, 83);
      const hoja = pieza(g.cono, pasto[(i + j) % 2] as Material, 0.035 * Math.cos(b), 0, 0.035 * Math.sin(b), 0.022, 0.12 + 0.08 * hash(i * 6 + j, 84), 0.022);
      hoja.rotation.set(0.45 * Math.sin(b), 0, -0.45 * Math.cos(b));
      una.add(hoja);
    }
    const malla = soldar(una, B);
    const copias = new InstancedMesh(malla.geometry, malla.material, 9);
    copias.count = 0;
    copias.frustumCulled = false;
    B.add({ dispose: () => copias.dispose() });
    mundo.add(copias);
    return copias;
  });
  // La tiza con que se dibujó el círculo.
  const deTiza = new Group();
  const barra = pieza(g.cilindro, mat.plano(0xf6f2e8), 0, 0.04, 0, 0.04, 0.3, 0.04);
  barra.rotation.set(0, 0.6, Math.PI / 2);
  deTiza.add(barra);
  const tiza = cuerpo(deTiza);
  // La bolsita de tela de las canicas, cerrada con un piolín.
  const deBolsa = new Group();
  deBolsa.add(pieza(g.esfera, mat.plano(AGUAYO[0]), 0, 0.16, 0, 0.25, 0.17, 0.23));
  for (const [i, y] of [[1, 0.12], [2, 0.19], [1, 0.25]] as const) {
    const w = Math.sqrt(Math.max(0, 1 - ((y - 0.16) / 0.17) ** 2));
    deBolsa.add(pieza(g.cilindro, mat.plano(AGUAYO[i]), 0, y, 0, 0.257 * w, 0.022, 0.237 * w));
  }
  deBolsa.add(pieza(g.cilindro, mat.plano(0xf6f2e8), 0, 0.325, 0, 0.07, 0.03, 0.07));
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * Math.PI * 2;
    deBolsa.add(pieza(g.esfera, mat.plano(AGUAYO[0]), 0.07 * Math.cos(a), 0.375, 0.07 * Math.sin(a), 0.055, 0.045, 0.055));
  }
  const bolsa = cuerpo(deBolsa);
  // El trompo de madera, acostado, con su clavo.
  const torno = new Group();
  const punta = pieza(g.cono, mat.plano(0xb9763c), 0, 0, 0, 0.13, 0.2, 0.13);
  punta.rotation.z = Math.PI;
  const clavo = pieza(g.cilindro, mat.plano(0xc9ccd2), 0, -0.21, 0, 0.014, 0.08, 0.014);
  torno.add(punta, clavo, pieza(g.esfera, mat.plano(0xd2924f), 0, 0, 0, 0.13, 0.075, 0.13), pieza(g.cilindro, mat.plano(AGUAYO[2]), 0, 0.01, 0, 0.133, 0.03, 0.133), pieza(g.cilindro, mat.plano(0x8a6b4a), 0, 0.09, 0, 0.028, 0.06, 0.028));
  torno.position.y = 0.12;
  torno.rotation.set(0.25, 0.5, 1.2);
  const deTrompo = new Group();
  deTrompo.add(torno);
  const trompo = cuerpo(deTrompo);
  const madera = trompo.children[0] as Mesh;

  return (tiros) => {
    /** Lo cerca que pasa del punto el brazo de algún tiro, desde donde larga hacia afuera. */
    const alBrazo = (x: number, y: number): number =>
      tiros.reduce((m, tiro) => {
        const afuera = unitarioDe({ x: tiro.desde.x - tiro.choque.x, y: tiro.desde.y - tiro.choque.y });
        const u = Math.max(-0.2, Math.min(4, (x - tiro.desde.x) * afuera.x + (y - tiro.desde.y) * afuera.y));
        return Math.min(m, Math.hypot(x - tiro.desde.x - u * afuera.x, y - tiro.desde.y - u * afuera.y));
      }, 9);
    const lugares: Pun[] = [{ x: 1.95, y: 0.55 }, { x: -1.9, y: 0.7 }, { x: -2, y: -0.35 }, { x: 2.05, y: -0.4 }, { x: 1.7, y: 0.95 }, { x: -1.65, y: 1 }, { x: 2.3, y: 0.1 }, { x: -2.35, y: 0.2 }, { x: 0.75, y: 1.85 }, { x: -0.7, y: 1.95 }];
    const usados: Pun[] = [];
    for (const [c, aire] of [[bolsa, 0.45], [trompo, 0.36], [tiza, 0.36]] as const) {
      const q = lugares.find((l) => alBrazo(l.x, l.y) > aire && usados.every((v) => Math.hypot(v.x - l.x, v.y - l.y) > 0.9));
      c.visible = q !== undefined;
      if (!q) continue;
      usados.push(q);
      c.position.set(q.x, 0, q.y);
      // Del otro lado va dado vuelta: así la punta del trompo siempre mira al círculo y se lo ve de costado.
      if (c === trompo) madera.rotation.y = q.x > 0 ? Math.PI : 0;
    }
    const d = new Object3D();
    d.scale.set(1, 1, APLANA);
    lugaresDeMata.forEach((q, i) => {
      if (alBrazo(q.x, q.y) < 0.3 || usados.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 0.4)) return;
      const copias = matas[i % 3] as InstancedMesh;
      d.position.set(q.x, 0, q.y);
      d.updateMatrix();
      copias.setMatrixAt(copias.count++, d.matrix);
      copias.instanceMatrix.needsUpdate = true;
    });
  };
}

const fabrica: Fabrica3D<EntradaBolillas> = (motor, o) => {
  const tema = o.tema;
  const B = motor.basura;
  const g = crearGeometrias(B);
  const mat = new Materiales(B);
  // El sol de la tarde sobre la tierra: ni el cielo ni la niebla se tapan, la tierra se pierde en el horizonte.
  const amb = crearAmbiente(motor, { solDesde: [-40, 80, -30], nieblaCerca: 45, nieblaLejos: 230 });

  const mundo = new Group();
  motor.escena.add(mundo);

  /* ------------------------------------------------------------- la tierra con su relieve */
  // Un campo de tierra facetado: bajas y molinos que salen de un hash, barridos parejos dentro del círculo
  // (la troya se barre antes de jugar). Pocos polígonos, sombreado plano: el estilo de la casa.
  const geoTierra = B.add(new PlaneGeometry(11, 11, 26, 26));
  geoTierra.rotateX(-Math.PI / 2);
  {
    const pos = geoTierra.attributes.position!;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const fuera = Math.min(1, Math.max(0, (r - CIRCULO_R - CANICA_R * 2) / 1.4));
      const bache = (0.008 + 0.06 * hash(i, 11) * hash(i, 11)) * fuera + 0.003 * hash(i, 12) * (1 - fuera);
      pos.setY(i, bache - 0.012 * (1 - fuera));
    }
  }
  const tierra = new Mesh(geoTierra, B.add(new MeshLambertMaterial({ color: TIERRA[tema], flatShading: true })));
  tierra.receiveShadow = true;
  mundo.add(tierra);

  // El piso barrido de la troya, apenas más claro que la tierra de alrededor.
  const barrida = new Mesh(
    B.add(new CircleGeometry(CIRCULO_R * 0.96, 40).rotateX(-Math.PI / 2)),
    B.add(new MeshLambertMaterial({ color: TIERRA_BARRIDA[tema], flatShading: true })),
  );
  barrida.position.y = 0.006;
  mundo.add(barrida);

  // La tiza: el círculo que decide, dibujado en la tierra.
  // El mismo trazo a mano que dibuja el 2D, con su eco de doble línea.
  const matTiza = B.add(new MeshBasicMaterial({ color: CHALK[tema], side: DoubleSide }));
  const matEco = B.add(new MeshBasicMaterial({ color: CHALK[tema], side: DoubleSide, transparent: true, opacity: 0.4, depthWrite: false }));
  for (const [r, ancho, m] of [[1.002, 0.034, matTiza], [1.045, 0.014, matEco]] as const) {
    const tiza = new Mesh(B.add(trazoDeTiza(r, ancho)), m);
    tiza.position.y = 0.012;
    mundo.add(tiza);
  }

  // Piedritas alrededor (nunca adentro del ruedo): el mismo reparto por hash de siempre.
  {
    const nP = 70;
    const piedras = new InstancedMesh(g.esfera, B.add(new MeshLambertMaterial({ color: PIEDRA[tema], flatShading: true })), nP);
    piedras.frustumCulled = false;
    const d = new Object3D();
    let puestos = 0;
    for (let i = 0; i < nP * 2 && puestos < nP; i++) {
      const a = hash(i, 21) * Math.PI * 2;
      const r = CIRCULO_R * 1.15 + hash(i, 22) * 3.6;
      const s = 0.012 + 0.024 * hash(i, 23);
      d.position.set(r * Math.cos(a), s * 0.5 + 0.01, r * Math.sin(a));
      d.scale.set(s, s * 0.7, s);
      d.rotation.set(0, hash(i, 24) * Math.PI, 0);
      d.updateMatrix();
      piedras.setMatrixAt(puestos++, d.matrix);
    }
    piedras.count = puestos;
    piedras.instanceMatrix.needsUpdate = true;
    B.add({ dispose: () => piedras.dispose() });
    mundo.add(piedras);
  }

  /* ------------------------------------------------------------- el patio */
  // Lo que dice que esto es un juego de chicos en un patio de tierra: matas de pasto, la tiza con que se dibujó el círculo, la
  // bolsita de las canicas y un trompo tirado. Todo lejos del círculo, donde no llega ninguna canica ni la mano.
  const cosas = patio(mundo, g, mat, tema, B);
  let acomodado = false;

  /* ------------------------------------------------------------- las canicas de vidrio */
  // Una canica de vidrio: el casco de atrás (el color de adentro, y el borde que la despega de la tierra), el remolino de dos
  // cintas, la piel transparente con el brillo de la luz y el reflejo de la ventana, que no gira con ella.
  const geoVidrio = B.add(new SphereGeometry(1, 28, 20));
  const geoCinta = B.add(cintaDelRemolino());
  // El reflejo de la ventana y su chispa, apoyados en el vidrio del lado de la luz: una sola malla para todas las canicas.
  const deBrillo = new Group();
  const geoReflejo = B.add(new CircleGeometry(1, 16));
  for (const [lado, r] of [[0, 0.2], [0.42, 0.08]] as const) {
    const n = new Vector3(-0.42, 0.86, 0.3).normalize().applyAxisAngle(SUBE, lado);
    const reflejo = new Mesh(geoReflejo, mat.plano(0xffffff));
    reflejo.position.copy(n).multiplyScalar(1.02);
    reflejo.scale.set(r * 1.4, r, 1);
    reflejo.lookAt(n.multiplyScalar(3));
    deBrillo.add(reflejo);
  }
  const geoBrillo = soldar(deBrillo, B).geometry;
  /**
   * Una canica con **sus** materiales: la que cruza la tiza baja su opacidad hasta desaparecer sin apagar a las demás
   * (S25), que comparten la geometría pero no el vidrio. La sombra de contacto va con ella.
   */
  const armarCanica = (
    arte: ArteCanica,
    esc: number,
  ): { grupo: Group; rueda: Group; sombra: Group; velo: (v: number) => void } => {
    const grupo = new Group();
    // El mundo está estirado en profundidad (para que el círculo se lea redondo desde esta cámara): cada cuerpo se achica ahí lo
    // mismo, y la canica es una esfera y no un huevo.
    grupo.scale.z = APLANA;
    const rueda = new Group();
    const casco = B.add(new MeshBasicMaterial({ color: arte.oscuro, transparent: true, side: BackSide }));
    const mallaCasco = new Mesh(geoVidrio, casco);
    mallaCasco.scale.setScalar(esc * 1.05);
    mallaCasco.renderOrder = 1;
    // El remolino: dos cintas cruzadas y torcidas, acostadas, que son las que se ven rodar. Una sola malla con sus dos colores.
    const deCintas = new Group();
    [arte.llama, arte.llama2].forEach((c, i) => {
      const cinta = new Mesh(geoCinta, mat.plano(c));
      cinta.rotation.set(1.15, i * (Math.PI / 2), 0.35);
      deCintas.add(cinta);
    });
    const remolino = soldar(deCintas, B);
    const llama = remolino.material as MeshLambertMaterial;
    llama.side = DoubleSide;
    llama.transparent = true;
    llama.flatShading = false;
    // Un vidrio se ve encendido por dentro: la llama lleva una parte de su color sin depender del sol.
    llama.emissive.set(arte.llama).multiplyScalar(0.35);
    remolino.scale.setScalar(esc);
    remolino.renderOrder = 2;
    rueda.add(remolino);
    const piel = B.add(new MeshPhongMaterial({ color: arte.base, transparent: true, opacity: VIDRIO_OPACIDAD, shininess: 160, specular: 0xffffff, emissive: arte.base, emissiveIntensity: 0.35, depthWrite: false }));
    const vidrio = new Mesh(geoVidrio, piel);
    vidrio.scale.setScalar(esc);
    vidrio.renderOrder = 3;
    const luz = B.add(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
    const brillo = new Mesh(geoBrillo, luz);
    brillo.scale.setScalar(esc);
    brillo.renderOrder = 4;
    grupo.add(brillo);
    grupo.add(mallaCasco, rueda, vidrio);
    grupo.visible = false;
    mundo.add(grupo);
    // La sombra de contacto (S13), con la luz de color que el vidrio deja pasar. Van al mundo, no al grupo que rueda.
    const sombra = new Group();
    const oscura = B.add(new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: SOMBRA_OPACIDAD, depthWrite: false }));
    const pintada = B.add(new MeshBasicMaterial({ color: arte.base, transparent: true, opacity: LUZ_OPACIDAD, depthWrite: false }));
    const mancha = new Mesh(geoSombra, oscura);
    mancha.scale.set(esc * 1.25, 1, esc * 0.95);
    const color = new Mesh(geoSombra, pintada);
    color.position.set(esc * 0.3, 0.001, 0);
    color.scale.set(esc * 0.6, 1, esc * 0.45);
    color.renderOrder = 1;
    sombra.add(mancha, color);
    sombra.rotation.y = -0.6;
    sombra.visible = false;
    mundo.add(sombra);
    // El velo de la salida (S25): 1 entera, 0 ida del todo, en todos los materiales de esta canica.
    const velo = (v: number): void => {
      casco.opacity = v;
      llama.opacity = v;
      piel.opacity = VIDRIO_OPACIDAD * v;
      luz.opacity = 0.9 * v;
      oscura.opacity = SOMBRA_OPACIDAD * v;
      pintada.opacity = LUZ_OPACIDAD * v;
    };
    return { grupo, rueda, sombra, velo };
  };
  const canicas = new Map<number, ReturnType<typeof armarCanica>>();
  const canicaDe = (slot: number): ReturnType<typeof armarCanica> => {
    let c = canicas.get(slot);
    if (!c) {
      // El mismo vidrio que en el 2D, por asiento: doce colores distintos, ninguno repetido en el círculo.
      c = armarCanica(coloresCanica(slot), R_DIBUJO);
      canicas.set(slot, c);
    }
    return c;
  };

  // La sombra de contacto: el plato chico que comparten todas las canicas.
  const geoSombra = B.add(new CircleGeometry(1, 20).rotateX(-Math.PI / 2));

  // La canica de la pegadora: un pelo más chica, como en el 2D.
  const tiradorCanica = armarCanica(coloresCanica(-1), R_MANO_3D);
  const R_TIRADOR = R_MANO_3D;

  // El destello del golpe: un puntito de luz sobre la canica golpeada, un parpadeo. No es el flash de la cámara: es
  // el vidrio que la devuelve (y desde S26 es chico: lo mide `destelloDe`).
  const destello = new Mesh(geoVidrio, B.add(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: DESTELLO_ALFA, depthWrite: false })));
  destello.visible = false;
  destello.renderOrder = 4;
  mundo.add(destello);

  /* ------------------------------------------------------------- la mano con el agarre ñati */
  // Una mano de chico, a la medida de su canica (radio 1 en este modelo, con el centro en `AGARRE_U`): el puño cerrado atrás, el
  // índice doblado que la sostiene de un lado y el pulgar que la empuja. El brazo entra por atrás, con su manga y su puño de aguayo.
  const mano = new Group();
  mano.scale.set(1, 1, APLANA);
  mundo.add(mano);
  const deBrazo = new Group();
  const piel = mat.plano(PIEL);
  const pielClara = mat.plano(PIEL_CLARA);
  /** Un hueso: un cilindro de punta redonda entre dos puntos. */
  const hueso = (m: Material, a: Pun3, b: Pun3, r: number): void => {
    const va = new Vector3(...a);
    const vb = new Vector3(...b);
    const largo = va.distanceTo(vb);
    const tubo = pieza(g.cilindro, m, 0, 0, 0, r, largo, r);
    tubo.position.copy(va).add(vb).multiplyScalar(0.5);
    tubo.quaternion.setFromUnitVectors(SUBE, vb.clone().sub(va).normalize());
    deBrazo.add(tubo, pieza(g.esfera, m, a[0], a[1], a[2], r, r, r), pieza(g.esfera, m, b[0], b[1], b[2], r, r, r));
  };
  const z0 = AGARRE_U;
  deBrazo.add(pieza(g.esfera, piel, 0.1, 1.5, z0 - 3.3, 2, 1.3, 1.7));
  for (let i = 0; i < 3; i++) hueso(pielClara, [0.35 + i * 0.75, 1.75 - i * 0.12, z0 - 3.4], [0.3 + i * 0.7, 0.85, z0 - 1.9 - i * 0.25], 0.44);
  hueso(pielClara, [-1.25, 1.7, z0 - 3], [-1.55, 1.35, z0 - 0.9], 0.46);
  hueso(pielClara, [-1.55, 1.35, z0 - 0.9], [-1.3, 0.95, z0 + 0.35], 0.42);
  hueso(piel, [1.1, 1.9, z0 - 2.9], [0.15, 1.55, z0 - 1.45], 0.5);
  hueso(piel, [0.1, 1.6, z0 - 4.4], [0.1, 1.9, z0 - 6.4], 1);
  hueso(mat.plano(AGUAYO[1]), [0.1, 1.9, z0 - 6.2], [0.1, 1.95, z0 - 6.8], 1.5);
  hueso(mat.plano(MANGA), [0.1, 1.95, z0 - 6.9], [0.1, 4.4, z0 - 34], 1.65);
  const brazo = soldar(deBrazo, B);
  brazo.scale.setScalar(R_MANO_3D);
  mano.add(brazo);
  mano.visible = false;

  /* ------------------------------------------------------------- el polvo y las sombras */
  const polvo = new Polvo(mundo, g.esfera, B.add(new MeshLambertMaterial({ color: POLVO[tema], flatShading: true })), B);
  const chispo = new Chispas(mundo, g.esfera, B);

  /* --------------------------------------------------------- el anuncio de la diana (S19) */
  // El anillo con rayas que le dice a la sala a cuál canica le va a pegar la pegadora: pocos polígonos,
  // la cuenta pura (`anuncioDeDiana` de `bolillas-arte.ts`) decide qué tiro, el pulso y el reparto de rayas;
  // esta vista solo lo dibuja. Los colores son los del aguayo de la casa.
  const grupoAnuncio = new Group();
  mundo.add(grupoAnuncio);
  const matAnillo = B.add(new MeshBasicMaterial({ color: CHALK[tema], transparent: true, opacity: 0.6, side: DoubleSide, depthWrite: false }));
  const anillo = new Mesh(B.add(new RingGeometry(0.94, 1.06, 40).rotateX(-Math.PI / 2)), matAnillo);
  anillo.renderOrder = 1;
  grupoAnuncio.add(anillo);
  const matsAguayo = AGUAYO.map((c) => B.add(new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, side: DoubleSide, depthWrite: false })));
  const geoRaya = B.add(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const rayas = Array.from({ length: 12 }, () => {
    const raya = new Mesh(geoRaya, matsAguayo[0] as MeshBasicMaterial);
    raya.renderOrder = 2;
    grupoAnuncio.add(raya);
    return raya;
  });
  grupoAnuncio.visible = false;

  // La línea punteada negra del anuncio (S28): del choque a la diana, tramo por tramo. Vive en su propio grupo
  // porque los tramos van en unidades del mundo (el del anillo se mueve y escala con la canica).
  const grupoLinea = new Group();
  mundo.add(grupoLinea);
  // Dos capas como en el 2D: un halo claro más ancho y el tramo negro encima, para que se lea sobre la tierra oscura.
  const matLinea = B.add(new MeshBasicMaterial({ color: 0x14100c, transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false }));
  const matLineaHalo = B.add(new MeshBasicMaterial({ color: 0xf6f2e8, transparent: true, opacity: 0.5, side: DoubleSide, depthWrite: false }));
  const TRAMOS_MAX = 24;
  const tramos = Array.from({ length: TRAMOS_MAX }, () => {
    const halo = new Mesh(geoRaya, matLineaHalo);
    halo.renderOrder = 2;
    halo.visible = false;
    grupoLinea.add(halo);
    const malla = new Mesh(geoRaya, matLinea);
    malla.renderOrder = 3;
    malla.visible = false;
    grupoLinea.add(malla);
    return { halo, malla };
  });
  grupoLinea.visible = false;

  // El estallido de pelea de los dos choques (S22): la estrella y las líneas, planas en la tierra.
  const estallidos3d = new Estallidos(mundo, geoRaya, B);

  /* ------------------------------------------------------------- el sonido de la casa */
  // El clic de canica contra canica NO suena acá: lo emite el 2D por la voz del kit (`k.sonido`, eventosDe de
  // `bolillas-sonido.ts`, con el eco, el golpe seco de la caída y los ticks del titileo), y el cuadro del 2D corre
  // también cuando esta vista está enchufada. Una sola voz, mudo incluido.

  /* ------------------------------------------------------------- por cuadro */
  let px = 0, pz = 0, K = 1, Kz = 1;
  const puestos = new Map<number, Pun>();
  let ultimo: Datos | null = null;
  const polvos = new Set<string>();
  const eje = new Vector3();
  const qTilt = new Quaternion();
  const qRoll = new Quaternion();

  return {
    frame(e) {
      const d = e.plan;
      ultimo = d;
      motor.cuadro(e, perfilBolillas({ u: e.u, zoom: e.cam.zoom, parada: e.w < e.h, alto: R_DIBUJO * e.mapeo.e }), (mapa, pose) => {
        // La cuenta de la casa fija el lugar del círculo del 2D en el 3D.
        ({ px, pz, K, Kz } = lugarDelMundo(mapa, e.mapeo));
        mundo.position.set(px, 0, pz);
        mundo.scale.set(K, K, Kz);
        if (!d || !d.posiciones.length) {
          mano.visible = false;
          tiradorCanica.grupo.visible = false;
          tiradorCanica.sombra.visible = false;
          destello.visible = false;
          grupoAnuncio.visible = false;
          estallidos3d.actualizar([]);
          polvo.actualizar(e.t);
          chispo.actualizar(e.t);
          return;
        }

        if (!acomodado) {
          acomodado = true;
          cosas(d.tiros);
        }

        /* -------- las canicas: el plan dice dónde está cada una y qué le pasa */
        for (let slot = 0; slot < d.posiciones.length; slot++) {
          const c = canicaDe(slot);
          // El dibujo de la canica (S25), la misma cuenta pura que la 2D: entera mientras juega, adentro de la tiza,
          // con aire para su cuerpo doblado (S20), apagándose apenas cruza, y nada después: ni la malla, ni su sombra.
          const dib = dibujoDe(d, slot, e.t);
          if (!dib) {
            c.grupo.visible = false;
            c.sombra.visible = false;
            // Sin lugar no hay ficha: el chip del 2D se apoya en lo que esta vista proyecta.
            puestos.delete(slot);
            continue;
          }
          c.grupo.visible = true;
          c.grupo.position.set(dib.p.x, R_DIBUJO, dib.p.y);
          // El velo de la salida: la que cruza la tiza se apaga en un parpadeo (S25).
          c.velo(dib.velo);
          // La sombra de contacto, apoyada en la tierra junto a su canica (S13) y apagada con ella (S25).
          c.sombra.visible = true;
          c.sombra.position.set(dib.p.x + R_DIBUJO * 0.45, 0.016, dib.p.y + R_DIBUJO * 0.3);
          puestos.set(slot, dib.p);
          // El rodado de la cadena (S21/S23): la del enemigo gira al cruzar la tiza y mi canica gira mientras el
          // empuje la lleva de `choque` a `empuje.hasta`; la que está quieta, no gira. La cuenta es una sola.
          qTilt.identity();
          const rod = rodadoDelTurno(d, slot, e.t);
          if (rod) {
            eje.set(rod.eje.x, 0, rod.eje.y);
            qRoll.setFromAxisAngle(eje, rod.giro);
            qTilt.multiply(qRoll);
          }
          // El titileo de la que gana: vaivén sobre la tiza, cero en los dos bordes (la lección del sapo).
          if (dib.estado === "titila") {
            const radial = unitarioDe({ x: dib.p.x, y: dib.p.y });
            eje.set(radial.y, 0, -radial.x);
            qRoll.setFromAxisAngle(eje, teeterDelCasi(d, e.t));
            qTilt.multiply(qRoll);
          }
          c.rueda.quaternion.copy(qTilt);
        }

        /* -------- los choques: polvo, destello y el clic de la casa */
        let tiroVivo: Tiro | undefined;
        d.tiros.forEach((tiro, i) => {
          // El primer choque de la cadena (S23): la mano toca mi canica. Más suave que el segundo: menos tierra.
          const claveMano = `${i}:mano`;
          if (e.t >= tiro.tMano && !polvos.has(claveMano)) {
            polvos.add(claveMano);
            const dirMano = unitarioDe({ x: tiro.choque.x - tiro.desde.x, y: tiro.choque.y - tiro.desde.y });
            polvo.nuevo(e.t, tiro.choque.x, tiro.choque.y, 0.5);
            chispo.nuevo(e.t, tiro.choque.x, tiro.choque.y, dirMano.x, dirMano.y);
          }
          const claveIda = `${i}:golpe`;
          if (e.t >= tiro.t && !polvos.has(claveIda)) {
            polvos.add(claveIda);
            polvo.nuevo(e.t, tiro.impacto.x, tiro.impacto.y, 0.9 + 0.3 * hash(i, 41));
            chispo.nuevo(e.t, tiro.impacto.x, tiro.impacto.y, tiro.salida.dir.x, tiro.salida.dir.y);
          }
          const claveTiza = `${i}:tiza`;
          if (e.t >= tiro.t + tiro.salida.vuelo && !polvos.has(claveTiza)) {
            polvos.add(claveTiza);
            polvo.nuevo(e.t, tiro.salida.tiza.x, tiro.salida.tiza.y, 0.45);
          }
          if (e.t >= tiro.t && e.t < tiro.t + DESTELLO_VIDA) tiroVivo = tiro;
        });
        if (tiroVivo) {
          // El destello sobre la canica golpeada: sube y se apaga en `DESTELLO_VIDA`, chico y suave (S26).
          const de = destelloDe((e.t - tiroVivo.t) / DESTELLO_VIDA);
          destello.visible = true;
          destello.position.set(tiroVivo.impacto.x, de.alto, tiroVivo.impacto.y);
          destello.scale.setScalar(de.r);
          (destello.material as MeshBasicMaterial).opacity = de.alfa;
        } else destello.visible = false;

        // El roce del casi: la canica que gana derrapa hacia la tiza y levanta un poco de polvo.
        const claveCasi = "casi";
        if (e.t >= d.casi.t && !polvos.has(claveCasi)) {
          polvos.add(claveCasi);
          polvo.nuevo(d.casi.t, d.casi.desde.x, d.casi.desde.y, 0.5);
        }
        polvo.actualizar(e.t);
        chispo.actualizar(e.t);
        // El estallido de pelea (S22): estrella, líneas de velocidad y el temblor, en los dos choques del turno.
        const estallidos = estallidosDe(d, e.t);
        estallidos3d.actualizar(estallidos);

        /* -------- el anuncio de la diana: el anillo con rayas alrededor de la canica que viene */
        const digo = anuncioDeDiana(d, e.t);
        grupoAnuncio.visible = digo != null;
        if (digo) {
          grupoAnuncio.position.set(digo.tiro.impacto.x, 0.012, digo.tiro.impacto.y);
          grupoAnuncio.scale.setScalar(1 + 0.22 * digo.pulso);
          matAnillo.opacity = 0.35 + 0.5 * digo.pulso;
          anillo.scale.setScalar(digo.anillo);
          for (let j = 0; j < rayas.length; j++) {
            const raya = digo.rayas[j] as { a: number; de: number; hasta: number; color: number };
            const malla = rayas[j] as Mesh;
            malla.material = matsAguayo[AGUAYO.indexOf(raya.color as (typeof AGUAYO)[number]) % matsAguayo.length] as MeshBasicMaterial;
            const mid = (raya.de + raya.hasta) / 2;
            malla.position.set(Math.cos(raya.a) * mid, 0.002, Math.sin(raya.a) * mid);
            malla.rotation.y = -raya.a;
            malla.scale.set(raya.hasta - raya.de, 1, CANICA_R * CANICA_ESCALA * 0.3);
          }
          for (const m of matsAguayo) m.opacity = 0.65 + 0.3 * digo.pulso;
          // La línea punteada negra (S28): del choque a la diana, con el pulso del anuncio. Los guiones los da
          // `guionesDe` en el arte puro (parejos y apartados del vidrio de las dos canicas); acá solo se ponen. El ancho
          // de las dos capas es el del 2D, para que la línea se vea igual en los dos motores.
          grupoLinea.visible = true;
          matLinea.opacity = 0.75 + 0.25 * digo.pulso;
          matLineaHalo.opacity = 0.35 + 0.3 * digo.pulso;
          for (let j = 0; j < tramos.length; j++) {
            const par = tramos[j] as { halo: Mesh; malla: Mesh };
            const tramo = digo.linea[j];
            par.halo.visible = tramo != null;
            par.malla.visible = tramo != null;
            if (!tramo) continue;
            const [a, b] = tramo;
            const dx = b.x - a.x;
            const dz = b.y - a.y;
            const largo = Math.hypot(dx, dz);
            const giro = -Math.atan2(dz, dx);
            const medio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            par.halo.position.set(medio.x, 0.014, medio.y);
            par.halo.rotation.y = giro;
            par.halo.scale.set(largo, 1, CANICA_R * CANICA_ESCALA * 0.34);
            par.malla.position.set(medio.x, 0.015, medio.y);
            par.malla.rotation.y = giro;
            par.malla.scale.set(largo, 1, CANICA_R * CANICA_ESCALA * 0.2);
          }
        } else {
          grupoLinea.visible = false;
        }

        /* -------- la mano y la canica de la mano */
        const manoViva = tiroDeLaMano(d.tiros, e.t);
        mano.visible = manoViva !== undefined;
        const suya = manoViva ? canicaDeMano3D(manoViva, e.t) : null;
        if (manoViva) {
          const tiro = manoViva;
          const donde = manoDe3D(tiro, e.t);
          mano.position.set(donde.x, 0.002 * MANO_ESCALA, donde.y);
          brazo.rotation.y = Math.atan2(donde.dir.x, donde.dir.y / APLANA);
        }
        if (manoViva && suya) {
          const tiro = manoViva;
          // La canica de la mano: en el agarre hasta el suelte, después el plan la lleva a mi canica (`choque`), y se
          // apaga al final del desvío, como en el 2D.
          tiradorCanica.grupo.visible = true;
          tiradorCanica.grupo.position.set(suya.x, R_TIRADOR, suya.y);
          tiradorCanica.velo(suya.velo);
          if (suya.pose) {
            // Rueda lo que recorre de verdad: hasta el contacto en la ida, y desde ahí en el desvío.
            const contacto = contactoDe3D(tiro);
            const tramo = suya.pose.estado === "ida" ? { de: tiro.desde, a: contacto } : { de: contacto, a: tiro.mano.hasta };
            const rodVuelo = rodadoDe(tramo.de, tramo.a, suya.pose.f, R_TIRADOR);
            eje.set(rodVuelo.eje.x, 0, rodVuelo.eje.y);
            qRoll.setFromAxisAngle(eje, rodVuelo.giro);
            tiradorCanica.rueda.quaternion.copy(qRoll);
          } else {
            // En el agarre ñati: bajo la palma, entre los nudillos y el pulgar.
            tiradorCanica.rueda.quaternion.identity();
          }
          tiradorCanica.sombra.visible = true;
          tiradorCanica.sombra.position.set(suya.x + R_TIRADOR * 0.45, 0.016, suya.y + R_TIRADOR * 0.3);
          puestos.set(-1, { x: suya.x, y: suya.y });
        } else {
          tiradorCanica.grupo.visible = false;
          tiradorCanica.sombra.visible = false;
          puestos.delete(-1);
        }

        // La cámara es la del director, igual que en el 2D: encuadra a las que quedan en el último turno y se acerca a la
        // tiza en el casi. Hasta el 21 de diciembre de 2026 el 3D tenía dos tomas propias (detrás de la canica y de cerca) que
        // mostraban a quien gana sola, llenaban la pantalla con un vidrio y dejaban los nombres en cualquier lado.
        // La micro-sacudida del choque (S22): chica y determinista, encima de la pose que eligió el director. Es el idioma de la casa para un beat de cámara de esta vista.
        const sac = sacudidaDe(estallidos);
        Object.assign(pose, poseSacudida(pose, sac, K, Kz));
        amb.seguir(pose);
      });
    },

    pantallaDe(id) {
      // Lo de arriba de la canica del asiento `id` (o de la pegadora, en -1) y lo que mide en la pantalla. Desde `TIZA_DE`, el
      // punto de la tiza por donde salió la de ese asiento: ahí se queda un rato su nombre.
      const sale = id >= TIZA_DE ? ultimo?.tiros.find((x) => x.slot === id - TIZA_DE)?.salida.tiza : undefined;
      if (sale) {
        const q = motor.proyectar(px + K * sale.x, 0, pz + Kz * sale.y);
        return q ? { x: q.x, y: q.y, alto: 0 } : null;
      }
      const p = puestos.get(id);
      if (!p) return null;
      const c = motor.proyectar(px + K * p.x, K * R_DIBUJO, pz + Kz * p.y);
      const t = motor.proyectar(px + K * p.x, K * R_DIBUJO * 2, pz + Kz * p.y);
      if (!c || !t) return null;
      // Un radio parado se ve más corto, por lo inclinada que mira la cámara: la esfera se ve redonda y con su radio entero.
      const r = Math.abs(t.y - c.y) / Math.cos(ELEVACION);
      return { x: c.x, y: c.y - r, alto: 2 * r };
    },

    destruir() {
      motor.escena.remove(mundo);
    },
  };
};

export const montaje = definir3D(fabrica);

/** Lo que `registro.ts` busca: el módulo se registra solo por llamarse `bolillas-3d.ts` y exportar esto. */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/bolillas");
  // El enchufe del 2D (patrón guajojo): cuando `bolillasPixi3D` exista, el 3D arranca con el lienzo transparente.
  const con3D = m as typeof m & { bolillasPixi3D?: (tres: Montaje3D<EntradaBolillas>) => Lanzador };
  if (con3D.bolillasPixi3D) {
    const lanza = con3D.bolillasPixi3D(montaje);
    return (nombres, ganadores, baliza, listo) => lanza(nombres, ganadores, baliza, listo);
  }
  // Todavía sin el enchufe (a cargo del cambio paralelo de pixi/bolillas*): el juego corre en 2D, como siempre.
  return m.bolillasPixi;
};
