import { BufferGeometry, Color, Float32BufferAttribute, type Material } from "three";
import { hash } from "./ids";
import type { Tema } from "./pinata-3d-piezas";

/**
 * Cómo se arma y cómo se alumbra el patio de la piñata: la luz se calcula una sola vez, punto por punto, y queda pintada en los
 * colores de la malla. Así un patio entero es un dibujo solo, sin luces que contar en cada píxel, y anda en un celular viejo.
 *
 * Lo que se mueve con el aire (el papel picado, los globos, la buganvilla) lo mueve la placa: cada punto lleva cuánto se mece y a
 * qué hora le toca. Todo sale de la hora del juego y de `hash`: con la misma hora, el mismo cuadro.
 */

export type P3 = readonly [number, number, number];
/** Un color ya en luz, de 0 a 1 o más: el rojo, el verde y el azul que recibe la placa. */
export type RGB = [number, number, number];

const memo = new Map<number, RGB>();
const paso = new Color();
/** El color de siempre (`0xrrggbb`) en luz. */
export function rgb(hex: number): RGB {
  let c = memo.get(hex);
  if (!c) {
    paso.setHex(hex);
    c = [paso.r, paso.g, paso.b];
    memo.set(hex, c);
  }
  return c;
}
export const mezclar = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const por = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

/** Un foco colgado: dónde está, de qué color alumbra y hasta dónde llega. */
export interface Foco { x: number; y: number; z: number; color: number; fuerza: number; radio: number }

/** La hora del patio: qué cielo, qué luz pareja, de dónde viene el sol y cuánto alumbran los focos. */
export interface Hora {
  /** El cielo, del horizonte al cenit. */
  cielo: readonly number[];
  /** El resplandor alrededor del sol, y el sol. */
  resplandor: number;
  sol: number;
  nube: number;
  nubeLuz: number;
  /** La luz que llega de arriba y la que rebota del piso. */
  deArriba: RGB;
  deAbajo: RGB;
  /** El sol: hacia dónde queda y cuánto alumbra. */
  haciaElSol: P3;
  luzSol: RGB;
  /** Cuánto alumbran los focos de colores: de día están prendidos pero no se nota. */
  focos: number;
  cerroLejos: number;
  cerroCerca: number;
  bruma: number;
}

const norma = (v: P3): P3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** La misma fiesta a dos horas: la tarde dorada y el rato en que se prenden los focos. */
export const HORAS: Record<Tema, Hora> = {
  oscuro: {
    cielo: [0xffb765, 0xf77f5f, 0xb64c80, 0x5b3a8c, 0x2b2768, 0x181844],
    resplandor: 0xffd08a, sol: 0xffe7b0, nube: 0x6d3f86, nubeLuz: 0xff9a7a,
    deArriba: [0.33, 0.27, 0.53], deAbajo: [0.21, 0.13, 0.21],
    haciaElSol: norma([0.55, 0.3, 0.45]), luzSol: [0.3, 0.15, 0.13],
    focos: 1.2, cerroLejos: 0x6b4585, cerroCerca: 0x42306a, bruma: 0xe98a6c,
  },
  claro: {
    cielo: [0xffdfa6, 0xfbe6c4, 0xc2e2f0, 0x83c6ee, 0x4da6e4, 0x2f86d0],
    resplandor: 0xfff1c4, sol: 0xfffbe2, nube: 0xf3e3da, nubeLuz: 0xffffff,
    deArriba: [0.42, 0.5, 0.64], deAbajo: [0.36, 0.28, 0.22],
    haciaElSol: norma([-0.62, 0.52, 0.6]), luzSol: [0.66, 0.5, 0.28],
    focos: 0.12, cerroLejos: 0x9db7b4, cerroCerca: 0x86a37c, bruma: 0xf6e2c4,
  },
};

/** Cuánta luz llega a un punto que mira hacia `n`: la pareja, la del sol y la de cada foco. */
export function luzEn(h: Hora, focos: readonly Foco[], p: P3, n: P3, sombra = 0): RGB {
  const arriba = 0.5 + 0.5 * n[1];
  const sol = Math.max(0, n[0] * h.haciaElSol[0] + n[1] * h.haciaElSol[1] + n[2] * h.haciaElSol[2]) * (1 - sombra);
  const r: RGB = [0, 0, 0];
  for (let i = 0; i < 3; i++) r[i] = h.deAbajo[i]! + (h.deArriba[i]! - h.deAbajo[i]!) * arriba + h.luzSol[i]! * sol;
  for (const f of focos) {
    const dx = f.x - p[0], dy = f.y - p[1], dz = f.z - p[2];
    const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
    if (d > f.radio * 5) continue;
    const de = Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / d);
    const cae = 1 + d2 / (f.radio * f.radio);
    const k = (h.focos * f.fuerza * (0.22 + 0.78 * de)) / (cae * Math.sqrt(cae));
    const c = rgb(f.color);
    for (let i = 0; i < 3; i++) r[i] = r[i]! + c[i]! * k;
  }
  return r;
}

