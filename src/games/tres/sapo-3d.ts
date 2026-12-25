import {
  BackSide, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, CustomBlending, DoubleSide, Float32BufferAttribute, GreaterDepth, Group,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshMatcapMaterial, Object3D, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SrcAlphaFactor, SRGBColorSpace,
  TorusGeometry, Vector3, type Material, type Texture,
} from "three";
import { crearGeometrias, Instancias, pieza } from "./figuras";
import { hash } from "./ids";
import { ALTO_DE_CORONADA, CORONILLA, creceLaCoronada, fiestaDeLaFuente, gestoDeCorona, lugarEnLaFuente, SALTO_A_LA_FUENTE, SUBIDA, tamDeLaFuente, tamDeRanita, type LugarEnLaFuente } from "../pixi/sapo-coro";
import type { Toma } from "../pixi/sapo-plan";
import { showDeNoche } from "../tema-del-show";
import { EN_LA_FUENTE } from "../largadas/topes";
import { aplicarPose, perfilFiel, poseCamara, type Mapa, type PerfilMapa, type Pose3D } from "./camara";
import { ajustes3D, entornoDelEquipo3D, nivelInicial3D, type Nivel3D } from "./calidad";
import type { ConFiesta } from "./fiesta";
import { guardarMoldes } from "./gente/gente";
import { Basura, compilarYa, definir3D, type Motor3D } from "./motor";
import { bulto, CABLE_Z, esculpir, fundir, Fusion, inflar, lienzo, Lustres, luzEn, tubo } from "./sapo-3d-luz";
import { AGUA_Y, armarFuente, BORDE_Y } from "./sapo-3d-fuente";
import { armarPublico, SALTA_LA_MESA, lucesDeLaGente, moldearPublico, type ListaDelPatio, type Publico } from "./sapo-3d-gente";
import { deUnaPasada, unaPorPrograma } from "./armado";
import { camaraDeLaFiesta, caraDePersona, lugaresDeLaFiesta, type ZonaLibre } from "./sapo-3d-final";
import { FIESTA, JUNTO_A_LA_PILA, medioDelFondo } from "./sapo-3d-lugares";
import { armarLluvia, type CuantoLlueve, type Onda } from "./sapo-3d-lluvia";
import { enLosRatosLibres, ESPERA, forma, pintura, porPasos, respiro } from "./sapo-3d-moldes";
import { armarPatio, PISO_Y, TAPIA_Y } from "./sapo-3d-patio";
import { armarPerro } from "./sapo-3d-perro";
import { armarRana, porHacerDeLaRana } from "./sapo-3d-rana";
import { geoCorona, geoRanita, parpadeo, Ranitas, type Detalle, type GestoDibujado } from "./sapo-3d-ranitas";
import { cerrarTextura, grano, hex, pintarAguayo, TAMANOS, type Tamanos, texturaAdobe, texturaBlanda, texturaHoyo, texturaPiso, texturaVeta, vetas } from "./sapo-3d-texturas";
import type { Camara2D, EntradaBase, Lanzador, Montaje3D, OpcionesVista, SenalMano, Vista3D } from "./tipos";

/**
 * El sapo en 3D. El 2D (`pixi/sapo.ts`) decide todo: los tiros, dónde cae cada argolla y cuándo, quién gana. Esta vista
 * solo dibuja lo que el 2D ya puso, cuadro a cuadro: el cajón con sus agujeros, la rana, la mano y las argollas con
 * su altura de verdad. No guarda nada que cambie lo que pasa: cada cuadro es función de lo que recibe.
 *
 * Todo el cajón vive en un grupo (`mundo`) medido en unidades de la mesa (la rana mide 0,34; la tapa, 3,2): el grupo se
 * lleva al lugar del 2D con la cuenta de la casa (`mapa.a3D`), así los agujeros caen donde el 2D los puso y las fichas
 * de nombre, que siguen siendo de PixiJS, se apoyan en el borde de cada aro con la misma proyección que ve la cámara.
 *
 * El lugar es el patio de una casa vieja, de noche con sus focos o de día con sol (`sapo-3d-patio.ts` y `sapo-3d-cielo.ts`) y la rana
 * es de bronce (`sapo-3d-rana.ts`).
 */

/* ===================================================================== lo que el 2D le pasa */

export interface PuntoMesa {
  x: number;
  y: number;
}

/** El 3D le devuelve al 2D cómo llevar un punto de la mesa a la pantalla (el 2D lo usa para anclar nombres, medallas y el foco). */
export interface Puente {
  aPantalla?: (p: PuntoMesa, alto?: number) => { x: number; y: number } | null;
  /** Dónde está en la pantalla la cara de cada persona del patio, quieta en su lugar: una ficha no se la tapa. */
  caras?: () => { x0: number; y0: number; x1: number; y1: number }[];
  /** Dónde está ahora en la pantalla la persona `i` de la lista: el medio, lo de arriba de su cabeza, sus pies y lo ancho. */
  persona?: (i: number) => { x: number; arriba: number; pie: number; ancho: number } | null;
  /** Dónde está ahora en la pantalla la ranita que salió en el lugar `k` hacia la fuente, mientras va por el aire. */
  enElAire?: (k: number) => { x: number; arriba: number; pie: number; ancho: number } | null;
}

export type EstadoArgolla = "mano" | "vuelo" | "rueda" | "baile" | "hunde" | "boca-entra" | "boca-sale" | "corona" | "oculta";

export interface ArgollaSapo {
  estado: EstadoArgolla;
  /** Dónde está sobre la tapa, en unidades de la mesa. */
  suelo: PuntoMesa;
  /** Cuánto se levantó de la tapa (el vuelo, un rebote), en unidades de la mesa. */
  alto: number;
  /** Cuánto de su tamaño y cuánto se ve (la boca, el borde de la mesa). */
  escala: number;
  alfa: number;
  /** El avance de lo que hace (el vuelo de 0 a 1, el baile de 0 a 1, el hundirse de 0 a 1). */
  u: number;
  /** Segundos desde que aterrizó, o desde que empezó a rodar. */
  edad: number;
  /** El último tiro: lleva su aro nítido, como en el 2D. */
  ultima: boolean;
  /** El centro del agujero en cuyo borde baila, o null. */
  borde: PuntoMesa | null;
  /** Apoyada en la cabeza de una ranita, a punto de quedarse o de saltar a otra. */
  posada?: boolean;
  /** `corona`: el agujero de la ranita que la tiene puesta. */
  agujero?: number;
  /** Va por el camino de un acierto (`enElCamino`): `alto` ya es su altura sobre la tapa, también arriba del sapo. */
  camino?: boolean;
  /**
   * El suspenso del borde: la 2D lo marca (`ruedaEnElAro`) cuando esta argolla hace el momento de rodar en el
   * borde del agujero. Opcional: sin la marca el 3D no inventa nada, y la ganadora jamás lo lleva.
   */
  suspenso?: boolean;
}

export interface AgujeroSapo {
  /** Cuánto apareció (0 a 1, con el rebote del 2D). */
  nace: number;
  /** El color de la cara de quien lo tiene (el aro es de ese color). */
  aro: number;
  /** 0: libre; 0,6: ya cayó una argolla (un premio); 1: cayó la última. */
  lit: number;
}

/** Lo que hace este cuadro la ranita de un agujero (`pixi/sapo-coro.ts`). */
export interface RanitaDeLaMesa {
  color: number;
  /** Sigue en la mesa. La que ya saltó a la fuente no se dibuja acá. */
  esta: boolean;
  sube: number;
  baja: number;
  garganta: number;
  ojos: number;
  boca: number;
  mira: PuntoMesa | null;
  menea: number;
  /** La luz de su garganta, de 0 a 1. */
  luz: number;
  /** Con la corona puesta, a qué hora le cayó a ella. */
  cayo?: number;
  /** Con la corona puesta, cuánto creció contra las demás. */
  crece?: number;
}

/** Una ranita que se fue a la fuente. */
export interface RanitaDeLaFuente {
  color: number;
  /** Cuándo salta, y desde dónde: un punto de la pantalla (el lugar de su nombre) o su agujero. */
  sale: number;
  desde: { pantalla: PuntoMesa } | { agujero: number };
  /** Cuánto canta ahora, de 0 a 1. */
  canta: number;
  /** Cuánto se levanta en un salto de alegría, de 0 a 1. */
  salta: number;
}

/** El coro de la lluvia: las ranitas, la gente que las mira y lo que llueve. */
export interface CoroSapo {
  /** Una por agujero. */
  mesa: readonly RanitaDeLaMesa[];
  /** Las que están en la fuente o van para allá, en el orden en que salen, y cuántas van a ser. */
  fuente: readonly RanitaDeLaFuente[];
  total: number;
  /** La gente: la lista entera, desde cuándo cantan las ranitas ahora (-1, si están calladas) y cuándo vuelan las doce a la mesa. */
  publico: (ListaDelPatio & { canta: number; vuelan: number; ultima?: number }) | null;
  /** Cada croar de una ranita con su corona: cuál y cuándo. */
  croares: readonly { agujero: number; t: number }[];
  cielo: CuantoLlueve;
  /** Cuándo se largó la lluvia, o -1. */
  llueveDesde: number;
}

export interface EntradaSapo extends EntradaBase {
  puente: Puente;
  coro: CoroSapo;
  /** Dónde está la mesa en el mundo 2D: el centro, los píxeles por unidad de la mesa y el aplastamiento vertical. */
  mesa: { cx: number; cy: number; sc: number; tilt: number };
  /** Los agujeros, la rana y la tapa, en unidades de la mesa (`holeLayout`). */
  trazo: { holes: readonly PuntoMesa[]; holeR: number; frogR: number; tableR: number };
  /** Cuánto mide el radio de la argolla, en unidades de la mesa. */
  radio: number;
  agujeros: readonly AgujeroSapo[];
  rana: {
    /** Apertura de la boca de 0 a 1. */
    boca: number;
    /** El ojo: 1 abierto, 0,15 parpadeando. */
    ojo: number;
    /** El palpito de la garganta. */
    garganta: number;
    /** Segundos desde que el último tiro pegó en su labio, o -1. */
    labio: number;
    /** Hacia dónde mira cuando se ríe del golpe (el agujero del ganador), o null antes. */
    mira: PuntoMesa | null;
    /** Quieta del todo: el silencio de antes de que caiga la última argolla. */
    quieta: boolean;
    /** Canta con la boca encendida, de 0 a 1. */
    luz?: number;
  };
  /** Lo que la mano lleva lanzando: visible, dónde está y el impulso de siempre, más la señal de la mano (
   * `SenalMano` en `tipos.ts`): la flexión de los dedos y la fase del lanzamiento que calcula el 2D. */
  mano: { visible: boolean; punto: PuntoMesa; /** de -0,8 a 1: el impulso hacia atrás y el suelte */ swing: number; manga: number } & SenalMano;
  argollas: readonly ArgollaSapo[];
  /** Cada golpe de una argolla contra la tapa, para las astillas: hora de juego y lugar. */
  golpes: readonly { t: number; punto: PuntoMesa; fuerza: number }[];
  /** De 0 a 1: el empuje de emoción que sube desde que sale la última argolla hasta la corona. */
  tension: number;
  /** La hora de juego en que salió el golpe de la corona, o -1 si falta. */
  golpe: number;
  /** La hora en que cayó la última argolla en su agujero, o -1. */
  adentro: number;
  /** Lo que el cartel y el relator dejan libre en la pantalla: ahí entra la fiesta entera con la última argolla. */
  zona?: ZonaLibre;
}

/* ===================================================================== las cuentas puras (se prueban en Node) */

/** Lo alto de la tapa: la argolla nunca baja de acá mientras no se hunda en un agujero. */
export const TAPA_Y = 0.004;
/** El eje de la argolla (toro de radio mayor 0,7 y grosor 0,3 de su radio exterior). */
export const TORO_R = 0.7;
export const TORO_T = 0.3;
/** La inclinación con que queda montada sobre el aro. */
const MONTADA = 0.22;

/**
 * Los cinco acentos de la casa, por tema (docs/marca.md): los banderines, la guarda de la tapa y la faja del aguayo. Lo
 * boliviano del sapo es el juego, no la decoración: la mesa no lleva los colores de la bandera.
 */
export const ACENTOS: Record<"claro" | "oscuro", readonly [number, number, number, number, number]> = {
  claro: [0xe93d9c, 0xff7a1a, 0x00a896, 0xffc629, 0x6c4ce0],
  oscuro: [0xff5cb3, 0xff8b3d, 0x17c3b2, 0xffd24d, 0x9b7bff],
};

/** La cámara, en radianes. */
export const FOV = (36 * Math.PI) / 180;

/** La altura de la rana en `(x, z)`: la del cuerpo, para que una argolla que cae encima no la atraviese. */
export function alturaRana(x: number, z: number, fr: number): number {
  const a = x / (0.95 * fr), b = (z + 0.25 * fr) / (0.8 * fr);
  const q = 1 - a * a - b * b;
  return q <= 0 ? 0 : 0.62 * fr + 0.62 * fr * Math.sqrt(q);
}

export interface PoseArgolla {
  x: number;
  y: number;
  z: number;
  /** La inclinación del eje de la argolla respecto de la vertical y hacia dónde, en radianes. */
  inclina: number;
  rumbo: number;
  /** El giro de la argolla sobre su propio eje. */
  gira: number;
  esc: number;
  visible: boolean;
  /** El punto más bajo de la argolla, para comprobar que no se mete en la tapa. */
  bajo: number;
}

/** Cuánto sube la argolla para que su punto más bajo quede a `piso` aunque esté inclinada `inc`. */
export const centroSobre = (piso: number, br: number, inc: number): number => piso + br * TORO_R * Math.sin(inc) + br * TORO_T;

