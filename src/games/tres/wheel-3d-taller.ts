import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Matrix4, RepeatWrapping, SRGBColorSpace, Vector3 } from "three";
import { hash } from "./ids";
import type { Basura } from "./motor";

/**
 * El taller de la kermés de la ruleta: junta piezas en una sola malla con la luz ya calculada en cada vértice. Las lámparas de la
 * kermés no se mueven y nada de lo que alumbran tampoco, así que la luz se calcula una vez al armar: se dibuja con un material sin
 * luces, que es lo más barato que hay, y se ve como si cada foco alumbrara de verdad.
 *
 * También hace las texturas (la madera con sus vetas, el empedrado, el resplandor), a mano y sin imágenes. Nada de azar: `hash`.
 */

/** Cuánta luz le llega a un punto que mira hacia `(nx, ny, nz)`: se multiplica por el color de la pieza. */
export type LuzEn = (x: number, y: number, z: number, nx: number, ny: number, nz: number, sale: Color) => Color;

export interface OpcionesPieza {
  /** Dónde y cómo va. Sin decirlo, como viene. */
  en?: Matrix4;
  /** Da luz ella misma (un foco, una ventana prendida): va con su color, sin sombra. Apagada, queda el vidrio. */
  brilla?: boolean;
  /** Redonda: la luz pasa de una cara a la otra sin aristas. */
  suave?: boolean;
  /** Hacia dónde corren las vetas, en la pieza sin mover. Sin decirlo, a lo largo de su lado más largo. */
  veta?: "x" | "y" | "z";
}

const A = new Vector3(), B = new Vector3(), C = new Vector3(), N = new Vector3(), E1 = new Vector3(), E2 = new Vector3();
const luz = new Color(), tinta = new Color(), sinLuz = new Color();

/** Cuánto queda de un foco apagado: el vidrio. */
const VIDRIO = 0.13;

export class Taller {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  /** El color de cada vértice con la ciudad a oscuras (`wheel-3d-ola.ts`). */
  readonly apagado: number[] = [];
  readonly uv: number[] = [];

  /** `aOscuras`: la luz que queda cuando la ciudad está apagada. Sin decirla, la misma: esa malla no cambia. */
  constructor(private readonly luzEn: LuzEn, private readonly aOscuras: LuzEn = luzEn) {}

  /** Los dos colores de un vértice: con la ciudad prendida y a oscuras. */
  private pintar(color: number, brilla: boolean, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    tinta.setHex(color);
    sinLuz.copy(tinta);
    if (brilla) {
      if (this.aOscuras !== this.luzEn) sinLuz.multiplyScalar(VIDRIO);
    } else {
      tinta.multiply(this.luzEn(x, y, z, nx, ny, nz, luz));
      sinLuz.multiply(this.aOscuras(x, y, z, nx, ny, nz, luz));
    }
    this.col.push(tinta.r, tinta.g, tinta.b);
    this.apagado.push(sinLuz.r, sinLuz.g, sinLuz.b);
  }