export interface OpcionesCara {
  /** Un color por punto; si no, el de la cara. */
  colores?: readonly RGB[];
  /** Hacia dónde mira, si no es la de la cara. */
  normal?: P3;
  /** Una normal por punto, para lo redondo. */
  normales?: readonly P3[];
  /** No recibe luz: ya es su color (una ventana prendida). */
  propia?: boolean;
  /** Cuánto le tapa el sol lo que tiene encima. */
  sombra?: number;
  /** Cuánto se mece y a qué hora, para cada punto. */
  aire?: readonly (readonly [number, number])[];
}

/** Junta caras de colores en una malla sola, con la luz ya puesta. */
export class Molde {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly aire: number[] = [];
  /** Cuánto se mece todo lo que se sume mientras valga, y a qué hora. */
  mece: readonly [number, number] = [0, 0];
  /** Lo que se le suma a cada punto: para armar una cosa en su lugar y después ponerla en otro. */
  en: P3 = [0, 0, 0];

  constructor(private readonly luz: ((p: P3, n: P3, sombra: number) => RGB) | null = null) {}

  /** Una cara plana de tres puntos o más, en ronda. */
  cara(pts: readonly P3[], color: RGB, o: OpcionesCara = {}): void {
    const [a, b, c] = pts as [P3, P3, P3];
    const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = o.normal ?? norma([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    const punto = (i: number): void => {
      const q = pts[i]!, p: P3 = [q[0] + this.en[0], q[1] + this.en[1], q[2] + this.en[2]], np = o.normales?.[i] ?? n;
      const base = o.colores?.[i] ?? color;
      const l = o.propia || !this.luz ? UNO : this.luz(p, np, o.sombra ?? 0);
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(np[0], np[1], np[2]);
      this.col.push(base[0] * l[0], base[1] * l[1], base[2] * l[2]);
      const w = o.aire?.[i] ?? this.mece;
      this.aire.push(w[0], w[1]);
    };
    for (let i = 1; i + 1 < pts.length; i++) {
      punto(0);
      punto(i);
      punto(i + 1);
    }
  }

  /** Una caja entre dos esquinas. `sin`: las caras que nunca se ven (x, X, y, Y, z, Z). */
  caja(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: RGB, o: OpcionesCara & { sin?: string } = {}): void {
    const sin = o.sin ?? "";
    if (!sin.includes("Z")) this.cara([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color, o);
    if (!sin.includes("z")) this.cara([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color, o);
    if (!sin.includes("X")) this.cara([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color, o);
    if (!sin.includes("x")) this.cara([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color, o);
    if (!sin.includes("Y")) this.cara([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], color, o);
    if (!sin.includes("y")) this.cara([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color, o);
  }

  /** La misma caja un poco más grande y vista por adentro: el contorno de tinta. */
  borde(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, g: number, color: RGB): void {
    this.caja(x1 + g, y0 - g, z0 - g, x0 - g, y1 + g, z1 + g, color, { propia: true });
  }

  /** Algo redondo que gira alrededor de un eje parado: `perfil` son radio y altura, de abajo a arriba. */
  torno(x: number, z: number, perfil: readonly (readonly [number, number])[], lados: number, color: RGB | ((i: number, a: number) => RGB), o: OpcionesCara = {}): void {
    const de = typeof color === "function" ? color : () => color;
    for (let i = 0; i + 1 < perfil.length; i++) {
      const [r0, y0] = perfil[i]!, [r1, y1] = perfil[i + 1]!;
      const nl = Math.hypot(y1 - y0, r0 - r1) || 1, ny = (r0 - r1) / nl, nr = (y1 - y0) / nl;
      for (let k = 0; k < lados; k++) {
        const a = (k / lados) * Math.PI * 2, b = ((k + 1) / lados) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const pts: P3[] = [[x + ca * r0, y0, z - sa * r0], [x + cb * r0, y0, z - sb * r0], [x + cb * r1, y1, z - sb * r1], [x + ca * r1, y1, z - sa * r1]];
        const normales: P3[] = [[ca * nr, ny, -sa * nr], [cb * nr, ny, -sb * nr], [cb * nr, ny, -sb * nr], [ca * nr, ny, -sa * nr]];
        this.cara(pts, de(i, a), { ...o, normales });
      }
    }
  }

  geometria(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("aire", new Float32BufferAttribute(this.aire, 2));
    return g;
  }

  /** Cuántos triángulos lleva. */
  get triangulos(): number {
    return this.pos.length / 9;
  }
}
const UNO: RGB = [1, 1, 1];

/** La hora y el golpe, que toda la placa comparte. */
export interface Relojes { t: { value: number }; golpe: { value: number }; fiesta: { value: number } }
export const relojes = (): Relojes => ({ t: { value: 0 }, golpe: { value: 0 }, fiesta: { value: 0 } });

/** Le enseña a un material a mecer lo que lleva `aire`: `x` es cuánto y `y`, a qué hora. */
export function conAire<M extends Material>(m: M, r: Relojes): M {
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = r.t;
    s.vertexShader = `attribute vec2 aire;\nuniform float uT;\n${s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  transformed.x += sin(uT * 1.25 + aire.y) * aire.x;
  transformed.z += cos(uT * 0.93 + aire.y * 1.7) * aire.x * 0.6;`)}`;
  };
  m.customProgramCacheKey = () => "pinata-aire";
  return m;
}

/** Un número entre `a` y `b` que sale de dos enteros. */
export const entreHash = (a: number, b: number, i: number, j: number): number => a + (b - a) * hash(i, j);
