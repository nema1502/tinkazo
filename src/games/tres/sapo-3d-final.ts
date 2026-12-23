import type { Pose3D } from "./camara";
import type { Lugar } from "./sapo-3d-lugares";

/**
 * La toma del final del sapo: la fiesta entera. Cae la última argolla y la cámara se corre a un solo lugar, desde donde se ve todo lo que
 * cuenta la historia: cada persona con su cara, las coronadas (una o las que sean), el sapo cantando y la fuente con las que saltaron. Va
 * todo debajo de donde sale el cartel, y lo que queda arriba es el cielo con la lluvia y el arcoíris. Con el golpe se arrima un poco, sin
 * que nadie salga del cuadro.
 *
 * Puro: sale de dónde está cada cosa y de la pantalla. No sabe quién ganó: recibe dónde están las coronadas cuando ya cayeron las argollas.
 */

type P3 = readonly [x: number, y: number, z: number];

/** La parte libre de la pantalla, en píxeles: debajo del cartel y arriba del relator. */
export interface ZonaLibre {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Desde qué altura se mira, en radianes. En una pantalla ancha, de más abajo, y con muñecos más chicos un poco más arriba, así la corona
 * de la de atrás no les llega a la boca. En un celular parado la fuente está adelante y hay que verla por encima.
 */
export const alturaDelFinal = (parado: boolean, tam: number): number => (parado ? 0.7 : 0.3 + Math.min(0.15, 0.7 * (1 - tam)));
/** Cuánto más lejos está antes del golpe, y cuánto tarda en arrimarse. */
const ANTES_DEL_GOLPE = 1.1;
const SE_ARRIMA = 0.45;

const suave = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/** Una persona en su lugar: de la barbilla a la punta del sombrero más grande, con el salto más alto de la fiesta y los brazos arriba. */
export const cajaDePersona = (l: Pick<Lugar, "x" | "z" | "banca">, tam: number, piso: number): P3[] => {
  const abajo = piso + l.banca + 0.8 * tam, arriba = piso + l.banca + 2.08 * tam, medio = 0.46 * tam;
  return [[l.x - medio, abajo, l.z], [l.x + medio, abajo, l.z], [l.x - medio, arriba, l.z], [l.x + medio, arriba, l.z]];
};

/** Lo que nada le tapa a una persona: el centro de su cara, entre las cejas y la boca, y el radio de eso. */
export const caraDePersona = (l: Pick<Lugar, "x" | "z" | "banca">, tam: number, piso: number): readonly [x: number, y: number, z: number, radio: number] => [l.x, piso + l.banca + 1.2 * tam, l.z, 0.22 * tam];

/** Lo que tiene que entrar en el cuadro del final, en las medidas de la mesa y con el sapo del medio en el origen. */
export function lugaresDeLaFiesta(o: {
  personas: readonly Pick<Lugar, "x" | "z" | "banca">[]; tam: number; piso: number;
  /** Dónde queda la pared del fondo, desde donde se mide a la gente y a la fuente. */
  pared: number;
  /** Las coronadas: dónde está cada una en la mesa, su medio ancho y hasta dónde llega su corona. */
  coronadas: readonly { x: number; z: number; r: number; alto: number }[];
  fuente: { x: number; z: number; r: number };
  /** Las que se sentaron en el piso, alrededor de la fuente y en sus radios. */
  ranitas?: readonly { x: number; z: number }[];
}): P3[] {
  const { fuente: f, piso, pared } = o, ancho = f.r * 1.15;
  return [
    ...o.personas.flatMap((l) => cajaDePersona(l, o.tam, piso)).map(([x, y, z]): P3 => [x, y, z + pared]),
    ...o.coronadas.flatMap((c): P3[] => [[c.x - c.r, 0, c.z + c.r], [c.x + c.r, 0, c.z + c.r], [c.x - c.r, c.alto, c.z], [c.x + c.r, c.alto, c.z]]),
    ...(o.ranitas ?? []).map((l): P3 => [f.x + l.x * f.r, piso, pared + f.z + l.z * f.r]),
    ...([[-ancho, 0], [ancho, 0], [0, -ancho], [0, ancho]] as const).flatMap(([x, z]): P3[] => [[f.x + x, piso, pared + f.z + z], [f.x + x * 0.4, piso + 1.35 * f.r, pared + f.z + z * 0.4]]),
  ];
}

/**
 * Más angosta que esto (en altos de pantalla) la zona no baja: con diez nombres en el cartel la cámara se iría lejísimos. En un celular
 * acostado, con un nombre en el cartel, lo que queda libre es apenas más que esto: ahí no se tapa a nadie.
 */
const ZONA_MINIMA = 0.34;

/**
 * La cámara más cercana que, mirando de frente y desde `altura`, deja todos los `puntos` adentro de la zona. Es una cuenta directa: la
 * distancia sale de los dos puntos que más aprietan a lo ancho y de los dos que más aprietan a lo alto.
 */
export function camaraParaTodos(puntos: readonly P3[], zona: ZonaLibre, w: number, h: number, altura: number, fov: number, lejos = 1): Pose3D {
  const tv = Math.tan(fov / 2), th = (tv * w) / Math.max(1, h), s = Math.sin(altura), c = Math.cos(altura);
  const x0 = (2 * zona.x0) / w - 1, x1 = (2 * zona.x1) / w - 1, y0 = 1 - (2 * zona.y1) / h, y1 = Math.max(1 - (2 * zona.y0) / h, y0 + 2 * ZONA_MINIMA);
  let ax = -Infinity, bx = Infinity, ay = -Infinity, by = Infinity;
  for (const [x, y, z] of puntos) {
    // En los ejes de la cámara: a lo ancho, a lo alto y a lo hondo.
    const Y = y * c - z * s, Z = -y * s - z * c;
    ax = Math.max(ax, x - x1 * th * Z);
    bx = Math.min(bx, x - x0 * th * Z);
    ay = Math.max(ay, Y - y1 * tv * Z);
    by = Math.min(by, Y - y0 * tv * Z);
  }
  const D = Math.max((ax - bx) / ((x1 - x0) * th), (ay - by) / ((y1 - y0) * tv)) * lejos;
  // En el medio de lo que queda libre a cada lado.
  const cx = (ax - x1 * th * D + bx - x0 * th * D) / 2, cy = (ay - y1 * tv * D + by - y0 * tv * D) / 2;
  const pos = [cx, cy * c + D * s, -cy * s + D * c] as const;
  return { pos: [...pos], mira: [pos[0], pos[1] - D * s, pos[2] - D * c], fov, giro: 0 };
}

/** La cámara del final `golpe` segundos después del golpe del cartel (o -1, si todavía no fue): ahí se arrima hasta donde entran todos. */
export const camaraDeLaFiesta = (puntos: readonly P3[], tam: number, zona: ZonaLibre, w: number, h: number, fov: number, golpe: number): Pose3D =>
  camaraParaTodos(puntos, zona, w, h, alturaDelFinal(h > w, tam), fov, 1 + (ANTES_DEL_GOLPE - 1) * (1 - suave(golpe / SE_ARRIMA)));