const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const salida3 = (x: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/**
 * Dónde está y cómo está inclinada una argolla, a partir de lo que el 2D dice que hace. `br` es su radio en unidades de
 * la mesa; `fr` el de la rana; `mano` y `boca` dónde están en 3D. Sin azar: todo sale de `u` y `edad`.
 */
export function poseArgolla(a: ArgollaSapo, br: number, fr: number, mano: readonly [number, number, number], boca: readonly [number, number, number]): PoseArgolla {
  const esc = Math.max(0.01, a.escala);
  const r = br * esc;
  let x = a.suelo.x, z = a.suelo.y, y = 0, inc = 0, rumbo = 0, gira = 0;
  let visible = a.alfa > 0.02 && a.estado !== "oculta";
  let piso = TAPA_Y;
  switch (a.estado) {
    case "mano": {
      x = mano[0] - 0.03;
      z = mano[2] - 0.02;
      y = mano[1] + 0.01;
      inc = 0.35;
      rumbo = 0.6;
      break;
    }
    case "vuelo": {
      const f = a.u;
      // Apoyada en una cabeza se bambolea, como si no se decidiera.
      inc = a.posada ? 0.16 + 0.12 * Math.sin(a.edad * 16) : 0.1 + 0.4 * Math.sin(Math.PI * f);
      rumbo = a.posada ? a.edad * 9 : f * 13;
      gira = f * 20;
      // Sale de la mano y no de la tapa: la altura de la mano se apaga en el primer cuarto del vuelo.
      const deLaMano = (mano[1] - 0.02) * Math.pow(Math.max(0, 1 - f * 3), 2);
      y = centroSobre(piso, r, inc) + a.alto + deLaMano;
      break;
    }
    case "rueda": {
      // Plana sobre la tapa; al salir del baile se acuesta en un instante.
      const asiento = a.u > 0 ? MONTADA * Math.max(0, 1 - a.edad / 0.14) : 0;
      inc = asiento;
      rumbo = a.edad * 5;
      gira = a.edad * 9;
      y = centroSobre(piso, r, inc) + a.alto;
      break;
    }
    case "baile": {
      // Montada en el aro del vecino: el lado de adentro apoya en el aro, el de afuera en la madera, y bambolea
      // como una moneda al caer, cada vez menos. Nunca por debajo de la tapa.
      const u = a.u;
      const fuera = a.borde ? Math.atan2(a.suelo.y - a.borde.y, a.suelo.x - a.borde.x) : 0;
      inc = MONTADA + 0.3 * Math.pow(1 - u, 1.5) * (0.6 + 0.4 * Math.abs(Math.sin(a.edad * 17)));
      rumbo = fuera + a.edad * 21 * (1 - 0.4 * u);
      gira = a.edad * 12;
      y = centroSobre(piso, r, inc) + a.alto * 0.5;
      break;
    }
    case "hunde": {
      // Baja por el agujero hasta perderse debajo de la tapa.
      inc = 0.05;
      y = centroSobre(piso, r, inc) - 0.6 * salida3(a.u);
      visible = visible && a.u < 1;
      piso = -1;
      break;
    }
    case "corona": {
      // Ya está puesta: la corona la dibuja su propia malla, en la cabeza de su ranita.
      visible = false;
      break;
    }
    case "boca-entra": {
      const u = a.u;
      x = a.suelo.x + (boca[0] - a.suelo.x) * u;
      z = a.suelo.y + (boca[2] - a.suelo.y) * u;
      y = centroSobre(piso, r, 0.3) + (boca[1] - 0.02) * suave(u) + alturaRana(x, z, fr) * (1 - suave(u)) * 0;
      inc = 0.3 + u;
      rumbo = u * 6;
      piso = -1;
      break;
    }
    case "boca-sale": {
      const f = a.u;
      inc = 0.2 + 0.3 * Math.sin(Math.PI * f);
      rumbo = f * 10;
      gira = f * 16;
      y = centroSobre(TAPA_Y, r, inc) + a.alto + (boca[1] - 0.02) * Math.pow(1 - f, 2);
      break;
    }
    default:
      visible = false;
  }
  // Por encima del cuerpo de la rana, no a través de él (la argolla que pega en su labio o en su boca).
  // La que va por su camino ya trae la altura justa: la nariz y la boca del sapo son parte de él.
  if (!a.camino && (a.estado === "vuelo" || a.estado === "rueda" || a.estado === "boca-sale")) {
    const cuerpo = alturaRana(x, z, fr);
    if (cuerpo > 0) y = Math.max(y, cuerpo + br * TORO_T + (a.estado === "vuelo" ? a.alto : 0));
  }
  // Al salir del borde de la mesa cae por el costado: se achica y baja con lo que se desvanece.
  if (a.alfa < 1 && (a.estado === "rueda" || a.estado === "baile")) {
    y -= (1 - a.alfa) * 0.9;
    piso = -1;
  }
  const bajo = y - br * esc * (TORO_R * Math.sin(inc) + TORO_T);
  return { x, y, z, inclina: inc, rumbo, gira, esc, visible, bajo: piso < 0 ? Math.min(bajo, 0) : bajo };
}

/**
 * Cuánto agarra la mano, de 0 abierta a 1 cerrada. Con la flexión del 2D (`flex`: 0 curvada agarrando la
 * moneda, 1 abierta de golpe tras soltar, 0,4 en reposo) ella manda; sin la señal se reconstruye la misma curva de
 * la fase (`fase`: recogida de 0 a 1 y látigo de 0 a −1) y, sin fase, del impulso: recogiendo cierra y en el látigo
 * abre. Fuera de rango se amarra, y una señal rota (no finita) no se usa.
 */
export function agarraDe(flex: number | undefined, fase: number | undefined, swing: number): number {
  if (typeof flex === "number" && Number.isFinite(flex)) return 1 - Math.min(1, Math.max(0, flex));
  const f = typeof fase === "number" && Number.isFinite(fase) ? Math.min(1, Math.max(-1, fase)) : 0;
  if (f <= -0.0005) {
    // El látigo: en el primer tramo sigue cerrada de la suelta y abre de golpe; después relaja a reposo (flex 0,4).
    const w = -f;
    return w < 0.35 ? 1 - w / 0.35 : 0.6 * ((w - 0.35) / 0.65);
  }
  if (f > 0) return 1 - 0.4 * (1 - f); // recogiendo: de reposo (0,6) a la mano llena (1)
  const s = Number.isFinite(swing) ? swing : 0; // sin fase útil, el impulso basta
  if (s > 0) return 0.6 + 0.4 * Math.min(1, s);
  return 0.6 - 0.6 * Math.min(1, Math.max(0, -s / 0.8));
}

/**
 * La muñeca, en radianes alrededor del eje del dorso: positiva se echa atrás recogiendo el impulso (la fase de
 * 0 a 1 del 2D), negativa es el látigo adelante de la suelta (la fase de 0 a −1, que sube y vuelve con el propio
 * latigazo). Opcional la fase: sin ella, el impulso solo basta. Nunca pasa de 60 grados: no marear.
 */
export function munecaDe(fase: number | undefined, swing: number): number {
  const s = Number.isFinite(swing) ? Math.min(1, Math.max(-1, swing)) : 0;
  if (typeof fase === "number" && Number.isFinite(fase)) {
    const f = Math.min(1, Math.max(-1, fase));
    if (f > 0) return 0.38 * f;
    if (f < 0) return -0.68 * Math.sin(Math.PI * -f);
    return 0;
  }
  return 0.38 * Math.max(0, s) - 0.68 * (s < 0 ? Math.sin(Math.PI * -s) : 0);
}

/**
 * La pose del suspenso: la argolla marcada da vueltas sobre el borde del agujero (`a.borde`) como si se fuera
 * a caer, y termina exactamente donde el plan la puso (la onda muere en `u` 0 y 1). Sin la marca, sin borde, en la
 * ganadora o fuera del baile, devuelve la pose del plan tal cual. Nunca baja de la tapa: si al ladearse su punto más
 * bajo quedara debajo, se levanta lo justo.
 */
export function teeterSapo(p: PoseArgolla, a: ArgollaSapo, br: number): PoseArgolla {
  if (a.suspenso !== true || !a.borde || a.ultima || a.estado !== "baile" || !p.visible) return p;
  const onda = Math.sin(Math.PI * Math.min(1, Math.max(0, a.u)));
  if (onda <= 1e-9) return p;
  const dx = p.x - a.borde.x, dz = p.z - a.borde.y;
  const d = Math.hypot(dx, dz);
  if (d <= 1e-9) return p;
  // Un arco corto alrededor del borde, a lo sumo del radio de la argolla.
  const teta = Math.min(1.1, (0.9 * br * p.esc * onda) / d);
  const cos = Math.cos(teta), sin = Math.sin(teta);
  const x = a.borde.x + dx * cos - dz * sin;
  const z = a.borde.y + dx * sin + dz * cos;
  // El bamboleo: se ladea más, como si fuera a caerse, y el canto gira con la vuelta.
  const inc = p.inclina + 0.22 * onda * (0.55 + 0.45 * Math.sin(a.edad * 9));
  const r = br * p.esc;
  const piso = TAPA_Y + r * (TORO_R * Math.sin(inc) + TORO_T);
  // Si la pose del plan ya iba cayéndose del canto (se desvanece fuera de la mesa), no se la levanta: sigue igual.
  const y = p.bajo >= TAPA_Y - 1e-9 ? Math.max(p.y, piso) : p.y;
  const bajo = y - r * (TORO_R * Math.sin(inc) + TORO_T);
  return { ...p, x, z, y, inclina: inc, rumbo: p.rumbo + teta * 1.5, gira: p.gira + 2.5 * onda, bajo };
}

/** Lo que ocupa la rana sobre la tapa, con sus manos y sus patas abiertas: medio ancho y medio fondo. */
export const HUELLA_RANA = { x: 0.475, z: 0.37 } as const;

/**
 * Corre lo justo a una argolla que en el dibujo tocaría a la rana: la deja al lado, en la misma dirección. `x` y `z` ya son del mundo
 * parejo (con lo hondo de la mesa), `r` es el radio de la argolla y `alto` cuánto está levantada: en el aire no hace falta, y al
 * bajar se corre de a poco, sin saltos. Es solo dibujo: el lugar del 2D, y con él quién gana, no cambia.
 */
export function alLadoDeLaRana(x: number, z: number, r: number, alto: number): { x: number; z: number } {
  const cerca = 1 - suave(alto / 0.4), d = Math.hypot(x, z);
  if (cerca <= 0) return { x, z };
  const ux = d > 1e-6 ? x / d : 0, uz = d > 1e-6 ? z / d : 1;
  const libre = 1 / Math.hypot(ux / (HUELLA_RANA.x + r), uz / (HUELLA_RANA.z + r));
  if (d >= libre) return { x, z };
  const q = d + (libre - d) * cerca;
  return { x: ux * q, z: uz * q };
}

/**
 * Dónde queda el grupo de la mesa en el mundo 3D: la cuenta de la casa (`mapa.a3D`) lleva el centro de la mesa del 2D, y la
 * escala pasa de unidades de la mesa a unidades del mundo (en profundidad, con el aplastamiento del 2D deshecho por `zc`).
 */
export function lugarDelMundo(mapa: Mapa, mesa: { cx: number; cy: number; sc: number; tilt: number }): { px: number; pz: number; K: number; Kz: number } {
  const [px, , pz] = mapa.a3D(mesa.cx, mesa.cy, 0);
  return { px, pz, K: mesa.sc * mapa.s, Kz: mesa.sc * mesa.tilt * mapa.s * mapa.perfil.zc };
}

/** La elevación de la cámara que corresponde al aplastamiento del 2D (`tilt`): en un celular, algo menos alta que de frente. */
export const elevacionDe = (tilt: number): number => (tilt > 0.8 ? 1.1 : Math.asin(Math.min(0.999, Math.max(0.2, tilt))));

/** Cómo se corrige la cámara. Cuánto se acerca o se aleja respecto de lo que encuadra el 2D, por pantalla: con perspectiva la fila de adelante se agranda y el cajón se salía por abajo. */
const AJUSTE = {
  ancho: { acerca: 1.22, levanta: -0.15, zc: 0.95, pie: -14, cielo: 26 },
  celular: { acerca: 1.04, levanta: -0.28, zc: 1.05, pie: 0, cielo: 20 },
};

/** El perfil de cámara del sapo. Conserva las proporciones del piso del 2D (`zc = 1 / sin(elevación)`) salvo lo que dice `AJUSTE`. */
export const perfilSapo = (tilt: number, delta = 0): PerfilMapa => {
  const a = tilt > 0.8 ? AJUSTE.celular : AJUSTE.ancho;
  const base = elevacionDe(tilt) + a.levanta;
  const f = perfilFiel(base, { fov: FOV, acerca: a.acerca, tam: 1, altoMira: 0, pieMira: a.pie });
  return { ...f, zc: f.zc * a.zc, elevacion: base + delta };
};

/**
 * El perfil con que se dibuja: la mesa va un poco más abajo del centro, para que arriba entren la tapia y el cielo. Ese corrimiento
 * mide lo mismo en la pantalla con cualquier acercamiento (`zoom`): de cerca no se lleva la mesa.
 */
export const conCielo = (p: PerfilMapa, tilt: number, zoom: number): PerfilMapa =>
  ({ ...p, pieMira: p.pieMira - (tilt > 0.8 ? AJUSTE.celular : AJUSTE.ancho).cielo / Math.max(1, zoom) });

/**
 * Lo más que se acerca la cámara 3D, en vez de los 1,45 a 1,6 del director del 2D. En 2D el acercamiento recorta la mesa en
 * plano; con perspectiva la fila de adelante se agranda además y los agujeros de abajo se salían de cuadro. Lo que el director
 * pide por encima de esto se achica en la misma proporción (el centro vuelve hacia el de la pantalla), sin saltos: hasta
 * `ZOOM_MAX` la cámara es la del director. Depende solo de la cámara del 2D, nunca de quién gana.
 */
export const ZOOM_MAX = 1.1;
export function camaraDelSapo(cam: Camara2D, w: number, h: number, tope = ZOOM_MAX): Camara2D {
  if (cam.zoom <= tope) return cam;
  const k = (tope - 1) / (cam.zoom - 1);
  return { ...cam, zoom: tope, x: w / 2 + (cam.x - w / 2) * k, y: h / 2 + (cam.y - h / 2) * k };
}

/** Cuánto baja o sube la cámara: entra más alta y baja en 2,5 s; con el empuje de emoción baja 4 grados más; en el golpe, 3 más. */
export function deltaCamara(t: number, tension: number, golpe: number): number {
  const entra = 0.105 * (1 - suave(t / 2.5));
  const empuje = -0.07 * suave(tension);
  const contra = golpe >= 0 ? -0.05 * suave((t - golpe) / 0.6) : 0;
  return entra + empuje + contra;
}

/**
 * Con el golpe, el patio se mira desde donde se lo miró todo el juego: la cámara deshace lo que bajó con la emoción. Más baja, la
 * cabeza de la rana tapaba el agujero de atrás justo cuando era el de quien gana.
 */
export const alzaDelGolpe = (t: number, golpe: number): number => (golpe >= 0 ? 0.12 * suave((t - golpe) / 0.6) : 0);

/**
 * La luz del mundo con la lluvia (1: la de siempre). Nunca baja: hasta el 22 de diciembre de 2026 el golpe apagaba la escena a la mitad
 * y era el cuadro más oscuro del juego. Ahora los focos suben y se quedan así.
 */
export function luzDelGolpe(t: number, llueve: number): number {
  return llueve < 0 || t < llueve ? 1 : 1 + 0.25 * suave((t - llueve) / 0.5);
}

/** La tapa salta un 2 % de su alto cuando cae la última argolla (en unidades de la mesa). */
export const saltoTapa = (t: number, adentro: number): number =>
  adentro >= 0 && t - adentro < 0.25 ? 0.03 * Math.sin((Math.PI * (t - adentro)) / 0.25) : 0;

/** Cuánto crece el anillo amarillo del agujero encendido del todo desde el golpe: un 15 % en 0,3 s. */
export const crecidaAnillo = (t: number, golpe: number): number => 1 + 0.15 * suave((t - golpe) / 0.3);

const camaraPrevia = new PerspectiveCamera(36, 1, 0.5, 4000);
const puntoPrevio = new Vector3();

/**
 * Dónde caería un punto 3D en la pantalla con la cámara que `motor.cuadro` pondría para esta cámara del 2D (la misma
 * `poseCamara` y la misma `aplicarPose`), sin dibujar: con esto las pruebas miden lo que se ve.
 */
export function proyectorDe(cam: Camara2D, w: number, h: number, u: number, perfil: PerfilMapa): (x: number, y: number, z: number) => { x: number; y: number } | null {
  const pose = poseCamara(cam, h, u, perfil);
  return (x, y, z) => {
    aplicarPose(camaraPrevia, pose, w / Math.max(1, h));
    puntoPrevio.set(x, y, z).project(camaraPrevia);
    if (puntoPrevio.z > 1) return null;
    return { x: ((puntoPrevio.x + 1) / 2) * w, y: ((1 - puntoPrevio.y) / 2) * h };
  };
}

/* ===================================================================== las tomas de los tiros */

/**
 * Las tomas de los tiros: la cámara es cosmética, nunca cambia dónde cae una argolla ni
 * quién gana; solo cambia desde dónde se mira lo que el 2D ya puso. Cada cuadro sigue siendo función de lo que llega.
 *
 * - `seguir`: mientras la argolla vuela la cámara baja, gira hacia el lado de la mano (se ve el tiro desde quien tira)
 *   y se arrima a la argolla; con el golpe vuelve a la del director. Antes la cámara no se movía con el tiro y no
 *   emocionaba (pedido del 6 de noviembre de 2026).
 * - `ultima`: la última argolla. La cámara mira al sapo del medio, más baja y más cerca, con todas las ranitas en cuadro: no sigue a
 *   la argolla, así no dice nada. Recién cuando cae se corre a la fiesta entera (`sapo-3d-final.ts`).
 *
 * El 2D marca la última argolla con `ultima` (es `final` en `tiemposDeTiros`, el último tiro del plan): por las
 * pruebas del plan, ese tiro es siempre el acierto del último premio.
 */
export const tomaDeArgolla = (a: ArgollaSapo): Toma => (a.ultima ? "ultima" : "seguir");

/**
 * Cuánto se mueve la cámara con la toma `seguir`, en el punto más cercano: cuánto baja y cuánto gira hacia la mano
 * (radianes), qué parte del camino hacia la argolla corre el centro y cuánto más se acerca sobre el tope de `ZOOM_MAX`.
 * En el celular la mesa ya ocupa casi todo el ancho: gira y se acerca menos, para que los agujeros de los costados no
 * salgan de cuadro (lo cuida la prueba con una cámara de three.js).
 */
export const SEGUIR = {
  ancho: { baja: 0.11, gira: 0.2, sigue: 0.3, acerca: 0.1 },
  celular: { baja: 0.18, gira: 0.1, sigue: 0.15, acerca: 0.04 },
} as const;
/** La parte del vuelo en que la cámara entra al tiro, y los segundos que tarda en volver después del golpe (el 2D lo suelta a los 0,8). */
const ENTRA_TIRO = 0.3;
const VUELVE = 0.7;
const esCelular = (tilt: number): boolean => tilt > 0.8;

/**
 * Qué tan metida está la cámara en el tiro de ahora (de 0 a 1) y hacia dónde mira (un punto de la mesa, o null). Sube
 * con el vuelo, sigue igual en el golpe y baja en `VUELVE` segundos; la boca de la rana también la suelta de a poco, y
 * la argolla que escupe no la vuelve a acercar. Con la última argolla en juego no hace nada: esa tiene su propia toma.
 */
export function cercaniaDelTiro(argollas: readonly ArgollaSapo[], golpes: readonly { t: number; punto: PuntoMesa }[], t: number): { cerca: number; foco: PuntoMesa | null } {
  if (argollas.some((a) => tomaDeArgolla(a) === "ultima")) return { cerca: 0, foco: null };
  let cerca = 0;
  let foco: PuntoMesa | null = null;
  const tomar = (c: number, p: PuntoMesa): void => {
    if (c > cerca) {
      cerca = c;
      foco = p;
    }
  };
  for (const a of argollas) {
    if (a.estado === "vuelo") tomar(suave(a.u / ENTRA_TIRO), a.suelo);
    else if (a.estado === "boca-entra" || a.estado === "oculta" || a.estado === "boca-sale") tomar(1 - suave(a.edad / VUELVE), a.suelo);
  }
  for (const g of golpes) if (t >= g.t) tomar(1 - suave((t - g.t) / VUELVE), g.punto);
  return { cerca, foco };
}

/** La cámara del 2D con la toma `seguir`: el centro corre hacia la argolla y el zoom sube un poco, sobre lo que dejó `camaraDelSapo`. */
export function camaraDelTiro(cam: Camara2D, cerca: number, foco: PuntoMesa | null, mesa: { cx: number; cy: number; sc: number; tilt: number }): Camara2D {
  if (cerca <= 0) return cam;
  const k = esCelular(mesa.tilt) ? SEGUIR.celular : SEGUIR.ancho;
  const zoom = cam.zoom * (1 + k.acerca * cerca);
  if (!foco) return { ...cam, zoom };
  const fx = mesa.cx + foco.x * mesa.sc, fy = mesa.cy + foco.y * mesa.sc * mesa.tilt;
  const s = k.sigue * cerca;
  return { ...cam, zoom, x: cam.x + (fx - cam.x) * s, y: cam.y + (fy - cam.y) * s };
}

/** El perfil con la toma `seguir`: más baja y girada hacia la mano. La cuenta de la casa (`zc`) no cambia: los agujeros quedan donde estaban. */
export function perfilDelTiro(p: PerfilMapa, cerca: number, tilt: number): PerfilMapa {
  if (cerca <= 0) return p;
  const k = esCelular(tilt) ? SEGUIR.celular : SEGUIR.ancho;
  return { ...p, elevacion: p.elevacion - k.baja * cerca, azimut: p.azimut + k.gira * cerca };
}

/** Lo que tarda en llegar a la toma de la fiesta. */
const VA_A_LA_FIESTA = 0.8;

/**
 * La toma `ultima`: cuánto se arrima al sapo del medio mientras la última argolla anda por el aire (`cerca`, de 0 a 1) y cuánto se
 * corrió a la de la fiesta (`fiesta`), que es 0 hasta que la argolla cayó. No recibe hacia dónde va la argolla ni quién se la quedó.
 */
export function pesoDeLaUltima(argollas: readonly ArgollaSapo[]): { cerca: number; fiesta: number } {
  const a = argollas.find((x) => tomaDeArgolla(x) === "ultima");
  if (!a) return { cerca: 0, fiesta: 0 };
  return a.estado === "corona" ? { cerca: 1, fiesta: suave(a.edad / VA_A_LA_FIESTA) } : { cerca: suave(a.u / 0.22), fiesta: 0 };
}

/** Cuánto baja y cuánto se arrima la cámara mientras la última argolla anda por el aire. */
export const ULTIMA = { baja: 0.1, acerca: 1.12 } as const;
export const camaraDeLaUltima = (cam: Camara2D, cerca: number): Camara2D => (cerca <= 0 ? cam : { ...cam, zoom: cam.zoom * (1 + (ULTIMA.acerca - 1) * cerca) });
export const perfilDeLaUltima = (p: PerfilMapa, cerca: number): PerfilMapa => (cerca <= 0 ? p : { ...p, elevacion: p.elevacion - ULTIMA.baja * cerca });

/** De la cámara `a` a la `b` con peso `w` (0: `a`; 1: `b`), en línea recta: sin saltos. */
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

/* ===================================================================== el cajón */

const INK: Record<"claro" | "oscuro", number> = { claro: 0x191919, oscuro: 0x16161f };
const MADERA: Record<"claro" | "oscuro", number> = { claro: 0xd29a5c, oscuro: 0x9a6a3c };
const CAJON: Record<"claro" | "oscuro", number> = { claro: 0x8f3520, oscuro: 0x5a2014 };

/* ---------------------------------------------------------------- la mesa rústica */

/**
 * Las medidas del cajón rústico, en unidades de la mesa. La mesa manda más en la escena: la tapa sobresale más del radio
 * del 2D (`SOBRE_TAPA` por lado), la losa es un tablón más grueso y el cuerpo patas más altas. Los agujeros no se mueven:
 * siguen saliendo del trazo del 2D, que vive en la cara de arriba; todo lo grande crece hacia afuera y hacia abajo.
 */
export const CAJON_MESA = {
  losa: 0.18,
  cuerpoAlto: 0.8,
  pataGrosor: 0.16,
  bordeGrosor: 0.13,
} as const;
/** Cuánto sobresale la tapa del radio de la mesa del 2D, por lado: un canto ancho que se ve de madera. */
export const SOBRE_TAPA = { x: 0.2, z: 0.17 } as const;
/** El ancho y el fondo de la tapa para el radio de la mesa del 2D. */
export const anchoCajon = (tableR: number): number => tableR * 2 + SOBRE_TAPA.x * 2;
export const fondoCajon = (tableR: number): number => tableR * 2 + SOBRE_TAPA.z * 2;

/**
 * La madera rústica: tablones de tonos más ricos que el plano de antes, con variación de tabla a tabla (más rojiza,
 * más clara, más tostada), para que la mesa parezca de madera de verdad y no de un solo color.
 */
export const MADERA_RUSTICA: Record<"claro" | "oscuro", readonly number[]> = {
  claro: [0xa87238, 0x96622f, 0xbc8a4e, 0x82541f],
  oscuro: [0x6e4520, 0x5c3818, 0x825428, 0x4c2d12],
};
/** El tono de la tabla `i`: siempre el mismo para la misma tabla (sale del índice, no del azar), ciclando la paleta. */
export const colorTabla = (tema: "claro" | "oscuro", i: number): number => {
  const tonos = MADERA_RUSTICA[tema];
  return tonos[((i % tonos.length) + tonos.length) % tonos.length] as number;
};

/**
 * El color de la raya `i` del aguayo: cicla por los cinco acentos del tema. Con estas rayas va la faja del canto de la
 * mesa, la banda del frente del cajón y la guarda de la tapa.
 */
export const franjaAguayo = (tema: "claro" | "oscuro", i: number): number => {
  const col = ACENTOS[tema];
  return col[((i % col.length) + col.length) % col.length] as number;
};
const AMARILLO = 0xffc629;
/** La mano que tira: la piel, las uñas y el puño de la camisa. */
const PIEL = 0xd99a72;
const UNIA = 0xf0c4a8;
const PUNIO = 0xf6efe2;

/**
 * La cara de la tapa: tablas viejas con sus vetas y sus nudos, gastadas donde caen las argollas, la guarda de triángulos de los
 * acentos en los bordes de adelante y atrás, y la luz de los focos (o del sol) ya puesta.
 */
function texturaTapa(b: Basura, tema: "claro" | "oscuro", ancho: number, fondo: number, { tapa: L, aniso }: Tamanos): CanvasTexture | null {
  const cx = pintura(`tapa ${tema} ${L}`, () => pintarTapa(tema, ancho, fondo, L));
  return cx && cerrarTextura(b, cx, false, aniso);
}

function pintarTapa(tema: "claro" | "oscuro", ancho: number, fondo: number, L: number): CanvasRenderingContext2D | null {
  const cx = lienzo(L, L);
  if (!cx) return null;
  const e = L / 1024, noche = tema === "oscuro", filas = 7, alto = L / filas;
  for (let f = 0; f < filas; f++) {
    // Cada tabla con el tono de la suya, sus vetas y una rendija a la siguiente.
    cx.fillStyle = hex(colorTabla(tema, f));
    cx.fillRect(0, f * alto, L, alto + 1);
    cx.fillStyle = `rgba(255,150,70,${0.06 + 0.2 * hash(f, 151)})`;
    cx.fillRect(0, f * alto, L, alto);
    vetas(cx, 0, f * alto, L, alto, f + 20, noche ? "#2a1206" : "#4a2609", Math.round(17 + 6 * hash(f, 152)), f % 3 === 1 ? 2 : 1);
    cx.fillStyle = "rgba(22,8,4,0.7)";
    cx.fillRect(0, f * alto - 1.5 * e, L, 3 * e);
    cx.fillStyle = "rgba(255,220,170,0.16)";
    cx.fillRect(0, f * alto + 2 * e, L, 1.5 * e);
    // Los clavos de cada punta.
    for (const x of [0.06, 0.94]) {
      cx.fillStyle = "rgba(20,10,8,0.7)";
      cx.beginPath();
      cx.arc(x * L, (f + 0.5) * alto, 4.5 * e, 0, 6.3);
      cx.fill();
      cx.fillStyle = "rgba(255,226,180,0.5)";
      cx.beginPath();
      cx.arc(x * L - 1.2 * e, (f + 0.5) * alto - 1.6 * e, 1.7 * e, 0, 6.3);
      cx.fill();
    }
  }
  // Lo gastado: un anillo más claro donde caen casi todas, y las marcas redondas de los golpes de siempre.
  const gasta = cx.createRadialGradient(L / 2, L / 2, L * 0.1, L / 2, L / 2, L * 0.44);
  gasta.addColorStop(0, "rgba(255,206,140,0)");
  gasta.addColorStop(0.62, noche ? "rgba(255,196,120,0.2)" : "rgba(255,226,176,0.26)");
  gasta.addColorStop(1, "rgba(255,206,140,0)");
  cx.fillStyle = gasta;
  cx.fillRect(0, 0, L, L);
  for (let i = 0; i < 46; i++) {
    const a = hash(i, 161) * 6.28, r = (0.16 + 0.26 * hash(i, 162)) * L, x = L / 2 + Math.cos(a) * r, y = L / 2 + Math.sin(a) * r, q = (9 + 15 * hash(i, 163)) * e, d = hash(i, 164) * 6.28;
    cx.lineWidth = (1 + 1.6 * hash(i, 165)) * e;
    cx.strokeStyle = "rgba(38,16,6,0.42)";
    cx.beginPath();
    cx.arc(x, y, q, d, d + 0.9 + 1.4 * hash(i, 166));
    cx.stroke();
    cx.strokeStyle = "rgba(255,222,170,0.3)";
    cx.beginPath();
    cx.arc(x + 1.4 * e, y + 1.8 * e, q, d, d + 0.8 + 1.2 * hash(i, 166));
    cx.stroke();
  }
  // La guarda: triángulos de los cinco acentos, mirando hacia adentro, en el borde de adelante y el de atrás.
  const borde = (CAJON_MESA.bordeGrosor / fondo) * L, banda = 40 * e, aspecto = ancho / fondo, cuantos = 21, paso = (L - 2 * borde) / cuantos;
  for (let k = 0; k < cuantos; k++) {
    const x = borde + k * paso;
    cx.fillStyle = hex(franjaAguayo(tema, k));
    for (const [y, s] of [[borde + 6 * e, 1], [L - borde - 6 * e, -1]] as const) {
      cx.beginPath();
      cx.moveTo(x + 3 * e, y);
      cx.lineTo(x + paso / 2, y + s * banda * aspecto);
      cx.lineTo(x + paso - 3 * e, y);
      cx.fill();
    }
  }
  // La pintura vieja se saltó: la madera asoma entre los triángulos.
  for (let i = 0; i < 150; i++) {
    const y = i % 2 ? borde + hash(i, 171) * banda : L - borde - hash(i, 171) * banda;
    cx.fillStyle = hex(colorTabla(tema, i));
    cx.globalAlpha = 0.75;
    cx.fillRect(borde + hash(i, 172) * (L - 2 * borde), y, (3 + 11 * hash(i, 173)) * e, (1 + 2.4 * hash(i, 174)) * e);
  }
  cx.globalAlpha = 1;
  grano(cx, L, L, 14, 22, 31);
  // La luz: de noche los focos la bañan desde atrás y las esquinas se pierden; de día, el sol parejo con las esquinas apenas más tibias.
  const luz = cx.createRadialGradient(L / 2, L * (noche ? 0.36 : 0.42), L * 0.06, L / 2, L * 0.48, L * 0.78);
  luz.addColorStop(0, noche ? "rgba(255,150,64,0.62)" : "rgba(255,240,206,0.34)");
  luz.addColorStop(0.45, noche ? "rgba(255,130,56,0.2)" : "rgba(255,236,200,0.12)");
  luz.addColorStop(1, "rgba(255,150,70,0)");
  cx.globalCompositeOperation = "screen";
  cx.fillStyle = luz;
  cx.fillRect(0, 0, L, L);
  cx.globalCompositeOperation = "multiply";
  const cierra = cx.createRadialGradient(L / 2, L * 0.44, L * 0.3, L / 2, L * 0.48, L * 0.8);
  cierra.addColorStop(0, "#ffffff");
  cierra.addColorStop(1, noche ? "#6b4038" : "#c9ad98");
  cx.fillStyle = cierra;
  cx.fillRect(0, 0, L, L);
  // La sombra del marco sobre las tablas.
  cx.fillStyle = noche ? "rgba(120,70,60,0.55)" : "rgba(170,120,90,0.55)";
  for (const [x, y, w, h] of [[borde, borde, L - 2 * borde, 9 * e], [borde, borde, 9 * e, L - 2 * borde], [L - borde - 6 * e, borde, 6 * e, L - 2 * borde], [borde, L - borde - 5 * e, L - 2 * borde, 5 * e]] as const) cx.fillRect(x, y, w, h);
  cx.globalCompositeOperation = "source-over";
  return cx;
}

/** La tela del aguayo con los acentos del tema: el camino que cuelga de la mesa y el puño de quien tira. */
function texturaAguayo(tema: "claro" | "oscuro", { aniso }: Tamanos): CanvasTexture | null {
  const cx = lienzo(512, 128);
  if (!cx) return null;
  pintarAguayo(cx, 512, 128, ACENTOS[tema], tema === "oscuro" ? "#a81e5e" : "#d02a7a");
  const t = new CanvasTexture(cx.canvas);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/** Las astillas del golpe: ocho por golpe, cinco golpes a la vez como mucho. Cada una es función de la hora y de su número. */
class Astillas {
  private readonly malla: InstancedMesh;
  private readonly d = new Object3D();
  private readonly eventos: { t0: number; x: number; z: number; fuerza: number; serie: number }[] = [];
  private serie = 0;
  private readonly vistos = new Set<number>();
  static readonly POR = 8;
  static readonly MAX = 5;

  constructor(padre: Object3D, geo: BoxGeometry, mat: Material, basura: Basura) {
    this.malla = new InstancedMesh(geo, mat, Astillas.POR * Astillas.MAX);
    this.malla.count = 0;
    this.malla.frustumCulled = false;
    basura.add({ dispose: () => this.malla.dispose() });
    padre.add(this.malla);
  }

  /** Registra un golpe una sola vez (por su hora). */
  nuevo(t: number, x: number, z: number, fuerza: number): void {
    const clave = Math.round(t * 1000);
    if (this.vistos.has(clave)) return;
    this.vistos.add(clave);
    this.eventos.push({ t0: t, x, z, fuerza, serie: this.serie++ });
    if (this.eventos.length > Astillas.MAX) this.eventos.shift();
  }

  /** `hondo`: cuánto se estira la mesa a lo hondo, porque el lugar del golpe viene en las medidas del 2D. */
  actualizar(t: number, cuantas: number, hondo: number): void {
    const d = this.d;
    let n = 0;
    for (const e of this.eventos) {
      const edad = t - e.t0;
      if (edad < 0 || edad > 0.7) continue;
      const vis = Math.max(2, Math.round(Astillas.POR * cuantas));
      for (let j = 0; j < vis; j++) {
        const a = hash(e.serie * 17 + j, 31) * Math.PI * 2;
        const v = (0.25 + 0.5 * hash(e.serie * 17 + j, 32)) * e.fuerza;
        const vy = (0.9 + 0.9 * hash(e.serie * 17 + j, 33)) * e.fuerza;
        const avance = (1 - Math.exp(-5 * edad)) / 5;
        d.position.set(e.x + Math.cos(a) * v * avance * 3, Math.max(0.01, 0.03 + vy * edad - 2.6 * edad * edad), e.z * hondo + Math.sin(a) * v * avance * 3);
        d.rotation.set(edad * (5 + 6 * hash(j, 34)), edad * (4 + 5 * hash(j, 35)), 0);
        d.scale.setScalar(1 - edad / 0.7);
        d.updateMatrix();
        this.malla.setMatrixAt(n++, d.matrix);
      }
    }
    this.malla.count = n;
    this.malla.instanceMatrix.needsUpdate = true;
  }
}

/** Lo que hace una ranita este cuadro. Desde el golpe la coronada se mueve sola con la hora: la fiesta de quien ganó sigue acá aunque el juego ya haya terminado. */
export const enLaFiesta = (r: RanitaDeLaMesa, t: number, golpe: number): RanitaDeLaMesa => (golpe >= 0 && r.cayo !== undefined ? { ...r, ...gestoDeCorona(r.cayo, t, golpe) } : r);

/** Qué argollas ya cayeron, y a qué hora. */
const caidas = (mesa: readonly RanitaDeLaMesa[]): { slot: number; t: number }[] => mesa.flatMap((r, slot) => (r.cayo === undefined ? [] : [{ slot, t: r.cayo }]));

const SUBE = new Vector3(0, 1, 0);
/** Un punto fuera de toda pantalla: donde va el nombre de un agujero que la cámara del final deja detrás. */
const FUERA = { x: -1e4, y: -1e4 };
/** Cuánto lugar hay entre el borde de atrás de la mesa y la pared, donde se para la gente. */
const DETRAS = 1.45;
/** Cuánto crece la mano respecto de sus medidas, para que la argolla le quepa entre los dedos. */
const MANO = 1.4;
/** Cuántas argollas puede haber a la vez: con varios premios sale un puñado. */
const MAX_ARGOLLAS = 14;
/** Cuántas ranitas entran en la fuente y a su alrededor. */
const MAX_FUENTE = 240;
/** El radio y el lugar de la pila en el patio: a la derecha de la mesa o, en un celular parado, adelante. */
export const PILA = { ancho: { x: 3.2, z: 2.1, r: 0.8 }, parado: { x: -0.85, z: 7.0, r: 0.76 } } as const;
/** Dónde duerme el perro. */
const PERRO = { ancho: { x: -2.86, z: 2.45 }, parado: { x: 0.72, z: 7.7 } } as const;
/** Y dónde, cuando la gente ya ocupa su lugar de siempre: adelante de la pila. */
const PERRO_CON_GENTE = { ancho: { x: 2.78, z: 3.44 }, parado: { x: 1.22, z: 7.75 } } as const;
/** Si una ranita puede sentarse en ese lugar del piso, en las medidas del patio. */
export function pisoLibre(x: number, z: number, parado: boolean): boolean {
  if (parado && JUNTO_A_LA_PILA.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.34)) return false;
  if (parado) return Math.abs(x) < 1.75 && z > 6.1 && z < 9 && Math.hypot(x - PERRO_CON_GENTE.parado.x, (z - PERRO_CON_GENTE.parado.z) * 1.15) > 0.72;
  return x > 1.98 && x < 6.2 && z > 1.3 && z < 5.2 && !(x > 4.3 && z < 1.85) && Math.hypot(x - PERRO_CON_GENTE.ancho.x, (z - PERRO_CON_GENTE.ancho.z) * 1.15) > 0.72;
}

/** Con cuánto detalle van las ranitas de la mesa y, según cuántas son, las de la fuente. */
const detalleDe = (n: Nivel3D): Detalle => (n === "alta" ? 0 : n === "media" ? 1 : 2);
export const detalleEnLaFuente = (n: Nivel3D, total: number): Detalle => (total <= 24 ? detalleDe(n) : total <= 48 && n === "alta" ? 1 : total <= 80 && (n === "alta" || n === "media") ? 2 : 3);

/** Lo que hace falta saber para armar la escena antes de dibujarla: la gente, y cuántas ranitas van a ir a la fuente. */
export interface LoQueSeArma {
  publico: Pick<ListaDelPatio, "nombres" | "mesa" | "saltan" | "casi"> | null;
  total: number;
}
export interface VistaSapo extends Vista3D<EntradaSapo>, ConFiesta {
  /** Arma la gente y deja lista la placa antes del primer cuadro, de a partes. Lo que falte lo completa `frame`: nunca hace falta llamarla. */
  preparar?(e: LoQueSeArma): Promise<void>;
}
/** El radio de la tapa. */
const MESA_R = 1.55;
/** Cuántas veces se le pregunta a la placa si ya armó sus programas, cada 16 milésimas, antes de seguir igual. */
const PREGUNTAS = 120;

export const fabricaSapo = (motor: Motor3D, o: OpcionesVista): VistaSapo => {
  const tema = o.tema, noche = tema === "oscuro";
  const B = motor.basura;
  const g = crearGeometrias(B);
  // El metal, la piel y la tela llevan el brillo pintado: la escena no prende ninguna luz (`sapo-3d-luz.ts`).
  const nivel0 = motor.ajustes.nivel, chica = nivel0 === "baja" || nivel0 === "minima", tamanos = TAMANOS[nivel0];
  const mat = new Lustres(B, tema, tamanos.bola);
  const tinta = INK[tema];
  motor.renderer.setClearColor(noche ? 0x1a1d4c : 0xa9d9ee);

  const mundo = new Group();
  motor.escena.add(mundo);
  const tintaBack = B.add(new MeshBasicMaterial({ color: tinta, side: BackSide }));
  /** El contorno de tinta de la casa: la misma pieza inflada, vista de atrás. */
  const contorno = (m: Mesh, grosor: number): void => void m.add(new Mesh(B.add(inflar(m.geometry, grosor)), tintaBack));

  /* ---------------------------------------------------------------- el patio */
  const texVeta = texturaVeta(B, tamanos);
  const patio = armarPatio(motor, tema, texVeta);
  mundo.add(patio.grupo);
  motor.escena.add(patio.cielo);
  // El perro duerme donde lo deje ver la pantalla: al costado de la mesa o, en un celular parado, adelante.
  const perro = armarPerro(B, mat, tintaBack, tema, !chica);
  perro.grupo.scale.setScalar(1.05);
  patio.grupo.add(perro.grupo);
  // La pila de piedra, con las ranitas que ya no están en la mesa, y la lluvia que traen entre todas.
  const fuente = armarFuente(B, tema, chica, PILA.ancho.r, PILA.ancho), lluvia = armarLluvia(B, tema, nivel0);
  patio.grupo.add(fuente.grupo, lluvia.grupo);
  patio.cielo.add(lluvia.cielo);
  // Si el aparato no da abasto en medio del show, lo que más cuesta de la escena se aligera en el acto, sin rearmarla.
  motor.alCambiarNivel((a) => {
    lluvia.aligerar(a.nivel);
    patio.aligerar(a.particulas);
    publico?.aligerar(a.nivel);
    // Las de la mesa, igual que las de la fuente. Se ponen todas de nuevo en cada cuadro, así que alcanza con cambiar la malla.
    if (detalleDe(a.nivel) > enMesa.detalle) {
      enMesa.malla.removeFromParent();
      enMesa = ranitasDeLaMesa(a.nivel);
    }
  });
  // Las luces de la gente están desde el principio: si llegaran con ella, la placa tendría que rearmar los programas de todo lo demás.
  const luces = lucesDeLaGente(tema);
  patio.grupo.add(luces.cielo, luces.foco, luces.foco.target);
  // Los muñecos se arman con la primera lista que llega, y la de un show no cambia.
  let publico: Publico | null = null;
  const llegaLaGente = (lista: Pick<ListaDelPatio, "nombres" | "mesa" | "saltan" | "casi">): Publico => {
    const ellas = armarPublico(motor, lista, tema, PISO_Y, texVeta, luces);
    patio.grupo.add(ellas.grupo);
    return ellas;
  };
  /** En la vitrina la escena mide un cuarto de pantalla: ahí van más simples, y solo las que entran en su lista. */
  const enLaVitrina = !!o.caja, entranEnLaFuente = enLaVitrina ? EN_LA_FUENTE : MAX_FUENTE;
  const detalleAhora = (total: number): Detalle => Math.max(enLaVitrina ? 1 : 0, detalleEnLaFuente(motor.ajustes.nivel, total)) as Detalle;
  /** Las ranitas de la fuente. Son las que más suman: si llegan muchas más o el aparato no da abasto, salen más simples desde ese cuadro. */
  const ranitasDeLaFuente = (total: number): Ranitas => {
    const detalle = detalleAhora(total);
    if (enFuente && detalle <= enFuente.detalle) return enFuente;
    enFuente?.malla.removeFromParent();
    enFuente = new Ranitas(B, mat, "fuente", detalle, entranEnLaFuente);
    patio.grupo.add(enFuente.malla);
    return enFuente;
  };
  /** Todo lo que el primer cuadro haría junto: la gente, los programas de la placa y las texturas. */
  function* antesDelPrimero(e: LoQueSeArma): Generator<unknown> {
    compilado = true;
    if (e.publico && !publico) {
      yield* moldearPublico(e.publico, motor.ajustes.nivel);
      publico = llegaLaGente(e.publico);
      yield;
    }
    if (e.total && !enFuente) ranitasDeLaFuente(e.total);
    // De a uno, y también los de lo que todavía no se ve: la lluvia y el arcoíris aparecen con la corona.
    deUnaPasada(motor.escena);
    for (const x of unaPorPrograma(motor.escena)) {
      motor.renderer.compile(x, motor.camara, motor.escena);
      yield;
    }
    let faltan = PREGUNTAS;
    for (const p of [...(motor.renderer.info.programs ?? [])] as { isReady?(): boolean; getUniforms(): unknown }[]) {
      // Pedirle sus datos a un programa que la placa todavía arma deja la página esperándola.
      while (p.isReady && !p.isReady() && faltan-- > 0) yield ESPERA;
      p.getUniforms();
      yield;
    }
    const texturas = new Set<Texture>();
    motor.escena.traverse((x) => {
      for (const m of [(x as Mesh).material ?? []].flat() as MeshMatcapMaterial[]) for (const t of [m.map, m.matcap]) if (t) texturas.add(t);
    });
    for (const t of texturas) {
      motor.renderer.initTexture(t);
      yield;
    }
  }
  let vive = true;
  /** Ya se pidieron los programas de la placa: antes de empezar, de a uno, o en el primer cuadro si nadie preparó nada. */
  let compilado = false;
  /** Los materiales de la mesa, que se apagan con el golpe junto con el patio, y su color de siempre. */
  const apagables: { color: Color; base: Color }[] = [];
  const apaga = <M extends MeshBasicMaterial>(m: M): M => {
    apagables.push({ color: m.color, base: m.color.clone() });
    return B.add(m);
  };

  // La guirnalda de banderines, un poco más abajo que la de los focos: una cuerda y triángulos de los cinco acentos.
  const NB = 23, NC = 24;
  const trianguloGeo = B.add(new BufferGeometry());
  trianguloGeo.setAttribute("position", new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, -1, 0], 3));
  const banderines = new Instancias(trianguloGeo, apaga(new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide })), NB, B);
  const cuerdas = new Instancias(g.caja, B.add(new MeshBasicMaterial({ color: tinta })), NC, B);
  const xG0 = -2.35, xG1 = 2.35, zG = CABLE_Z - 0.02;
  const yCuerda = (u: number): number => 1.3 - 0.46 * 4 * u * (1 - u);
  const luzB = new Color(), haciaSala = new Vector3(0, 0.2, 0.98);
  for (let i = 0; i < NB; i++) {
    const u = (i + 0.5) / NB, x = xG0 + (xG1 - xG0) * u, l = luzEn(tema, x, yCuerda(u) - 0.1, zG, haciaSala, luzB);
    banderines.poner(i, x, yCuerda(u), zG, 0.185, 0.2, 1, 0, new Color(ACENTOS[tema][i % 5]).multiply(l).multiplyScalar(noche ? 0.85 : 0.95).getHex());
  }
  for (let i = 0; i < NC; i++) {
    const ua = i / NC, ub = (i + 1) / NC, ax = xG0 + (xG1 - xG0) * ua, bx = xG0 + (xG1 - xG0) * ub, ay = yCuerda(ua), by = yCuerda(ub);
    const h = new Object3D();
    h.position.set((ax + bx) / 2, (ay + by) / 2, zG);
    h.rotation.z = Math.atan2(by - ay, bx - ax);
    h.scale.set(Math.hypot(bx - ax, by - ay) + 0.01, 0.014, 0.014);
    h.updateMatrix();
    cuerdas.ponerMatriz(i, h.matrix);
  }
  banderines.malla.userData.figura = "guirnalda";
  banderines.usar(NB);
  cuerdas.usar(NC);
  cuerdas.fin();
  patio.grupo.add(banderines.malla, cuerdas.malla);

  /* ---------------------------------------------------------------- la mesa */
  // Todo lo que es de la tapa se estira a lo hondo lo que diga la cámara (`mesa.scale.z`); lo que está vivo, no.
  const mesa = new Group(), vivos = new Group();
  mundo.add(mesa, vivos);
  const tableR = MESA_R;
  const ancho = anchoCajon(tableR), fondo = fondoCajon(tableR);
  const losa = CAJON_MESA.losa, cuerpoAlto = CAJON_MESA.cuerpoAlto, gp = CAJON_MESA.pataGrosor, gb = CAJON_MESA.bordeGrosor;
  const lejos = fondo / 2 + DETRAS;
  const madera = new Fusion(tema, `mesa ${tema}`), en = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);
  const tabla = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, gana = 1): void => {
    madera.sumar(new BoxGeometry(w, h, d, Math.max(1, Math.round(w / 0.4)), Math.max(1, Math.round(h / 0.3)), Math.max(1, Math.round(d / 0.4))), { color, m: en(x, y, z), z0: lejos, uv: 0.62, gana: gana * (noche ? 1.55 : 0.95), relleno: noche ? 0.42 * gana : 0, apoyo: { y: PISO_Y, alto: 0.5, cuanto: 0.55 } });
  };
  const frente = (fondo * 0.97) / 2;
  tabla(ancho * 0.97, cuerpoAlto - 0.14, fondo * 0.97, 0, -losa - (cuerpoAlto - 0.14) / 2, 0, colorTabla(tema, 0));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) tabla(gp, cuerpoAlto + losa, gp, sx * (ancho / 2 - gp / 2), -(cuerpoAlto + losa) / 2, sz * (fondo / 2 - gp / 2), colorTabla(tema, 3), 1.15);
  // El marco: cuatro vigas gruesas alrededor de la tapa, un pelo más altas que las tablas.
  const bh = losa + 0.024, by = -losa / 2 + 0.012;
  for (const s of [-1, 1]) {
    tabla(ancho + 0.02, bh, gb, 0, by, s * (fondo / 2 - gb / 2 + 0.01), colorTabla(tema, 1), 1.5);
    tabla(gb, bh, fondo - gb * 2 + 0.02, s * (ancho / 2 - gb / 2 + 0.01), by, 0, colorTabla(tema, 1), 1.5);
  }
  // Los cinco cajoncitos del frente, donde caen las argollas, con su marco y su pomo de bronce.
  const paso = (ancho * 0.97) / 5, yCajon = -losa - cuerpoAlto * 0.46;
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * paso;
    tabla(paso * 0.82, cuerpoAlto * 0.62, 0.03, x, yCajon, frente + 0.006, colorTabla(tema, 3), 0.75);
    tabla(paso * 0.72, cuerpoAlto * 0.5, 0.04, x, yCajon, frente + 0.018, CAJON[tema], 1.5);
  }
  mesa.add(new Mesh(madera.geometria(B), apaga(new MeshBasicMaterial({ vertexColors: true, map: texVeta }))));
  const pomos = new Instancias(B.add(new SphereGeometry(1, 14, 10)), mat.plano(AMARILLO), 5, B);
  for (let i = 0; i < 5; i++) pomos.poner(i, (i - 2) * paso, yCajon, frente + 0.062, 0.034, 0.034, 0.034);
  pomos.usar(5);
  pomos.fin();
  mesa.add(pomos.malla);
  // La cara pintada va antes que las sombras, y las sombras antes que todo lo demás: ver `sombra`.
  const texTapa = texturaTapa(B, tema, ancho, fondo, tamanos);
  const cara = new Mesh(B.add(new PlaneGeometry(ancho, fondo).rotateX(-Math.PI / 2)), apaga(new MeshBasicMaterial(texTapa ? { map: texTapa, color: noche ? 0xffd8ac : 0xffeed8 } : { color: MADERA[tema] })));
  cara.renderOrder = -3;
  mesa.add(cara);
  // El camino de aguayo que cuelga del borde de adelante, con su caída y sus flecos.
  const texAguayo = texturaAguayo(tema, tamanos);
  if (texAguayo) B.add(texAguayo);
  const matFaja = apaga(new MeshBasicMaterial({ map: texAguayo, color: noche ? 0xffd9b4 : 0xffffff, side: DoubleSide }));
  const faja = new PlaneGeometry(ancho * 0.52, 0.56, 24, 8), pf = faja.getAttribute("position");
  for (let i = 0; i < pf.count; i++) {
    const v = 0.28 - pf.getY(i), x = pf.getX(i);
    // Arriba se acuesta sobre el marco; de ahí para abajo cuelga, con unas ondas suaves.
    if (v < 0.14) pf.setXYZ(i, x, 0.03, fondo / 2 + 0.028 - (0.14 - v));
    else pf.setXYZ(i, x, 0.03 - (v - 0.14), fondo / 2 + 0.034 + 0.02 * Math.sin(x * 9) * Math.min(1, (v - 0.14) * 4));
  }
  mesa.add(new Mesh(B.add(faja), matFaja));
  const flecos = new Instancias(g.caja, apaga(new MeshBasicMaterial({ color: 0xffffff })), 40, B);
  for (let i = 0; i < 40; i++) {
    const x = -ancho * 0.26 + ((i + 0.5) * ancho * 0.52) / 40;
    flecos.poner(i, x, -0.43, fondo / 2 + 0.034 + 0.02 * Math.sin(x * 9), 0.018, 0.09, 0.012, 0, franjaAguayo(tema, i));
  }
  flecos.usar(40);
  flecos.fin();
  mesa.add(flecos.malla);

  /* ---------------------------------------------------------------- las sombras */
  const blanda = texturaBlanda(B), aro = texturaBlanda(B, true);
  const manto = B.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  /**
   * Una sombra sobre la tapa. Va apenas por debajo de las tablas y se dibuja solo donde ellas la tapan, justo después de la tapa y antes
   * que todo lo demás: así se corta en el borde de la mesa en vez de quedar flotando en el aire.
   */
  const sombra = (textura: CanvasTexture | null, opacidad: number): Mesh => {
    const m = B.add(new MeshBasicMaterial({ color: noche ? 0x14060c : 0x2c1410, map: textura, opacity: textura ? opacidad : 0, depthWrite: false, depthFunc: GreaterDepth, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor }));
    const x = new Mesh(manto, m);
    x.position.y = -0.012;
    x.renderOrder = -2;
    vivos.add(x);
    return x;
  };
  /** Hacia dónde se corre la sombra por cada unidad de altura: los focos están atrás, y el sol, adelante a la izquierda. */
  const CORRE = noche ? ([0.06, 0.4] as const) : ([0.42, -0.3] as const);
  // La del cajón, en el piso.
  const sombraCajon = new Mesh(manto, B.add(new MeshBasicMaterial({ color: noche ? 0x0c0614 : 0x3a2030, map: blanda, transparent: true, opacity: noche ? 0.92 : 0.6, depthWrite: false })));
  sombraCajon.scale.set(ancho * 0.98, 1, fondo * 1.02);
  sombraCajon.position.set(noche ? 0 : 0.6, PISO_Y + 0.008, noche ? 0.45 : -0.2);
  sombraCajon.visible = !!blanda;
  sombraCajon.renderOrder = 1;
  mesa.add(sombraCajon);

  const sombraPerro = new Mesh(manto, sombraCajon.material);
  sombraPerro.scale.set(0.95, 1, 0.72);
  sombraPerro.renderOrder = 1;
  sombraPerro.userData.fija = true;
  patio.grupo.add(sombraPerro);

  /* ---------------------------------------------------------------- los agujeros */
  const MAX_AG = 12;
  const discos = new Instancias(B.add(new CircleGeometry(1, 28).rotateX(-Math.PI / 2)), B.add(new MeshBasicMaterial({ map: texturaHoyo(B, tema) })), MAX_AG, B);
  mesa.add(discos.malla);
  const toroAro = B.add(new TorusGeometry(1, 0.13, chica ? 6 : 8, chica ? 22 : 32).rotateX(Math.PI / 2));
  const aros = new Instancias(toroAro, mat.de("esmalte", 0xffffff, { propio: "aro" }), MAX_AG, B);
  aros.malla.userData.figura = "agujero";
  mesa.add(aros.malla);
  const anilloGanador = new Mesh(B.add(new TorusGeometry(1, 0.2, 10, 40).rotateX(Math.PI / 2)), mat.plano(AMARILLO));
  anilloGanador.visible = false;
  mesa.add(anilloGanador);

  /* ---------------------------------------------------------------- las ranitas */
  const ranitasDeLaMesa = (n: Nivel3D): Ranitas => {
    const ellas = new Ranitas(B, mat, "mesa", detalleDe(n), MAX_AG);
    ellas.malla.userData.figura = "ranita";
    vivos.add(ellas.malla);
    return ellas;
  };
  let enMesa = ranitasDeLaMesa(nivel0);
  let enFuente: Ranitas | null = null;
  const coronas = new InstancedMesh(B.add(geoCorona(!chica)), mat.de("esmalte", 0xffcf3a, { propio: "corona" }), MAX_AG);
  // Oro que brilla de noche: la banda es casi plana y con el metal de las argollas se veía marrón.
  (coronas.material as MeshMatcapMaterial).color.setRGB(1.3, 0.84, 0.1);
  coronas.frustumCulled = false;
  coronas.count = 0;
  B.add({ dispose: () => coronas.dispose() });
  vivos.add(coronas);

  /* ---------------------------------------------------------------- la rana */
  const fr = 0.34;
  const rana = armarRana(B, mat, tintaBack, tema, fr, !chica);
  rana.grupo.userData.figura = "rana";
  vivos.add(rana.grupo);
  const sombraRana = sombra(blanda, 0.95);
  sombraRana.scale.set(1.75 * fr, 1, 1.5 * fr);
  sombraRana.position.set(CORRE[0] * 0.3, -0.012, CORRE[1] * 0.3 + 0.02);

  /* ---------------------------------------------------------------- la mano */
  // Una mano derecha, palma abajo, que lleva la argolla entre el pulgar y los dedos. Solo es dibujo: dónde está y cómo se mueve lo
  // decide el cuadro con lo que manda el 2D.
  const mano = new Group();
  vivos.add(mano);
  const piel = mat.de("piel", PIEL), unia = mat.de("esmalte", UNIA);
  const DEDOS = [[-0.052, 0.94, 0.1], [-0.018, 1.08, 0.02], [0.017, 1.02, -0.05], [0.05, 0.82, -0.15]] as const;
  const palma = new Mesh(B.add(forma("palma", () => esculpir(fundir(0.035,
    bulto(0, 0, -0.005, 0.078, 0.034, 0.078), bulto(0.004, 0.002, 0.07, 0.046, 0.034, 0.06), bulto(-0.056, -0.01, 0.018, 0.036, 0.03, 0.05),
    ...DEDOS.map(([x]) => bulto(x, 0.012, -0.066, 0.021, 0.022, 0.022))), [0, 0, 0], 0.22, 30, 20))), piel);
  mano.add(palma);
  contorno(palma, 0.0055);
  // Índice, medio, anular y meñique. Cada dedo vive en un grupo con su pivote en el nudillo: así se curva con la flexión que manda el
  // 2D, y en reposo (rotación 0) queda apenas caído, como una mano suelta.
  const dedos: { g: Group; peso: number }[] = [];
  const PESO_DEDO = [1.05, 1, 0.95, 0.85]; // el meñique cierra menos
  // Los cuatro son el mismo dedo, más corto o más largo: tres dibujos (la piel, su contorno y las uñas) y no doce.
  const formaDedo = B.add(tubo([[0, 0, 0.012], [0, 0.004, -0.036], [0, -0.008, -0.074], [0, -0.034, -0.104]], (u) => 0.0195 - 0.0045 * u, 10, 9));
  const cuatro = (geo: BufferGeometry, m: Material): InstancedMesh => {
    const x = new InstancedMesh(geo, m, DEDOS.length);
    x.frustumCulled = false;
    B.add({ dispose: () => x.dispose() });
    mano.add(x);
    return x;
  };
  const pielDedos = cuatro(formaDedo, piel), tintaDedos = cuatro(B.add(inflar(formaDedo, 0.005)), tintaBack), unias = cuatro(g.esfera, unia);
  const enElDedo = DEDOS.map(([, largo]) => pieza(g.esfera, unia, 0, -0.018, -0.106 * largo, 0.0105, 0.0055, 0.013));
  DEDOS.forEach(([dx, largo, gira], i) => {
    const dedoG = new Group();
    dedoG.position.set(dx, 0.004, -0.066);
    const dedo = new Group(), una = enElDedo[i] as Mesh;
    dedo.rotation.y = gira;
    dedo.scale.set(1, 1, largo);
    una.rotation.x = -0.9;
    una.position.z /= largo;
    una.scale.z /= largo;
    dedoG.add(dedo);
    dedo.add(una);
    dedos.push({ g: dedoG, peso: PESO_DEDO[i] ?? 1 });
  });
  /** Pone los cuatro dedos como quedaron sus nudillos. */
  const ponerDedos = (): void => {
    dedos.forEach(({ g: dedoG }, i) => {
      dedoG.updateMatrixWorld(true);
      pielDedos.setMatrixAt(i, (dedoG.children[0] as Group).matrixWorld);
      tintaDedos.setMatrixAt(i, (dedoG.children[0] as Group).matrixWorld);
      unias.setMatrixAt(i, (enElDedo[i] as Mesh).matrixWorld);
    });
    for (const x of [pielDedos, tintaDedos, unias]) x.instanceMatrix.needsUpdate = true;
  };
  const pulgarG = new Group();
  pulgarG.position.set(-0.066, -0.012, 0.0);
  mano.add(pulgarG);
  const pulgar = new Mesh(B.add(tubo([[0.01, 0, 0.02], [-0.026, -0.006, -0.02], [-0.026, -0.016, -0.062], [-0.004, -0.028, -0.092]], (u) => 0.024 - 0.006 * u, 10, 9)), piel);
  pulgarG.add(pulgar);
  contorno(pulgar, 0.005);
  // El brazo entra desde abajo a la derecha de la pantalla (hacia la cámara y a la derecha). La muñeca va entre
  // la palma y el antebrazo: se echa atrás recogiendo el impulso y arrea el látigo adelante en la suelta.
  const munecaG = new Group();
  munecaG.position.set(0.004, 0.002, 0.085);
  mano.add(munecaG);
  const dirBrazo = new Vector3(0.5, 0.05, 0.86).normalize();
  const antebrazo = new Group();
  munecaG.add(antebrazo);
  antebrazo.quaternion.setFromUnitVectors(SUBE, dirBrazo);
  /** El contorno de todo el brazo, junto. */
  const filos = new Fusion(tema);
  const tramo = (y0: number, y1: number, r: (u: number) => number, m: Material, filo = 0.006, tramos = 6, lados = 14): Mesh => {
    const x = new Mesh(B.add(tubo([[0, y0, 0], [0, (y0 + y1) / 2, 0], [0, y1, 0]], r, lados, tramos)), m);
    antebrazo.add(x);
    filos.sumar(inflar(x.geometry, filo), { luz: false, color: 0 });
    return x;
  };
  tramo(-0.02, 0.2, (u) => 0.036 + 0.006 * u, piel);
  // El puño de la camisa, la vuelta de aguayo y la manga del color de quien tira, con sus pliegues.
  tramo(0.16, 0.2, () => 0.056, mat.de("piel", PUNIO));
  const matAguayo = mat.de("piel", 0xffffff, { map: texAguayo, propio: "aguayo" });
  tramo(0.23, 0.4, (u) => 0.066 + 0.004 * Math.sin(u * 3.1), matAguayo);
  const matManga = mat.de("piel", 0xe93d9c, { propio: "manga" });
  tramo(0.4, 3.9, (u) => 0.066 + 0.05 * Math.min(1, u * 2.4) + 0.0045 * Math.sin(u * 118) * Math.max(0.25, 1 - u * 5), matManga, 0.007, chica ? 24 : 80, chica ? 9 : 14);
  antebrazo.add(new Mesh(filos.geometria(B), tintaBack));
  const sombraMano = sombra(blanda, 0.75), sombraBrazo = sombra(blanda, 0.7);

  /* ---------------------------------------------------------------- las argollas */
  const toroArgolla = B.add(new TorusGeometry(TORO_R, TORO_T, chica ? 8 : 12, chica ? 22 : 36).rotateX(Math.PI / 2));
  const matArgolla = mat.plano(AMARILLO);
  const cascoArgolla = B.add(inflar(toroArgolla, 0.075));
  const toroAnillo = B.add(new TorusGeometry(1, 0.045, 7, 44).rotateX(Math.PI / 2));
  /** Todas las argollas en tres dibujos: el metal, su contorno y el aro nítido del último tiro. Y otro para sus sombras. */
  const juego = (geo: BufferGeometry, m: Material): InstancedMesh => {
    const x = new InstancedMesh(geo, m, MAX_ARGOLLAS);
    x.count = 0;
    x.frustumCulled = false;
    B.add({ dispose: () => x.dispose() });
    vivos.add(x);
    return x;
  };
  const toros = juego(toroArgolla, matArgolla), cascos = juego(cascoArgolla, tintaBack), anillos = juego(toroAnillo, matArgolla);
  toros.userData.figura = "argolla";
  const molde = sombra(aro, 0.85), sombras = juego(manto, molde.material as Material);
  vivos.remove(molde);
  sombras.renderOrder = -2;
  const astillas = new Astillas(vivos, B.add(new BoxGeometry(0.035, 0.012, 0.018)), apaga(new MeshBasicMaterial({ color: noche ? 0xe8b06a : 0xe0b27a })), B);

  /* ---------------------------------------------------------------- por cuadro */
  let K = 1, Kz = 1, px = 0, pz = 0;
  let ultimosAgujeros: readonly PuntoMesa[] = [];
  let radioAro = 0.15;
  const n = new Vector3(), v = new Vector3(), w = new Vector3();
  const banderin = new Object3D(), cosa = new Object3D(), fijaEnY = new Quaternion();
  const ondas: Onda[] = [];
  /** Los lugares de la fuente, que se arman una vez por tamaño de lista y por pantalla. */
  let lugares: { clave: string; en: LugarEnLaFuente[] } = { clave: "", en: [] };
  const lugarDe = (k: number, total: number, parado: boolean): LugarEnLaFuente => {
    const clave = `${total}|${parado}`, p = PILA[parado ? "parado" : "ancho"];
    if (lugares.clave !== clave) lugares = { clave, en: Array.from({ length: total }, (_, i) => lugarEnLaFuente(i, total, (x, z) => pisoLibre(p.x + x * p.r, p.z + z * p.r, parado))) };
    return lugares.en[k] ?? { x: 0, z: 1.34, donde: "piso" };
  };
  /** El filo de la tapia, en el mundo. El cielo se apoya ahí mire quien mire: el juego o la fiesta de quien ganó. */
  let borde: readonly [number, number, number] = [0, 0, 0];
  motor.escena.onBeforeRender = (_r, _e, camara) => patio.seguir(camara.position.x, camara.position.y, camara.position.z, borde);
  const gesto: { -readonly [K in keyof GestoDibujado]: GestoDibujado[K] } = { sube: 1, baja: 0, garganta: 0, ojos: 1, boca: 0, mira: [0, 0], luz: 0 };

  /** Dónde está el patio en el mundo, para la fiesta. */
  let zDelPatio = 0;
  /** Las ranitas que ahora van por el aire hacia la fuente, por su lugar en la salida: dónde y de qué tamaño, en las medidas del patio. */
  const volando = new Map<number, readonly [number, number, number, number]>();
  const vista: VistaSapo = {
    conSuGente: true,
    /**
     * La fiesta de quien ganó, en este mismo patio y bajo la misma lluvia: adelante de la mesa, con el sapo cantando, la pila llena de
     * ranitas y la gente atrás. Se lleva puesta la corona de su ranita.
     */
    fiesta: ({ retrato }) => {
      const alPatio = (x: number, z: number, giro: number, alto: number) => ({ x: px + K * x, y: K * PISO_Y, z: pz + K * (zDelPatio + z), giro, alto: K * alto });
      return {
        lugar: alPatio(0, FIESTA[retrato ? "parado" : "ancho"].z, 0, FIESTA[retrato ? "parado" : "ancho"].alto),
        ancho: K * (retrato ? 6 : 11),
        // Lo que cae acá es la lluvia, y la pinta el cuadro del patio con la hora.
        cae: "nada",
        obsequio: () => {
          const cosa = new Group(), corona = new Mesh(coronas.geometry, coronas.material);
          corona.scale.set(10.5, 9, 10.5);
          corona.position.y = 15.5;
          corona.rotation.x = -0.08;
          cosa.add(corona);
          return { cosa, donde: "cabeza" };
        },
        gente: {
          donde: (persona) => {
            const p = publico?.donde(persona);
            // Desde su grada y de un salto por arriba de la mesa, como quienes se corren al costado (`correrAlCostado`).
            return p ? { ...alPatio(p.x, p.z, p.mira, p.alto), y: K * (PISO_Y + p.banca + p.salta), salta: K * SALTA_LA_MESA } : null;
          },
          sacar: (persona) => publico?.sacar(persona),
        },
      };
    },
    frame(e) {
      const m = e.mesa;
      // La toma `seguir` de cada tiro: baja, gira hacia la mano y se arrima a la argolla, sobre la cámara del director.
      const tiro = cercaniaDelTiro(e.argollas, e.golpes, e.t);
      const director = camaraDelSapo(e.cam, e.w, e.h);
      // La toma de la última argolla: se arrima al sapo del medio, y recién cuando cayó se corre a la fiesta entera.
      const ultima = pesoDeLaUltima(e.argollas);
      const perfil = conCielo(perfilDeLaUltima(perfilDelTiro(perfilSapo(m.tilt, deltaCamara(e.t, e.tension, e.golpe) + alzaDelGolpe(e.t, e.golpe)), tiro.cerca, m.tilt), ultima.cerca), m.tilt, director.zoom);
      // La toma manda sobre la cámara del director. Con la última argolla ya puesta, en todas las pantallas, manda la de la fiesta.
      const cam = camaraDeLaUltima(camaraDelTiro(director, tiro.cerca, tiro.foco, m), ultima.cerca), enLaToma = ultima.fiesta, parado = e.h > e.w;
      // La cuenta de la casa fija el lugar del mundo 2D en el 3D; la elevación base mantiene el piso con las proporciones del 2D.
      motor.cuadro({ ...e, cam }, perfil, (mapa, pose) => {
        ({ px, pz, K, Kz } = lugarDelMundo(mapa, m));
        // El mundo es parejo; lo hondo de la mesa sigue la cuenta del 2D, y las cosas vivas toman de ahí su lugar sin deformarse.
        const hondo = Kz / K;
        mundo.position.set(px, 0, pz);
        mundo.scale.setScalar(K);
        mesa.scale.z = hondo;
        const zPared = -(fondo / 2) * hondo - DETRAS;
        patio.grupo.position.z = zDelPatio = zPared;
        const tz = e.trazo;
        ultimosAgujeros = tz.holes;
        radioAro = tz.holeR;
        const coro = e.coro, luz = luzDelGolpe(e.t, coro.llueveDesde);
        for (const a of apagables) a.color.copy(a.base).multiplyScalar(0.35 + 0.65 * luz);
        patio.cuadro(e.t, luz);
        perro.cuadro(e.t, coro.llueveDesde, luz);
        const aLoAncho = e.w / m.sc;
        const cual = parado ? "parado" : "ancho";
        const cama = ((coro.publico?.nombres.length ?? 0) > (parado ? 12 : 6) ? PERRO_CON_GENTE : PERRO)[cual];
        perro.grupo.position.set(cama.x, PISO_Y, cama.z);
        perro.grupo.visible = sombraPerro.visible = aLoAncho > (parado ? 4.2 : 5.2);
        sombraPerro.position.set(perro.grupo.position.x + (noche ? -0.03 : 0.1), PISO_Y + 0.006, perro.grupo.position.z + (noche ? 0.12 : 0.02));
        rana.apagar(luz);
        for (let i = 0; i < NB; i++) {
          // Los banderines se mecen con el aire, en ola.
          const u = (i + 0.5) / NB;
          banderin.position.set(xG0 + (xG1 - xG0) * u, yCuerda(u) - 0.005, zG + 0.012);
          banderin.rotation.set(0.28 * Math.sin(e.t * 1.7 - i * 0.55) + 0.1 * Math.sin(e.t * 3.1 + i), 0, Math.atan((yCuerda(u + 0.02) - yCuerda(u - 0.02)) / (0.04 * (xG1 - xG0))));
          banderin.scale.set(0.185, 0.2, 1);
          banderin.updateMatrix();
          banderines.ponerMatriz(i, banderin.matrix);
        }
        banderines.fin();

        // La tapa salta un 2 % de su alto cuando cae la última argolla.
        mesa.position.y = vivos.position.y = saltoTapa(e.t, e.adentro);

        // Los agujeros.
        discos.usar(tz.holes.length);
        aros.usar(tz.holes.length);
        anilloGanador.visible = false;
        const tam = tamDeRanita(parado), R = tz.holeR * tam, enFiesta = e.golpe >= 0 && e.adentro >= 0 ? e.t - e.golpe : -1;
        ondas.length = 0;
        let nr = 0;
        for (let s = 0; s < tz.holes.length; s++) {
          const h = tz.holes[s] as PuntoMesa;
          const ag = e.agujeros[s] as AgujeroSapo;
          const f = Math.max(0.0001, ag.nace);
          const lit = ag.lit > 0;
          discos.poner(s, h.x, 0.006, h.y, tz.holeR * f * 0.98, 1, tz.holeR * f * 0.98);
          const r = tz.holeR * 1.08 * f;
          aros.poner(s, h.x, 0.0155 * tz.holeR / 0.145, h.y, r, r * (lit ? 1.5 : 1), r, 0, lit ? AMARILLO : ag.aro);
          if (ag.lit >= 1 && e.golpe >= 0) {
            anilloGanador.visible = true;
            const k = crecidaAnillo(e.t, e.golpe) * (coro.mesa[s]?.crece ?? 1);
            anilloGanador.position.set(h.x, 0.02, h.y);
            anilloGanador.scale.set(tz.holeR * 1.1 * k, tz.holeR * 1.3, tz.holeR * 1.1 * k);
          }
          // Su ranita, asomada: gira el cuerpo hacia lo que mira, y con los ojos lo que falta.
          const suya = coro.mesa[s], g = suya && enLaFiesta(suya, e.t, e.golpe);
          if (!g?.esta) continue;
          let yaw = 0, my = 0;
          if (g.mira) {
            const dx = g.mira.x - h.x, dz = (g.mira.y - h.y) * hondo;
            yaw = Math.max(-1.15, Math.min(1.15, Math.atan2(dx, dz + 0.9)));
            my = 0.6;
          }
          cosa.position.set(h.x, 0, h.y * hondo);
          cosa.rotation.set(0, yaw * 0.8, g.menea);
          cosa.scale.setScalar(R * (g.crece ?? 1));
          cosa.updateMatrix();
          gesto.sube = g.sube;
          gesto.baja = g.baja;
          gesto.garganta = g.garganta;
          gesto.ojos = g.ojos * parpadeo(s, e.t);
          gesto.boca = g.boca;
          gesto.mira = [Math.max(-1, Math.min(1, yaw * 0.9)), my];
          gesto.luz = g.luz;
          enMesa.poner(nr++, cosa.matrix, g.color, gesto);
        }
        enMesa.usar(nr);
        discos.fin();
        aros.fin();

        // La fuente, y quienes cantan desde ahí.
        const pila = PILA[cual], agranda = pila.r / PILA.ancho.r, cantan = coro.fuente.reduce((a, f) => a + f.canta, 0) / Math.max(1, coro.fuente.length);
        fuente.grupo.position.set(pila.x, PISO_Y, pila.z);
        fuente.grupo.scale.setScalar(agranda);
        // Con la gente está siempre: ahí saltan las que salen, y la toma del final la muestra en cualquier pantalla.
        fuente.grupo.visible = !!coro.publico || aLoAncho > (parado ? 2.5 : 4.6);
        fuente.cuadro(e.t, luz, Math.min(1, cantan * 1.6));
        volando.clear();
        if (coro.fuente.length) {
          const cantoras = ranitasDeLaFuente(coro.total);
          const suTam = tamDeLaFuente(coro.total) * pila.r;
          // Por dónde mira la cámara el lugar de un nombre, para que la ranita salga de ahí.
          let rayo: ((p: PuntoMesa) => void) | null = null;
          coro.fuente.forEach((f, k) => {
            if (k >= entranEnLaFuente) return;
            const alegre = enFiesta >= 0 ? fiestaDeLaFuente(k, enFiesta) : f;
            const l = lugarDe(k, coro.total, parado), x = e.t - f.sale, u = Math.min(1, Math.max(0, x / SALTO_A_LA_FUENTE));
            const y = PISO_Y + (l.donde === "agua" ? AGUA_Y * pila.r + suTam * 0.02 : l.donde === "borde" ? BORDE_Y * pila.r + suTam * 0.32 : suTam * 0.32);
            v.set(pila.x + l.x * pila.r, y, pila.z + l.z * pila.r);
            const flota = l.donde === "agua" ? 1 : 0;
            v.y += flota * suTam * 0.14 * Math.sin(e.t * 2.2 + k * 1.9) + alegre.salta * suTam * 1.1;
            let crece = 1, inclina = flota * 0.1 * Math.sin(e.t * 1.7 + k), gira = 0.5 * (hash(k, 541) - 0.5) - l.x * 0.35, estira = 0;
            if (u < 1) {
              if ("agujero" in f.desde) {
                const h = tz.holes[f.desde.agujero] as PuntoMesa;
                w.set(h.x, 0.05, h.y * hondo - zPared);
              } else {
                if (!rayo) {
                  aplicarPose(camaraPrevia, pose, e.w / Math.max(1, e.h));
                  const de = new Vector3(...pose.pos), eje = new Vector3(...pose.mira).sub(de), lejos = eje.length() * 0.62;
                  eje.normalize();
                  rayo = (p) => {
                    w.set((p.x / e.w) * 2 - 1, 1 - (p.y / e.h) * 2, 0.5).unproject(camaraPrevia).sub(de);
                    w.multiplyScalar(lejos / Math.max(1e-6, w.dot(eje))).add(de);
                    w.set((w.x - px) / K, w.y / K, (w.z - pz) / K - zPared);
                  };
                }
                rayo(f.desde.pantalla);
              }
              // De frente a la sala, apenas volcada hacia adonde va: lo que se ve es su cara, no su espalda.
              gira = 0.7 * Math.sign(v.x - w.x);
              const alza = 0.55 + 0.25 * Math.hypot(v.x - w.x, v.z - w.z) * 0.4;
              v.set(w.x + (v.x - w.x) * u, w.y + (v.y - w.y) * u + 4 * alza * u * (1 - u), w.z + (v.z - w.z) * u);
              // La que sale de su nombre crece de golpe. La que salta de la mesa va de su tamaño al de la fuente.
              crece = "agujero" in f.desde ? 1 + (Math.min(1.6, R / suTam) - 1) * (1 - u) : (0.35 + 0.65 * suave(x / 0.14)) * (1 + 0.5 * (1 - u));
              inclina = -0.35 + 0.95 * u;
              estira = Math.sin(Math.PI * u);
              volando.set(k, [v.x, v.y, v.z, suTam * crece]);
            } else if (l.donde === "agua" && x < SALTO_A_LA_FUENTE + 0.8) {
              // Plop.
              const q = (x - SALTO_A_LA_FUENTE) / 0.8;
              v.y -= suTam * 0.7 * Math.exp(-q * 5) * Math.cos(q * 14);
              ondas.push({ x: v.x, y: PISO_Y + AGUA_Y * pila.r + 0.012, z: v.z, r: suTam * (0.8 + 2.6 * q), alfa: 0.9 * (1 - q), oro: 0 });
            }
            cosa.position.copy(v);
            cosa.rotation.set(inclina * (u < 1 ? 1 : 0.4), gira, u < 1 ? 0 : inclina * 0.6);
            cosa.scale.set(suTam * crece * (1 - 0.12 * estira), suTam * crece * (1 + 0.16 * estira), suTam * crece);
            cosa.updateMatrix();
            gesto.sube = 1;
            gesto.baja = 0;
            gesto.garganta = alegre.canta;
            gesto.ojos = parpadeo(k + 5, e.t);
            gesto.boca = 0.6 * alegre.canta;
            gesto.mira = [Math.max(-1, Math.min(1, (-pila.x - l.x) * 0.25)), 0.35];
            gesto.luz = 0;
            cantoras.poner(k, cosa.matrix, f.color, gesto);
          });
          cantoras.usar(Math.min(entranEnLaFuente, coro.fuente.length));
        } else enFuente?.usar(0);
        if (enFuente) enFuente.malla.visible = fuente.grupo.visible;

        // Cada croar con corona cruza la mesa como una onda de luz.
        // Con muchas a la vez cada una alumbra menos: juntas, lo mismo que una.
        const alumbra = 1 / Math.sqrt(Math.max(1, coro.croares.filter((c) => e.t - c.t < 1.1).length));
        for (const c of coro.croares) {
          const h = tz.holes[c.agujero], q = (e.t - c.t) / 1.1;
          if (h && q >= 0 && q < 1) for (const atras of [0, 0.16]) if (q > atras) ondas.push({ x: h.x, y: 0.035, z: h.y * hondo - zPared, r: 0.2 + 3.1 * salida3(q - atras), alfa: 0.85 * alumbra * (1 - q) ** 1.3 * (atras ? 0.5 : 1), oro: 1 });
        }
        lluvia.cuadro(e.t, coro.cielo, ondas);

        // La gente, alrededor de la mesa y en las gradas.
        if (coro.publico) {
          publico ??= llegaLaGente(coro.publico);
          const sigue = e.argollas.find((a) => a.estado !== "mano" && a.estado !== "oculta");
          publico.cuadro({ t: e.t, golpes: e.golpes, canta: coro.publico.canta, adentro: e.adentro, vuelan: coro.publico.vuelan, ultima: coro.publico.ultima, golpe: e.golpe >= 0 ? e.t - e.golpe : -1 }, { parado, medio: medioDelFondo(aLoAncho, parado) },
            sigue ? [sigue.suelo.x, 0.2 + sigue.alto, sigue.suelo.y * hondo - zPared] : [0, 0.3, -zPared], luz);
        }

        // La rana.
        const r = e.rana;
        rana.poner(enFiesta >= 0 ? { ...r, boca: 0.72 + 0.28 * Math.sin(e.t * 9), garganta: 1 + 0.1 * Math.max(0, Math.sin(e.t * 9)) } : r);
        const atras = r.labio >= 0 && r.labio < 0.6 ? -0.14 * Math.sin((Math.PI * r.labio) / 0.6) : 0;
        let giro = 0;
        if (r.mira && e.golpe >= 0) {
          const ang = Math.atan2(r.mira.x, Math.max(0.2, r.mira.y + 1.5));
          giro = Math.max(-0.5, Math.min(0.5, ang)) * suave((e.t - e.golpe) / 0.5);
        }
        rana.grupo.rotation.set(atras, giro, 0);

        // La mano: la argolla está donde el 2D dice que está la mano, y la mano la agarra desde atrás.
        const mn = e.mano;
        mano.visible = mn.visible;
        // En el celular la mesa mide menos píxeles por unidad y la mano y el brazo se perdían: se agrandan lo que hace falta.
        const crece = Math.max(1, Math.min(1.6, 190 / m.sc));
        const hy = 0.2 - 0.07 * mn.swing, hz = (mn.punto.y + 0.09 * mn.swing) * hondo;
        mano.position.set(mn.punto.x + 0.03 * crece, hy + 0.055 * crece, hz + 0.23 * crece);
        mano.rotation.set(0.15 * mn.swing, 0.1, 0);
        mano.scale.setScalar(MANO * crece);
        matManga.color.setHex(mn.manga);
        // Los dedos se curvan con la flexión que manda el 2D (o con el impulso, si no hay señal) y la muñeca
        // arrea el látigo en la suelta. Con las señales en reposo las rotaciones quedan en 0: la pose de siempre.
        const agarra = agarraDe(mn.flex, mn.fase, mn.swing);
        for (const d of dedos) d.g.rotation.x = 0.35 - 0.6 * agarra * d.peso;
        ponerDedos();
        pulgarG.rotation.x = 0.1 - 0.2 * agarra;
        munecaG.rotation.x = munecaDe(mn.fase, mn.swing);
        sombraMano.visible = sombraBrazo.visible = mn.visible;
        sombraMano.position.set(mano.position.x + CORRE[0] * 0.25 + 0.03, -0.012, mano.position.z + CORRE[1] * 0.25 - 0.06 * crece);
        sombraMano.scale.set(0.2 * crece, 1, 0.24 * crece);
        sombraBrazo.position.set(sombraMano.position.x + 0.42 * crece, -0.012, sombraMano.position.z + 0.75 * crece);
        sombraBrazo.rotation.y = Math.atan2(dirBrazo.x, dirBrazo.z);
        sombraBrazo.scale.set(0.17 * crece, 1, 0.8 * crece);

        // Las argollas.
        const manoMundo: [number, number, number] = [mn.punto.x + 0.03, hy, mn.punto.y + 0.09 * mn.swing + 0.02];
        const bocaMundo: [number, number, number] = [0, 0.72 * fr, 0.5 * fr];
        const brArgolla = e.radio;
        let na = 0, ns = 0, ni = 0, nc = 0;
        const ellas = e.argollas.slice(0, MAX_ARGOLLAS);
        ellas.forEach((a) => {
          if (a.estado === "corona") {
            // La argolla se abre, le salen cinco puntas y queda puesta. Va con su cabeza: sube, baja y se menea con ella.
            const h = tz.holes[a.agujero ?? -1], suya = coro.mesa[a.agujero ?? -1], g = suya && enLaFiesta(suya, e.t, e.golpe);
            if (!h || !g || nc >= MAX_AG) return;
            const suyo = R * (g.crece ?? 1), abre = suave((a.edad - 0.05) / 0.3), r0 = Math.min(brArgolla, suyo * 0.66), r = r0 + (suyo * 0.7 - r0) * abre;
            cosa.position.set(h.x - Math.sin(g.menea) * suyo * CORONILLA, suyo * (CORONILLA + (g.sube - 1) * SUBIDA) - suyo * 0.02, h.y * hondo - suyo * 0.12);
            cosa.rotation.set(-0.14, a.edad * 0.25 * (1 - abre), g.menea);
            cosa.scale.set(r, r * (0.35 + 0.65 * abre + 0.25 * Math.sin(Math.PI * abre)), r);
            cosa.updateMatrix();
            coronas.setMatrixAt(nc++, cosa.matrix);
            return;
          }
          const p = teeterSapo(poseArgolla(a, brArgolla, fr, manoMundo, bocaMundo), a, brArgolla);
          if (!p.visible) return;
          // La que cae o rueda cerca de la rana pasa al lado, nunca a través.
          const suelta = !a.ultima && !a.camino && (a.estado === "vuelo" || a.estado === "rueda" || a.estado === "baile");
          const donde = suelta ? alLadoDeLaRana(p.x, p.z * hondo, brArgolla * p.esc, p.y - brArgolla * TORO_T) : { x: p.x, z: p.z * hondo };
          n.set(Math.sin(p.inclina) * Math.cos(p.rumbo), Math.cos(p.inclina), Math.sin(p.inclina) * Math.sin(p.rumbo));
          cosa.position.set(donde.x, p.y, donde.z);
          cosa.quaternion.setFromUnitVectors(SUBE, n);
          cosa.scale.setScalar(brArgolla * p.esc);
          cosa.updateMatrix();
          toros.setMatrixAt(na, cosa.matrix);
          cascos.setMatrixAt(na++, cosa.matrix);
          // El aro nítido del último tiro, como en el 2D: plano y apoyado alrededor de la argolla.
          if (a.ultima && a.estado === "vuelo") {
            cosa.scale.multiplyScalar(1.6);
            cosa.updateMatrix();
            anillos.setMatrixAt(ni++, cosa.matrix);
          }
          // La sombra sobre la tapa: sale de una luz fija, igual para todos los tiros.
          const sobreTapa = a.estado === "vuelo" || a.estado === "rueda" || a.estado === "baile" || a.estado === "boca-sale" || a.estado === "mano";
          const alto = Math.max(0, p.y - brArgolla * TORO_T);
          // Muy arriba la sombra se borra: tan corrida de la argolla, sería una mancha de nadie en la madera.
          const borra = Math.min(1, Math.max(0, (1.15 - alto) / 0.25));
          if (sobreTapa && a.alfa > 0.05 && borra > 0 && aro) {
            const k = brArgolla * p.esc * 1.45 * (1 + Math.min(0.5, alto * 0.4)) * borra;
            cosa.position.set(donde.x + alto * CORRE[0] + 0.008, -0.012, donde.z + alto * CORRE[1] + 0.008);
            cosa.quaternion.copy(fijaEnY);
            cosa.scale.set(k, 1, k);
            cosa.updateMatrix();
            sombras.setMatrixAt(ns++, cosa.matrix);
          }
        });
        for (const [x, cuantas] of [[toros, na], [cascos, na], [anillos, ni], [sombras, ns], [coronas, nc]] as const) {
          x.count = cuantas;
          x.instanceMatrix.needsUpdate = true;
        }

        // Las astillas.
        for (const golpeado of e.golpes) astillas.nuevo(golpeado.t, golpeado.punto.x, golpeado.punto.y, golpeado.fuerza);
        astillas.actualizar(e.t, motor.ajustes.particulas, hondo);

        // La fiesta entera: el motor aplica la pose después de este dibujo.
        if (enLaToma > 0) {
          const donde = publico?.lugares(), final = lugaresDeLaFiesta({
            personas: donde?.a ?? [], tam: donde?.tam ?? 1, piso: PISO_Y, pared: zPared, fuente: pila,
            // Con el tamaño que van a tener, así la cámara no respira mientras crecen.
            coronadas: coro.mesa.flatMap((q, s) => {
              const h = tz.holes[s] as PuntoMesa, r = q.cayo === undefined ? 0 : R * creceLaCoronada(s, Infinity, caidas(coro.mesa), tz, parado);
              return r ? [{ x: h.x, z: h.y * hondo, r: 1.1 * r, alto: ALTO_DE_CORONADA * r }] : [];
            }),
            ranitas: coro.fuente.map((_, k) => lugarDe(k, coro.total, parado)).filter((l) => l.donde === "piso"),
          });
          const p = camaraDeLaFiesta(final, donde?.tam ?? 1, e.zona ?? { x0: 0, y0: 0, x1: e.w, y1: e.h }, e.w, e.h, FOV, e.golpe >= 0 ? e.t - e.golpe : -1), alMundo = ([x, y, z]: readonly [number, number, number]): [number, number, number] => [px + K * x, K * y, pz + K * z];
          Object.assign(pose, mezclarPose(pose, { ...p, pos: alMundo(p.pos), mira: alMundo(p.mira) }, enLaToma));
        }
        // El horizonte va siempre derecho: la inclinación del director no pasa al patio.
        pose.giro = 0;
        borde = [px, K * (TAPIA_Y + 0.13), pz + K * zPared];
        if (!compilado) {
          compilado = true;
          compilarYa(motor, o.caja);
        }
      });
      // Lo que el 2D usa para anclar sus nombres, medallas y el foco a lo que la cámara 3D ve. En la toma de la fiesta, lo que quedara
      // detrás de la cámara va fuera de la pantalla y no vuelve al lugar de la cámara 2D.
      const cerca = enLaToma > 0;
      e.puente.aPantalla = (p, alto = 0) => motor.proyectar(px + K * p.x, K * alto, pz + Kz * p.y) ?? (cerca ? FUERA : null);
      e.puente.persona = (i) => {
        const p = publico?.donde(i);
        if (!p) return null;
        const pisa = PISO_Y + p.banca + p.salta, a = motor.proyectar(px + K * p.x, K * (pisa + p.alto), pz + K * (zDelPatio + p.z)), b = motor.proyectar(px + K * p.x, K * pisa, pz + K * (zDelPatio + p.z));
        return a && b ? { x: a.x, arriba: a.y, pie: b.y, ancho: 0.55 * (b.y - a.y) } : null;
      };
      e.puente.enElAire = (k) => {
        const p = volando.get(k);
        if (!p) return null;
        const a = motor.proyectar(px + K * p[0], K * (p[1] + 0.9 * p[3]), pz + K * (zDelPatio + p[2])), b = motor.proyectar(px + K * p[0], K * (p[1] - 0.5 * p[3]), pz + K * (zDelPatio + p[2]));
        return a && b ? { x: a.x, arriba: a.y, pie: b.y, ancho: b.y - a.y } : null;
      };
      e.puente.caras = () => {
        const donde = publico?.lugares();
        return donde ? donde.a.flatMap((l) => {
          const [x, y, z, r] = caraDePersona(l, donde.tam, PISO_Y), c = motor.proyectar(px + K * x, K * y, pz + K * (zDelPatio + z)), b = motor.proyectar(px + K * (x + r), K * y, pz + K * (zDelPatio + z));
          return c && b ? [{ x0: 2 * c.x - b.x, x1: b.x, y0: c.y - (b.x - c.x), y1: c.y + (b.x - c.x) }] : [];
        }) : [];
      };
    },
    pantallaDe(id) {
      // El agujero `id`: el centro de su aro en la pantalla y lo que mide de ancho.
      const h = ultimosAgujeros[id];
      if (!h) return null;
      const c = motor.proyectar(px + K * h.x, 0, pz + Kz * h.y);
      const b = motor.proyectar(px + K * (h.x + radioAro), 0, pz + Kz * h.y);
      return c && b ? { x: c.x, y: c.y, alto: Math.abs(b.x - c.x) * 2 } : null;
    },
    preparar: (e) => porPasos(antesDelPrimero(e), () => vive).catch((err: unknown) => console.warn("[3d] el patio no se armó antes de empezar", err)),
    destruir() {
      vive = false;
      motor.escena.onBeforeRender = () => undefined;
      motor.escena.remove(mundo, patio.cielo);
    },
  };
  return vista;
};

