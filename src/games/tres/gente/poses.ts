/**
 * Lo que sabe hacer una persona. Una pose no mueve huesos: dice dónde van las manos, los pies, la cadera y la cabeza, y acá se
 * calcula el resto, con el codo y la rodilla donde corresponde. Así un pie apoyado no se despega del piso cuando el cuerpo se
 * mueve, los brazos siempre salen del hombro y se pasa de una pose a otra sin saltos.
 *
 * Todo es función de la hora `t` y de un número propio de cada uno (`fase`), sin azar: dos personas nunca se mueven a la vez.
 */
import { SEPARADOR, type Clave } from "../../../personajes/clave";
import type { Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import { H, HUESOS, M } from "./huesos";
import type { V3 } from "./molde";
import type { Gesto } from "./telar";

export const POSES = ["quieta", "saludar", "festejar", "aplaudir", "senalar", "sostener", "sentarse", "montar", "alzar", "agitar"] as const;
export type Pose = (typeof POSES)[number];

/** Una mano: dónde va la muñeca, para dónde van los dedos, para dónde mira la palma, para dónde sale el codo y cuánto se cierra. */
interface Mano { p: V3; dedos: V3; palma: V3; codo: V3; cierra: number }
interface Pie { p: V3; giro: number; punta: number }
/** La postura entera, con la persona parada en el origen y mirando a `+z`. Los giros van en radianes: cabeceo, giro y ladeo. */
interface Postura {
  cadera: V3;
  caderaGiro: V3;
  pecho: V3;
  aire: number;
  cabeza: V3;
  manos: [Mano, Mano];
  /** Cuántas veces su largo miden los brazos: para llegar por afuera hasta arriba de la cabeza se estiran, como en la lista. */
  brazos: number;
  indice: number;
  pies: [Pie, Pie];
  rodillas: V3;
  cuelga: V3;
  /** Dónde va lo que sostiene, y cuánto se ladea. */
  cosa: V3;
  cosaLadeo: number;
}

/** Lo propio de cada uno para moverse. */
export interface Aire {
  readonly fase: number;
  /** Para dónde inclina la cabeza cuando está quieto: el de su dibujo. */
  readonly ladea: number;
  readonly atenta: number;
  /** Cuánto le sale por delante lo que lleva colgado: con una cámara en el pecho, las manos se juntan más adelante. */
  readonly bulto: number;
  /** Cómo se para cuando no hace nada. */
  readonly porte: Porte;
}
/** Los brazos caídos, una mano en la cintura, las dos atrás, una en la cámara o las dos en las correas de la mochila. */
export type Porte = "suelto" | "cintura" | "atras" | "camara" | "correas";

/** Cómo se mueve y cómo se para alguien: sale de su nombre y de lo que lleva encima. */
export function aireDe(clave: Clave | null, e: Eleccion): Aire {
  const nombre = (clave ?? "").split(SEPARADOR)[0] ?? "", azar = semilla(`fase ${nombre}`);
  const porte: Porte = e.detalle === "mochila" ? "correas" : e.detalle === "camara" && azar % 5 < 3 ? "camara" : (["suelto", "cintura", "atras"] as const)[clave === null ? 0 : azar % 3] ?? "suelto";
  return { fase: (azar % 1000) / 1000, ladea: e.pose === "ladeada" ? 1 : 0, atenta: e.pose === "atenta" ? 1 : 0, bulto: e.detalle === "camara" ? 1 : 0, porte };
}

const { sin, cos, abs, max, min, PI } = Math;
const suave = (k: number): number => k * k * (3 - 2 * k);
const sube = (a: number, b: number, x: number): number => suave(max(0, min(1, (x - a) / (b - a))));

/** Una mano en la cintura, con el codo para afuera. */
const enLaCintura = (s: number): Mano => ({ p: [s * 11.8, 16.8, 2.8], dedos: [-s * 0.75, -0.55, 0.5], palma: [-s * 0.5, 0.5, -0.6], codo: [s, 0.05, -0.55], cierra: 0.3 });

function quieta(t: number, { fase, ladea, atenta, porte }: Aire): Postura {
  const f = fase * 6.28, r = sin(t * 1.9 + f), peso = sin(t * 0.7 + f * 2), mira = sin(t * 0.43 + f * 3), lado = fase > 0.5 ? 1 : 0;
  const mano = (s: number): Mano => ({ p: [s * 12.9 + peso * 0.3, 17.4 + r * 0.25, 1.8], dedos: [s * 0.1, -1, 0.22], palma: [-s, 0, 0.12], codo: [s * 0.5, 0, -1], cierra: 0.32 });
  const pie = (s: number): Pie => ({ p: [s * 4.7, M.tobillo, 0.2], giro: s * 0.24, punta: 0 });
  const p: Postura = {
    cadera: [peso * 0.55, -0.35 + r * 0.12, 0], caderaGiro: [0, 0, -peso * 0.03], pecho: [-0.02 + r * 0.012, mira * 0.05, peso * 0.045 + ladea * 0.05], aire: r,
    cabeza: [0.02 - r * 0.02 - atenta * 0.03, mira * 0.12 + atenta * 0.1, ladea * 0.11 - peso * 0.02 + sin(t * 0.9 + f) * 0.015],
    manos: [mano(-1), mano(1)], brazos: 1, indice: 0.32, pies: [pie(-1), pie(1)], rodillas: [0.12, 0, 1], cuelga: [r * 0.03, 0, peso * 0.05], cosa: [0, 24, 14], cosaLadeo: 0,
  };
  const s = lado ? 1 : -1;
  if (porte === "cintura") {
    p.manos[lado] = enLaCintura(s);
    p.cadera = [-s * (0.9 + peso * 0.2), p.cadera[1], 0];
    p.caderaGiro = [0, 0, s * 0.05];
    p.pies[lado] = { p: [s * 5.6, M.tobillo, 1.4], giro: s * 0.42, punta: 0 };
  } else if (porte === "atras") {
    for (const [i, q] of [[0, -1], [1, 1]] as const) p.manos[i] = { p: [q * 5.2, 16.6 + r * 0.2, -8.8], dedos: [-q * 0.85, -0.5, -0.1], palma: [q * 0.2, 0.2, -1], codo: [q, 0, -0.3], cierra: 0.3 };
    p.pecho = [-0.05 + r * 0.012, mira * 0.08, p.pecho[2]];
  } else if (porte === "camara") {
    p.manos[lado] = { p: [s * 9.4, 17.8 + r * 0.2, 11], dedos: [-s * 0.5, 0.5, 0.72], palma: [-s * 0.9, 0, -0.5], codo: [s, -0.5, -0.4], cierra: 0.7 };
  } else if (porte === "correas") for (const [i, q] of [[0, -1], [1, 1]] as const) p.manos[i] = { p: [q * 8.6, 21.4 + r * 0.25, 10.4], dedos: [-q * 0.3, 0.95, 0.05], palma: [-q * 0.45, 0, -1], codo: [q, -0.8, -0.2], cierra: 1.3 };
  if (porte === "correas" || (porte === "camara" && lado)) p.indice = p.manos[1].cierra;
  return p;
}

const HACEN: Readonly<Record<Pose, (p: Postura, t: number, a: Aire) => void>> = {
  quieta: () => undefined,
  saludar(p, t, a) {
    const v = sin(t * 9 + a.fase * 6), h = abs(sin(t * 4.5 + a.fase * 3));
    p.manos[1] = { p: [22 + v * 1.6, 35.6 + h * 0.5, 7.6], dedos: [0.2 + v * 0.34, 1, 0.1], palma: [-0.12, 0.05, 1], codo: [0.75, -1, -0.1], cierra: -0.06 };
    p.indice = -0.06;
    p.cadera = [-0.7, -0.3 + h * 0.35, 0];
    p.pecho = [-0.03, 0.05, -0.05];
    p.cabeza = [-0.04, 0.05, -0.11 + v * 0.02];
    p.cosa = [23 + v * 3, 40.6, 9];
  },
  agitar(p, t, a) {
    const v = sin(t * 7 + a.fase * 6), h = abs(sin(t * 5.2 + a.fase * 4));
    p.manos[1] = { p: [19.6 + v * 3, 41.4 + h * 0.8, 5.4], dedos: [0.1 + v * 0.4, 1, 0.1], palma: [-0.2, 0, 1], codo: [1, -0.6, 0], cierra: 1.5 };
    p.indice = 1.5;
    p.manos[0] = { p: [-13.6, 27 + h * 2.4, 9.4], dedos: [0.2, 1, 0.3], palma: [0.9, 0, 0.4], codo: [-1, -0.8, -0.2], cierra: 0.9 };
    p.cadera = [v * 0.5, -0.6 + h * 1.6, 0];
    for (const i of [0, 1] as const) p.pies[i] = { ...p.pies[i], punta: h * 0.35, p: [(i ? 1 : -1) * 4.7, M.tobillo + h * 1.1, 0.2] };
    p.pecho = [-0.05, 0.08, -v * 0.05];
    p.cabeza = [-0.08, 0.05, -v * 0.06];
    p.cosa = [20 + v * 3.9, 44.6 + h * 0.8, 8.2];
    p.cosaLadeo = -0.1 - v * 0.42;
  },
  festejar(p, t, a) {
    const c = (t * 1.55 + a.fase) % 1, salto = sin(PI * sube(0.16, 0.86, c)), y = salto * 5.2, agacha = 1 - sube(0, 0.16, c) + sube(0.86, 1, c), v = sin(t * 9.7 + a.fase * 5), lado = a.fase > 0.5 ? 1 : -1;
    const mano = (s: number): Mano => ({ p: [s * (19.4 - salto * 1.2) + v * 0.4, 42.2 + salto * 4.4 + (s === lado ? 3 : -1), 6], dedos: [s * (0.3 - salto * 0.12) + v * 0.12, 1, 0.1], palma: [-s * 0.55, 0.1, 1], codo: [s, -0.25, -0.1], cierra: -0.08 });
    p.manos = [mano(-1), mano(1)];
    p.indice = -0.08;
    p.cadera = [0, y - 0.4 - agacha * 1.7, 0];
    p.pecho = [-0.09 - salto * 0.05, v * 0.05, lado * 0.07];
    p.cabeza = [-0.12, v * 0.04, lado * 0.09];
    for (const [i, s] of [[0, -1], [1, 1]] as const) p.pies[i] = { p: [s * (4.9 + salto * 0.9), M.tobillo + max(0, y - 0.5), 0.2 - salto * (i ? 2.6 : 0.6)], giro: s * 0.28, punta: salto * (i ? 0.75 : 0.5) };
    p.cuelga = [0, 0, -v * 0.05];
  },
  aplaudir(p, t, a) {
    // Las manos pasan más tiempo abiertas que juntas, y una queda un poco más alta: juntas y derechas parecería que reza.
    const w = t * 11 + a.fase * 6, abre = abs(sin(w)) ** 0.6, h = abs(sin(w / 2)), lado = a.fase > 0.5 ? 1 : -1;
    const mano = (s: number): Mano => ({ p: [s * (2 + abre * 5), 23.6 + abre * 1.6 + (s === lado ? 1.3 : -0.7), 13.4 - abre * 0.9 + a.bulto * 2], dedos: [-s * (0.4 - abre * 0.3), 0.9, 0.36], palma: [-s, s === lado ? -0.2 : 0.2, 0.42], codo: [s, -0.6, -0.2], cierra: -0.1 });
    p.manos = [mano(-1), mano(1)];
    p.indice = -0.02;
    p.cadera = [sin(w / 4) * 0.5, -0.5 + h * 0.5, 0];
    p.pecho = [0.02, 0, sin(w / 4) * 0.04];
    p.cabeza = [-0.03, 0, sin(w / 4) * 0.07];
  },
  senalar(p, t, a) {
    const v = sin(t * 3 + a.fase * 6);
    p.manos[1] = { p: [21.4 + v * 0.35, 32.4 + v * 0.3, 6.6], dedos: [1, 0.3, 0.14], palma: [0.06, -0.5, 0.86], codo: [0.3, -1, -0.4], cierra: 1.7 };
    p.manos[0] = enLaCintura(-1);
    p.indice = 0;
    p.cadera = [-0.8, -0.4, 0];
    p.pecho = [-0.02, 0.17, 0.04];
    p.cabeza = [-0.05, 0.3, -0.08 + v * 0.015];
  },
  sostener(p, t, a) {
    const v = sin(t * 1.7 + a.fase * 6);
    const z = a.bulto * 4.6, mano = (s: number): Mano => ({ p: [s * 5.3, 21.8 + v * 0.2 + a.bulto * 2.4, 10.8 + z], dedos: [-s * 0.62, 0.2, 0.75], palma: [-s * 0.72, 0.5, -0.45], codo: [s, -0.55, -0.4], cierra: 0.55 });
    p.manos = [mano(-1), mano(1)];
    p.indice = 0.55;
    p.cabeza = [0.09, 0, a.ladea * 0.1 + 0.03];
    p.cosa = [0, 23.6 + v * 0.2 + a.bulto * 2.4, 14.4 + z];
  },
  sentarse(p, t, a) {
    const v = sin(t * 1.9 + a.fase * 6), pata = sin(t * 2.6 + a.fase * 4);
    p.cadera = [0, 1.6 - M.cadera, 0];
    p.caderaGiro = [0, 0, 0];
    p.pecho = [-0.05 + v * 0.012, 0, a.ladea * 0.04];
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      p.pies[i] = { p: [s * 4.8, -3.7 + pata * s * 0.35, 6.4 + pata * s * 1.3], giro: s * 0.16, punta: -0.12 - pata * s * 0.2 };
      p.manos[i] = { p: [s * 7.2, 4.6, 5.6], dedos: [-s * 0.34, -0.42, 0.85], palma: [-s * 0.25, -0.9, -0.3], codo: [s, 0, -0.55], cierra: 0.16 };
    }
    p.indice = 0.16;
  },
  montar(p, t, a) {
    const v = sin(t * 7 + a.fase * 6), b = abs(v);
    p.cadera = [0, 1.9 + b * 0.8 - M.cadera, 0];
    p.caderaGiro = [0.04, 0, v * 0.02];
    p.pecho = [0.09 - b * 0.04, 0, -v * 0.03];
    p.cabeza = [-0.08 + b * 0.03, 0, v * 0.03];
    p.rodillas = [1, 0.1, 0.75];
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      p.pies[i] = { p: [s * 11.6, -5.4 + b * 0.5, 3.4], giro: s * 0.24, punta: -0.1 };
      p.manos[i] = { p: [s * 3.4, 9.6 + b * 0.5, 11 + a.bulto * 3.4], dedos: [-s * 0.35, -0.25, 0.9], palma: [-s, -0.1, -0.2], codo: [s, -0.35, -0.6], cierra: 1.7 };
    }
    p.indice = 1.7;
  },
  alzar(p, t, a) {
    const c = sin(t * 5.4 + a.fase * 6), b = abs(c);
    const mano = (s: number): Mano => ({ p: [s * 15.4, 57.4 + b * 0.8, 5.4], dedos: [-s * 0.34, 1, 0.05], palma: [-s * 0.8, 0.2, 0.5], codo: [s, 0.05, 0.32], cierra: 0.1 });
    p.manos = [mano(-1), mano(1)];
    p.brazos = 3.05;
    p.indice = 0.1;
    p.cadera = [c * 0.5, -0.5 + b * 0.8, 0];
    p.pecho = [-0.04, 0, c * 0.03];
    p.cabeza = [-0.09, 0, -c * 0.04];
    p.cosa = [0, 61.4 + b * 0.8, 3.4];
  },
};