  /** Suma una pieza y suelta su geometría. `color` puede salir del lugar (en la pieza sin mover). */
  pieza(g: BufferGeometry, color: number | ((x: number, y: number, z: number) => number), o: OpcionesPieza = {}): this {
    const suelta = g.index ? g.toNonIndexed() : g;
    const p = suelta.getAttribute("position");
    if (o.suave && !suelta.getAttribute("normal")) suelta.computeVertexNormals();
    const n = o.suave ? suelta.getAttribute("normal") : null;
    suelta.computeBoundingBox();
    const caja = suelta.boundingBox!, dx = caja.max.x - caja.min.x, dy = caja.max.y - caja.min.y, dz = caja.max.z - caja.min.z;
    const eje = o.veta ?? (dx >= dy && dx >= dz ? "x" : dy >= dz ? "y" : "z");
    const corre = hash(this.pos.length, 7);
    const vs = [A, B, C];
    for (let i = 0; i < p.count; i += 3) {
      let cx = 0, cy = 0, cz = 0;
      vs.forEach((v, k) => {
        v.fromBufferAttribute(p, i + k);
        cx += v.x / 3; cy += v.y / 3; cz += v.z / 3;
        const largo = eje === "x" ? v.x : eje === "y" ? v.y : v.z, ancho = eje === "x" ? v.y + v.z : eje === "y" ? v.x + v.z : v.x + v.y;
        this.uv.push(largo * 0.55 + corre, ancho * 0.9 + corre * 3);
        if (o.en) v.applyMatrix4(o.en);
      });
      N.crossVectors(E1.subVectors(B, A), E2.subVectors(C, A)).normalize();
      const base = typeof color === "number" ? color : color(cx, cy, cz);
      vs.forEach((v, k) => {
        this.pos.push(v.x, v.y, v.z);
        let nx = N.x, ny = N.y, nz = N.z;
        if (n) {
          E1.fromBufferAttribute(n, i + k);
          if (o.en) E1.transformDirection(o.en);
          nx = E1.x; ny = E1.y; nz = E1.z;
        }
        this.pintar(base, !!o.brilla, v.x, v.y, v.z, nx, ny, nz);
      });
    }
    if (suelta !== g) suelta.dispose();
    g.dispose();
    return this;
  }

  /** Un cuadro de cuatro puntos (en ronda), con su luz. `n`: hacia dónde mira, si no es lo que dan los puntos. */
  cuadro(a: Punto, b: Punto, c: Punto, d: Punto, color: number, brilla = false, n?: Punto): this {
    E1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    E2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    if (n) N.set(n[0], n[1], n[2]).normalize();
    else N.crossVectors(E1, E2).normalize();
    for (const q of [a, b, c, a, c, d]) {
      this.pos.push(q[0], q[1], q[2]);
      this.uv.push(q[0] * 0.55, q[1] * 0.9 + q[2]);
      this.pintar(color, brilla, q[0], q[1], q[2], N.x, N.y, N.z);
    }
    return this;
  }

  /** Un cuadro con los colores ya resueltos (lo lejano, que tiene su propia luz). */
  crudo(a: Punto, b: Punto, c: Punto, d: Punto, color: Color, aOscuras: Color = color): this {
    return this.triangulo(a, b, c, color, aOscuras).triangulo(a, c, d, color, aOscuras);
  }

  /** Una cara con los colores ya resueltos. */
  triangulo(a: Punto, b: Punto, c: Punto, color: Color, aOscuras: Color = color): this {
    for (const q of [a, b, c]) {
      this.pos.push(q[0], q[1], q[2]);
      this.uv.push(0, 0);
      this.col.push(color.r, color.g, color.b);
      this.apagado.push(aOscuras.r, aOscuras.g, aOscuras.b);
    }
    return this;
  }