/** Lo que el juego recibe para verse en 3D: cómo se arma la vista y, si está, cómo dejar respirar a la página entre una parte y otra. */
export type MontajeSapo = ((...a: Parameters<Montaje3D<EntradaSapo>>) => VistaSapo | null) & { respiro?: () => Promise<void> };

/** `definir3D` arma el motor y la vista; acá se le suma `preparar`, que es del sapo. */
export const montaje: MontajeSapo = (lienzoPixi, o) => {
  const hecha: { vista?: VistaSapo } = {};
  const base = definir3D<EntradaSapo>((motor, op) => (hecha.vista = fabricaSapo(motor, op)))(lienzoPixi, o), propia = hecha.vista;
  return base && propia ? { ...base, preparar: async (e) => propia.preparar?.(e) } : null;
};

/** Todo lo que cuesta armar el patio y no depende de quién gana, de a un pedazo: las figuras, las texturas y la gente de la lista. */
export function* porHacerDelSapo(tema: "claro" | "oscuro", nivel: Nivel3D, nombres: readonly string[]): Generator<void> {
  const chica = nivel === "baja" || nivel === "minima", tamanos = TAMANOS[nivel], b = new Basura(), mat = new Lustres(b, tema, tamanos.bola), tinta = b.add(new MeshBasicMaterial());
  const enLaFuente = nombres.length - 1;
  const pasos: (() => unknown)[] = [
    ...porHacerDeLaRana(!chica), () => mat.de("metal", 0xffffff), () => mat.de("esmalte", 0xffffff), () => mat.de("piel", 0xffffff), () => armarRana(b, mat, tinta, tema, 1, !chica), () => armarPerro(b, mat, tinta, tema, !chica),
    () => armarPatio({ basura: b, ajustes: ajustes3D(nivel, entornoDelEquipo3D()) }, tema, null), () => armarFuente(b, tema, chica, PILA.ancho.r, PILA.ancho),
    () => geoRanita("mesa", detalleDe(nivel)), () => enLaFuente > 0 && geoRanita("fuente", detalleEnLaFuente(nivel, enLaFuente)), () => geoCorona(!chica),
    () => texturaVeta(b, tamanos), () => texturaAdobe(b, tamanos), () => texturaPiso(b, tamanos), () => texturaTapa(b, tema, anchoCajon(MESA_R), fondoCajon(MESA_R), tamanos),
  ];
  try {
    for (const hace of pasos) {
      hace();
      yield;
    }
  } finally {
    b.vaciar();
  }
  yield* moldearPublico({ nombres, mesa: [] }, nivel);
}