/** La cara que va con cada pose. */
export const GESTO_DE: Readonly<Record<Pose, Gesto>> = { quieta: "quieta", saludar: "saluda", festejar: "rie", aplaudir: "contenta", senalar: "saluda", sostener: "quieta", sentarse: "quieta", montar: "saluda", alzar: "rie", agitar: "rie" };

/** Parpadea cada tres o cuatro segundos, cada uno a su hora. */
export const parpadea = (t: number, fase: number): boolean => (t * 0.29 + fase * 7.3) % 1 < 0.042;

/* ------------------------------------------------------------------------------------------------ de la postura a los huesos */

/** Doce números por hueso: tres filas de una matriz, que es como los lee la placa. */
export type Matrices = Float32Array;
type M12 = Float64Array;
const nueva = (): M12 => new Float64Array(12);
const P = nueva(), C = nueva(), K = nueva(), R = nueva(), Q = nueva();

/** Lugar y giro (cabeceo, giro, ladeo) en una matriz. */
function girar(o: M12, x: number, y: number, z: number, [a, b, c]: V3): M12 {
  const ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cc = cos(c), sc = sin(c);
  o[0] = cb * cc + sb * sa * sc; o[1] = sb * sa * cc - cb * sc; o[2] = sb * ca; o[3] = x;
  o[4] = ca * sc; o[5] = ca * cc; o[6] = -sa; o[7] = y;
  o[8] = cb * sa * sc - sb * cc; o[9] = sb * sc + cb * sa * cc; o[10] = cb * ca; o[11] = z;
  return o;
}
function por(o: M12, a: M12, b: M12): M12 {
  for (let f = 0; f < 12; f += 4) {
    const [x, y, z] = [a[f] as number, a[f + 1] as number, a[f + 2] as number];
    for (let c = 0; c < 4; c++) o[f + c] = x * (b[c] as number) + y * (b[c + 4] as number) + z * (b[c + 8] as number) + (c === 3 ? (a[f + 3] as number) : 0);
  }
  return o;
}
const fila = (m: M12, f: number, [x, y, z]: V3): number => (m[f] as number) * x + (m[f + 1] as number) * y + (m[f + 2] as number) * z;
const rumbo = (m: M12, v: V3): V3 => [fila(m, 0, v), fila(m, 4, v), fila(m, 8, v)];
const punto = (m: M12, v: V3): V3 => [fila(m, 0, v) + (m[3] as number), fila(m, 4, v) + (m[7] as number), fila(m, 8, v) + (m[11] as number)];
const porK = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const escalar = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mas = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unidad = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Una matriz desde sus ejes. El eje y puede venir estirado. */
function ejes(o: M12, x: V3, y: V3, z: V3, p: V3, estira = 1): M12 {
  for (let i = 0; i < 3; i++) {
    o[i * 4] = x[i] as number;
    o[i * 4 + 1] = (y[i] as number) * estira;
    o[i * 4 + 2] = z[i] as number;
    o[i * 4 + 3] = p[i] as number;
  }
  return o;
}