  geometria(b: Basura, conUv = false): BufferGeometry {
    const g = b.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("apagada", new Float32BufferAttribute(this.apagado, 3));
    if (conUv) g.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

export type Punto = readonly [number, number, number];

/** Un lugar con giro y tamaño, para `OpcionesPieza.en`. */
export function lugar(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): Matrix4 {
  return new Matrix4().makeTranslation(x, y, z)
    .multiply(new Matrix4().makeRotationY(ry)).multiply(new Matrix4().makeRotationX(rx)).multiply(new Matrix4().makeRotationZ(rz))
    .multiply(new Matrix4().makeScale(sx, sy, sz));
}

/** Un palo de `a` a `b`: el lugar de un cilindro o una caja de alto 1 parados en el eje y. */
export function entre(a: Punto, b: Punto, grueso: number, hondo = grueso): Matrix4 {
  const va = new Vector3(...a), vb = new Vector3(...b), dir = vb.clone().sub(va), largo = dir.length() || 1;
  const y = dir.multiplyScalar(1 / largo), z = new Vector3(0, 0, 1);
  if (Math.abs(y.z) > 0.95) z.set(1, 0, 0);
  const x = new Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y);
  return new Matrix4().makeBasis(x.multiplyScalar(grueso), y.multiplyScalar(largo), z.multiplyScalar(hondo)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

/* ============================================================================ las texturas */

type Lienzo = CanvasRenderingContext2D;

function pintar(b: Basura, w: number, h: number, dibujo: (c: Lienzo) => void, repite = false): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const lienzo = document.createElement("canvas");
  lienzo.width = w;
  lienzo.height = h;
  const c = lienzo.getContext("2d");
  if (!c) return null;
  dibujo(c);
  const t = b.add(new CanvasTexture(lienzo));
  t.colorSpace = SRGBColorSpace;
  if (repite) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Las vetas de la madera a lo largo de x, con nudos y golpes, en un lienzo que empalma con el que sigue. */
export function vetas(c: Lienzo, w: number, h: number, fuerza = 1): void {
  for (let i = 0; i < 90; i++) {
    const y = h * hash(i, 301), onda = 2 + 5 * hash(i, 302), fase = 6.283 * hash(i, 303);
    c.beginPath();
    for (let k = 0; k <= 16; k++) c.lineTo((w * k) / 16, y + onda * Math.sin((k / 16) * 6.283 + fase));
    c.lineWidth = 0.6 + 2.6 * hash(i, 304);
    c.strokeStyle = hash(i, 305) > 0.32 ? `rgba(38,18,6,${(0.1 + 0.2 * hash(i, 306)) * fuerza})` : `rgba(255,232,190,${(0.08 + 0.18 * hash(i, 306)) * fuerza})`;
    c.stroke();
  }
  // Los nudos, con las vetas que los rodean.
  for (let i = 0; i < 3; i++) {
    const x = w * (0.18 + 0.64 * hash(i, 311)), y = h * (0.15 + 0.7 * hash(i, 312));
    for (let r = 5; r > 0; r--) {
      c.beginPath();
      c.ellipse(x, y, r * 4.4, r * 1.9, 0.1, 0, 6.283);
      c.lineWidth = 1.4;
      c.strokeStyle = `rgba(30,12,4,${0.34 * fuerza})`;
      c.stroke();
    }
  }
  // Los golpes y las rayas del uso.
  for (let i = 0; i < 16; i++) {
    const x = w * hash(i, 321), y = h * hash(i, 322), l = 5 + 22 * hash(i, 323), a = (hash(i, 324) - 0.5) * 1.6;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + l * Math.cos(a), y + l * Math.sin(a));
    c.lineWidth = 1 + hash(i, 325);
    c.strokeStyle = i % 3 ? `rgba(255,238,206,${0.34 * fuerza})` : `rgba(20,8,2,${0.4 * fuerza})`;
    c.stroke();
  }
}

export const texturaMadera = (b: Basura): CanvasTexture | null => pintar(b, 256, 256, (c) => {
  c.fillStyle = "#f2e8da";
  c.fillRect(0, 0, 256, 256);
  vetas(c, 256, 256);
  // Las juntas entre tablas.
  c.fillStyle = "rgba(24,10,3,0.5)";
  c.fillRect(0, 0, 256, 3);
  c.fillRect(0, 127, 256, 3);
}, true);

/** El empedrado de la plaza: piedras parejas en hileras trabadas, cada una con su tono. */
export const texturaPiedra = (b: Basura): CanvasTexture | null => pintar(b, 256, 256, (c) => {
  c.fillStyle = "#a59c98";
  c.fillRect(0, 0, 256, 256);
  for (let f = 0; f < 8; f++) for (let k = -1; k < 5; k++) {
    const n = f * 7 + ((k + 4) % 4), x = k * 64 + (f % 2) * 32, y = f * 32;
    const g = Math.round(206 + 46 * hash(n, 331)), t = Math.round(8 * hash(n, 332));
    c.fillStyle = `rgb(${g},${g - t},${g - t - 4})`;
    c.beginPath();
    c.moveTo(x + 7, y + 2);
    c.lineTo(x + 58, y + 2 + 2 * hash(n, 333));
    c.lineTo(x + 62, y + 9);
    c.lineTo(x + 61, y + 26);
    c.lineTo(x + 55, y + 30);
    c.lineTo(x + 8, y + 29);
    c.lineTo(x + 2, y + 24);
    c.lineTo(x + 3, y + 8);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(255,255,255,0.22)";
    c.fillRect(x + 9, y + 4, 44, 3);
  }
}, true);

/** Un punto que se apaga hacia afuera: el resplandor de los focos, el humo y la sombra blanda. */
export const texturaBrillo = (b: Basura): CanvasTexture | null => pintar(b, 64, 64, (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.16, "rgba(255,255,255,0.62)");
  g.addColorStop(0.45, "rgba(255,255,255,0.2)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g as CanvasGradient;
  c.fillRect(0, 0, 64, 64);
});

/** La luna con sus manchas y su halo, en un solo dibujo. La cara llega a un octavo del lado. */
export const texturaLuna = (b: Basura): CanvasTexture | null => pintar(b, 512, 512, (c) => {
  const halo = c.createRadialGradient(256, 256, 40, 256, 256, 256);
  halo.addColorStop(0, "rgba(178,172,255,0.62)");
  halo.addColorStop(0.3, "rgba(150,146,240,0.2)");
  halo.addColorStop(1, "rgba(120,120,220,0)");
  c.fillStyle = halo as CanvasGradient;
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = "#fff4dc";
  c.beginPath();
  c.arc(256, 256, 64, 0, 6.2832);
  c.fill();
  c.save();
  c.clip();
  c.fillStyle = "rgba(214,188,186,0.55)";
  for (const [x, y, r] of [[-0.5, -0.35, 0.32], [0.3, -0.55, 0.2], [0.42, 0.25, 0.34], [-0.36, 0.5, 0.22], [-0.02, 0, 0.14], [0.72, -0.2, 0.14]] as const) {
    c.beginPath();
    c.arc(256 + 64 * x, 256 + 64 * y, 64 * r, 0, 6.2832);
    c.fill();
  }
  // El lado de la sombra, apenas.
  const sombra = c.createRadialGradient(236, 236, 34, 256, 256, 70);
  sombra.addColorStop(0, "rgba(255,255,255,0)");
  sombra.addColorStop(1, "rgba(120,104,170,0.35)");
  c.fillStyle = sombra as CanvasGradient;
  c.fillRect(190, 190, 132, 132);
  c.restore();
});

/** El borde pintado de la rueda: madera con un filete claro y rombos de aguayo, gastado donde más se toca. Se repite a lo largo. */
export const texturaAro = (b: Basura, colores: readonly string[]): CanvasTexture | null => pintar(b, 512, 128, (c) => {
  c.fillStyle = "#8c4a22";
  c.fillRect(0, 0, 512, 128);
  vetas(c, 512, 128, 1.1);
  c.fillStyle = "#f3dfb4";
  c.fillRect(0, 9, 512, 6);
  c.fillRect(0, 113, 512, 6);
  for (let i = 0; i < 8; i++) {
    const x = 32 + i * 64;
    const rombo = (r: number, color: string): void => {
      c.beginPath();
      c.moveTo(x - r, 64);
      c.lineTo(x, 64 - r * 1.2);
      c.lineTo(x + r, 64);
      c.lineTo(x, 64 + r * 1.2);
      c.closePath();
      c.fillStyle = color;
      c.fill();
    };
    rombo(22, "#f3dfb4");
    rombo(16.5, colores[i % colores.length] ?? "#e93d9c");
    rombo(6, "#f3dfb4");
  }
  for (let i = 0; i < 40; i++) {
    const x = 512 * hash(i, 341), y = 128 * hash(i, 342), l = 4 + 20 * hash(i, 343);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + l, y + 5 * (hash(i, 344) - 0.5));
    c.lineWidth = 1 + 2 * hash(i, 345);
    c.strokeStyle = i % 2 ? "rgba(74,34,12,0.75)" : "rgba(255,240,214,0.35)";
    c.stroke();
  }
}, true);