/** El montaje del show, que tiene todo el armado por delante. La vitrina arma la suya de una. */
const conRespiro: MontajeSapo = Object.assign((...a: Parameters<Montaje3D<EntradaSapo>>) => montaje(...a), { respiro });

/** Con qué va a arrancar el show en este aparato. */
const conQueArranca = (nombres: readonly string[]): Generator<void> => porHacerDelSapo(showDeNoche() ? "oscuro" : "claro", nivelInicial3D(entornoDelEquipo3D()).nivel, nombres);
let adelantado: { de: string; sigue: boolean; soltar(): void } | null = null;
const dejarLoAdelantado = (): void => {
  if (adelantado) adelantado.sigue = false;
  adelantado?.soltar();
  adelantado = null;
};

/** Con la lista ya cerrada, va haciendo todo eso mientras la página no tiene nada que hacer. Otra lista reemplaza a la anterior. */
export const preparar3D = (nombres: readonly string[]): void => {
  const de = nombres.join("\n");
  if (adelantado?.de === de) return;
  const este = { de, sigue: true, soltar: guardarMoldes() };
  dejarLoAdelantado();
  adelantado = este;
  enLosRatosLibres(conQueArranca(nombres), () => este.sigue);
};

/**
 * Lo que `registro.ts` busca: no hace falta editar ningún otro archivo para que el sapo aparezca en 3D. Lo que no se adelantó se termina antes de
 * armar la escena, dejando respirar a la página: hacerlo todo en el primer cuadro la dejaba quieta casi un segundo.
 */
export const lanzador3D = async (): Promise<Lanzador> => {
  const m = await import("../pixi/sapo");
  return async (names, winners, beacon, done) => {
    const soltar = guardarMoldes();
    dejarLoAdelantado();
    try {
      await porPasos(conQueArranca(names)).catch((err: unknown) => console.warn("[3d] el patio no se adelantó", err));
      await m.sapoPixi(names, winners, beacon, done, conRespiro);
    } finally {
      soltar();
    }
  };
};