/**
 * Un brazo o una pierna: del hombro a la muñeca pasando por el codo, que sale para donde dice `hacia`. Si no llega, se estira un
 * poco, como en un dibujo animado: nunca se corta.
 */
function miembro(de: V3, a: V3, hacia: V3, l1: number, l2: number, veces: number, bisagra: number, guardar: (parte: 0 | 1, m: M12) => void): void {
  const d = mas(a, de, -1), L = max(0.01, Math.hypot(d[0], d[1], d[2])), n = unidad(d), k = max(veces, L / (l1 + l2) / 0.998), a1 = l1 * k, a2 = l2 * k;
  const costado = unidad(mas(hacia, n, -escalar(hacia, n))), x = min(a1, (a1 * a1 - a2 * a2 + L * L) / (2 * L)), h = Math.sqrt(max(0, a1 * a1 - x * x));
  const codo = mas(mas(de, n, x), costado, h), X = porK(cruz(n, costado), bisagra);
  const y1 = unidad(mas(de, codo, -1)), y2 = unidad(mas(codo, a, -1));
  guardar(0, ejes(R, X, y1, cruz(X, y1), de, k));
  guardar(1, ejes(R, X, y2, cruz(X, y2), codo, k));
}

/** A mitad de camino entre dos posturas, número por número. */
function mezcla<P>(a: P, b: P, k: number): P {
  if (typeof a === "number") return (a + ((b as number) - a) * k) as P;
  if (Array.isArray(a)) return a.map((v, i) => mezcla(v, (b as unknown[])[i], k)) as P;
  return Object.fromEntries(Object.entries(a as object).map(([n, v]) => [n, mezcla(v, b[n as keyof P], k)])) as P;
}

/** Cómo se quiere a alguien ahora. Todo es optativo menos la pose y la hora. */
export interface Momento {
  readonly pose: Pose;
  readonly t: number;
  /** La pose de la que viene, y cuánto va de una a la otra, de 0 a 1. */
  readonly antes?: Pose | undefined;
  readonly k?: number | undefined;
  /** Cuánto gira la cabeza para mirar algo, en radianes: hacia la derecha de quien la ve de frente, positivo. */
  readonly mira?: number | undefined;
}

function posturaDe(pose: Pose, t: number, aire: Aire): Postura {
  // Cómo se para cada uno es de cuando está quieto: las otras poses salen de los brazos caídos.
  const p = quieta(t, pose === "quieta" ? aire : { ...aire, porte: "suelto" });
  HACEN[pose](p, t, aire);
  return p;
}

/** Dónde va parada la persona y cuánto mide cada celda ahí. */
export interface Puesto { x: number; y: number; z: number; giro: number; escala: number }

/**
 * Los huesos de una persona en una pose, escritos en `sale` desde `desde`. Con `espejo` va dada vuelta, como en la lista quien mira
 * para el otro lado.
 */
export function huesosDe(sale: Matrices, desde: number, { pose, t, antes, k = 1, mira = 0 }: Momento, aire: Aire, espejo: boolean, { x, y, z, giro, escala }: Puesto): void {
  const nuevaPostura = posturaDe(pose, t, aire), p = antes && k < 1 ? mezcla(posturaDe(antes, t, aire), nuevaPostura, suave(max(0, k))) : nuevaPostura;
  if (mira) p.cabeza = [p.cabeza[0], p.cabeza[1] + (espejo ? -mira : mira), p.cabeza[2]];
  const cg = cos(giro) * escala, sg = sin(giro) * escala, e = espejo ? -1 : 1;
  const guardar = (hueso: number, m: M12, ancho = 1, alto = 1): void => {
    const o = desde + hueso * 12;
    for (let c = 0; c < 4; c++) {
      // Dado vuelta: lo que cruza el eje x cambia de signo.
      const f = (c === 0 ? 1 : e) * (c === 1 ? alto : c === 3 ? 1 : ancho), g = (c === 0 ? e : 1) * (c === 1 ? alto : c === 3 ? 1 : ancho);
      const X = (m[c] as number) * f, Y = (m[c + 4] as number) * g, Z = (m[c + 8] as number) * g;
      sale[o + c] = X * cg + Z * sg;
      sale[o + c + 4] = Y * escala;
      sale[o + c + 8] = Z * cg - X * sg;
    }
    sale[o + 3] = (sale[o + 3] as number) + x;
    sale[o + 7] = (sale[o + 7] as number) + y;
    sale[o + 11] = (sale[o + 11] as number) + z;
  };
  girar(P, p.cadera[0], M.cadera + p.cadera[1], p.cadera[2], p.caderaGiro);
  guardar(H.pelvis, P);
  por(C, P, girar(Q, 0, M.cintura - M.cadera, 0, p.pecho));
  guardar(H.pecho, C, 1 + p.aire * 0.012, 1 + p.aire * 0.008);
  por(K, C, girar(Q, 0, M.cuello - M.cintura + p.aire * 0.12, 0, p.cabeza));
  guardar(H.cabeza, K);
  por(R, K, girar(Q, 0, 0, 0, p.cuelga));
  guardar(H.cuelga, R);
  // Las manos van con el cuerpo: si el pecho se inclina, ellas también. Lo que está más abajo de la cintura es del pecho igual.
  const delPecho = (q: V3): V3 => punto(C, [q[0], q[1] - M.cintura, q[2]]), sienta = p.cadera[1] < -6 ? p.cadera[1] : 0;
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1, mano = p.manos[i], b = i ? H.brazoD : H.brazoI, a = delPecho([mano.p[0], mano.p[1] - sienta, mano.p[2]]);
    miembro(delPecho([s * M.hombros, M.hombro, 0]), a, rumbo(C, mano.codo), M.brazo, M.antebrazo, p.brazos, 1, (parte, m) => guardar(b + parte, m));
    const Y = unidad(porK(rumbo(C, mano.dedos), -1)), q = porK(rumbo(C, mano.palma), -s), X = unidad(mas(q, Y, -escalar(q, Y)));
    ejes(K, X, Y, cruz(X, Y), a);
    guardar(b + 2, K);
    por(R, K, girar(Q, 0, -M.nudillos, 0, [0, 0, -s * mano.cierra]));
    guardar(b + 3, R);
    if (i) {
      por(R, K, girar(Q, 0, -M.nudillos, 0, [0, 0, -s * p.indice]));
      guardar(H.indiceD, R);
    }
  }
  for (const i of [0, 1] as const) {
    const s = i ? 1 : -1, pie = p.pies[i], m = i ? H.musloD : H.musloI;
    miembro(punto(P, [s * M.piernas, 0, 0]), pie.p, [s * p.rodillas[0], p.rodillas[1], p.rodillas[2]], M.muslo, M.pierna, 1, -1, (parte, q) => guardar(m + parte, q));
    guardar(m + 2, girar(Q, ...pie.p, [pie.punta, pie.giro, 0]));
  }
  const cosa = delPecho([p.cosa[0], p.cosa[1] - sienta, p.cosa[2]]);
  C[3] = C[7] = C[11] = 0;
  por(R, C, girar(Q, 0, 0, 0, [0, 0, p.cosaLadeo]));
  R[3] = cosa[0];
  R[7] = cosa[1];
  R[11] = cosa[2];
  guardar(H.cosa, R);
}
export const FLOTANTES = HUESOS * 12;
