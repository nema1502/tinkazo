import {
  BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Matrix3, Matrix4, MeshMatcapMaterial, SRGBColorSpace, Vector3,
} from "three";
import { hash } from "./ids";
import { forma } from "./sapo-3d-moldes";
import type { Basura } from "./motor";

/**
 * La luz del patio del sapo, horneada: nada de esto se calcula por cuadro. De noche alumbran los focos de la guirnalda, uno por
 * uno, y la luna; de día, el sol. La luz de cada punto de la pared, del piso y de los muebles se calcula una vez y queda en el
 * color de sus vértices, y el metal, la piel y la tela llevan un brillo pintado (un matcap). Así la escena no prende ninguna luz
 * de three.js y le cuesta menos a un celular viejo que cuando tenía dos.
 *
 * Todo sale de cuentas y de `hash`, nunca del azar.
 */

export type Tema = "claro" | "oscuro";
export type V3 = readonly [number, number, number];

/* ============================================================================ los focos */

/** Dónde cuelga la guirnalda, respecto de la pared del fondo: los postes, su alto y cuánto se curva el cable. */
export const POSTES: readonly number[] = [-6.4, -2.35, 2.35, 6.4];
export const ALTO_CABLE = 1.42;
const COMBA = 0.36;
/** Cuántos focos van entre poste y poste. */
const POR_TRAMO = 4;
/** Lo que se separa la guirnalda de la pared. */
export const CABLE_Z = 0.42;

/** La altura del cable en `x`. */
export function alturaCable(x: number): number {
  for (let i = 1; i < POSTES.length; i++) {
    const a = POSTES[i - 1] as number, b = POSTES[i] as number;
    if (x <= b || i === POSTES.length - 1) {
      const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return ALTO_CABLE - COMBA * 4 * u * (1 - u);
    }
  }
  return ALTO_CABLE;
}

/** Los focos de la guirnalda, en unidades de la mesa y con la z medida desde la pared del fondo. */
export const FOCOS: readonly V3[] = POSTES.slice(1).flatMap((b, i) => {
  const a = POSTES[i] as number;
  return Array.from({ length: POR_TRAMO }, (_, k): V3 => {
    const x = a + ((b - a) * (k + 0.5)) / POR_TRAMO;
    return [x, alturaCable(x) - 0.13, CABLE_Z];
  });
});

/* ============================================================================ la luz de un punto */

const unidad = (v: V3): Vector3 => new Vector3(...v).normalize();
/** De dónde viene la luna de noche y el sol de día. */
const LUNA = unidad([0.5, 0.75, 0.35]);
export const SOL = unidad([-0.55, 0.95, 0.62]);

/**
 * Cuánta luz recibe un punto que mira hacia `n`, por canal. `z` se mide desde la pared del fondo. De noche: el cielo violeta, la
 * luna azulada y los focos, cálidos, que se apagan con la distancia. De día: el celeste del cielo y el sol.
 */
export function luzEn(tema: Tema, x: number, y: number, z: number, n: Vector3, sale: Color, techo = 0): Color {
  if (tema === "claro") {
    const s = Math.max(0, n.dot(SOL)) * (1 - techo);
    const c = 0.5 + 0.5 * n.y;
    return sale.setRGB(0.36 + 0.1 * c + 0.92 * s, 0.37 + 0.13 * c + 0.83 * s, 0.4 + 0.2 * c + 0.64 * s);
  }
  const cielo = 0.6 + 0.4 * n.y, l = Math.max(0, n.dot(LUNA)) * (1 - techo);
  let r = 0.085 * cielo + 0.055 * l, g = 0.075 * cielo + 0.075 * l, b = 0.19 * cielo + 0.17 * l;
  for (const f of FOCOS) {
    const dx = f[0] - x, dy = f[1] - y, dz = f[2] - z;
    const d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
    const mira = (dx * n.x + dy * n.y + dz * n.z) / d;
    const k = (0.5 * Math.max(0, 0.25 + 0.75 * mira)) / (0.3 + 0.8 * d2);
    r += k;
    g += k * 0.62;
    b += k * 0.26;
  }
  return sale.setRGB(r, g, b);
}

/* ============================================================================ juntar piezas en una malla */

export interface OpcionesPieza {
  /** El color, o una función de la posición y la normal ya colocadas. */
  color: number | ((p: Vector3, n: Vector3, sale: Color) => void);
  /** Cómo se coloca. */
  m?: Matrix4;
  /** Con la luz del patio (por defecto) o el color tal cual. */
  luz?: boolean;
  /** Dónde está el origen de la pieza respecto de la pared del fondo, para la luz. */
  z0?: number;
  /** Cuánto se oscurece lo que está abajo, cerca del piso: el apoyo. */
  apoyo?: { y: number; alto: number; cuanto: number };
  /** Las coordenadas de la textura, por tamaño real, para que la veta mida lo mismo en todas las maderas. */
  uv?: number;
  /** La veta corre a lo alto (una puerta) y no a lo ancho. */
  parada?: boolean;
  /** Multiplica la luz: 1,2 aclara. */
  gana?: number;
  /** Una luz pareja de más, para lo que le da la espalda a los focos y se tiene que ver igual. */
  relleno?: number;
}

/**
 * Muchas piezas fijas en una sola malla y un solo dibujo, cada una con su color y su luz ya puestos en los vértices. Lo que no se
 * mueve en todo el show va acá.
 */
export class Fusion {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  private readonly faltan: (readonly [BufferGeometry, OpcionesPieza])[] = [];

  /** Con `clave`, la malla se hace una sola vez por visita (`sapo-3d-moldes.ts`): dice todo lo que la cambia. */
  constructor(private readonly tema: Tema, private readonly clave = "") {}

  sumar(geo: BufferGeometry, o: OpcionesPieza): this {
    // Se juntan recién al pedir la malla: si ya estaba hecha, no se recorre ni un punto.
    this.faltan.push([geo, o.m ? { ...o, m: o.m.clone() } : o]);
    return this;
  }

  private juntar(geo: BufferGeometry, o: OpcionesPieza): void {
    const P = geo.getAttribute("position"), N = geo.getAttribute("normal"), U = geo.getAttribute("uv");
    const base = this.pos.length / 3;
    const m = o.m ?? new Matrix4(), nm = new Matrix3().getNormalMatrix(m);
    const p = new Vector3(), n = new Vector3(), c = new Color(), l = new Color();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m);
      if (N) n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      else n.set(0, 1, 0);
      if (typeof o.color === "number") c.setHex(o.color);
      else o.color(p, n, c);
      if (o.luz !== false) {
        luzEn(this.tema, p.x, p.y, p.z + (o.z0 ?? 0), n, l).multiplyScalar(o.gana ?? 1);
        if (o.relleno) l.addScalar(o.relleno);
        c.multiply(l);
      }
      if (o.apoyo) c.multiplyScalar(1 - o.apoyo.cuanto * Math.max(0, 1 - Math.max(0, p.y - o.apoyo.y) / o.apoyo.alto));
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
      if (o.uv) {
        // La veta corre a lo largo del lado más ancho: se proyecta por la cara que mira cada vértice.
        const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        if (o.parada) this.uv.push(p.y * o.uv, (p.x + p.z) * o.uv);
        else if (az >= ax && az >= ay) this.uv.push(p.x * o.uv, p.y * o.uv);
        else if (ay >= ax) this.uv.push(p.x * o.uv, p.z * o.uv);
        else this.uv.push(p.z * o.uv, p.y * o.uv);
      } else this.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    }
    const I = geo.getIndex();
    if (I) for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
  }

  /** La malla con todo lo sumado. Con `b`, se suelta cuando se suelte la escena. */
  geometria(b?: Basura): BufferGeometry {
    const g = this.clave ? forma(this.clave, () => this.hacer()) : this.hacer();
    return b?.add(g) ?? g;
  }

  private hacer(): BufferGeometry {
    for (const [geo, o] of this.faltan) this.juntar(geo, o);
    this.faltan.length = 0;
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}

/* ============================================================================ los brillos pintados */

export function lienzo(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d");
}

const escalon = (a: number, b: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export type Brillo = "metal" | "esmalte" | "piel";

/**
 * El color de un brillo para una normal vista desde la cámara. El metal refleja un patio de mentira: el piso oscuro, la franja
 * tibia de la pared, el cielo y la fila de focos (de día, la ventana del sol). El esmalte y la piel son una bola iluminada, con más
 * o menos lustre.
 */
export function brilloEn(tipo: Brillo, tema: Tema, x: number, y: number, sale: number[]): void {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const noche = tema === "oscuro";
  if (tipo === "metal") {
    // Hacia dónde rebota la mirada.
    const rx = 2 * z * x, ry = 2 * z * y;
    const arriba = escalon(-0.35, 0.75, ry), franja = Math.exp(-(((ry - 0.12) / 0.2) ** 2));
    let r = 0.36 + 0.42 * arriba + 0.42 * franja, g = 0.31 + 0.42 * arriba + 0.35 * franja, b = 0.29 + (noche ? 0.46 : 0.5) * arriba + 0.22 * franja;
    // La fila de focos, que se curva en el metal; de día, un sol grande.
    if (noche) {
      for (let k = -3; k <= 3; k++) {
        const d = Math.hypot(rx - k * 0.27, (ry - 0.62 + 0.035 * k * k) * 1.1), s = Math.exp(-((d / 0.085) ** 2)) + 0.35 * Math.exp(-((d / 0.2) ** 2));
        r += 0.95 * s;
        g += 0.8 * s;
        b += 0.52 * s;
      }
    } else {
      const d = Math.hypot(rx + 0.42, ry - 0.66), s = Math.exp(-((d / 0.2) ** 2)) + 0.4 * Math.exp(-((d / 0.42) ** 2));
      r += 0.95 * s;
      g += 0.92 * s;
      b += 0.8 * s;
    }
    const canto = (1 - z) ** 3 * 0.35;
    sale[0] = r + canto * (noche ? 0.55 : 0.9);
    sale[1] = g + canto * 0.6;
    sale[2] = b + canto;
    return;
  }
  const lx = noche ? 0.1 : -0.42, ly = noche ? 0.72 : 0.68, lz = noche ? 0.69 : 0.6;
  const dif = Math.max(0, (x * lx + y * ly + z * lz + 0.35) / 1.35);
  const h = Math.max(0, x * lx * 0.55 + y * ly * 0.55 + z * (lz * 0.55 + 0.52)), lustre = tipo === "esmalte" ? 1.1 * h ** 46 + 0.22 * h ** 9 : 0.12 * h ** 7;
  const canto = (1 - z) ** 2.4 * (y > 0 ? 0.4 : 0.22);
  sale[0] = (noche ? 0.3 : 0.44) + (noche ? 0.72 : 0.6) * dif + lustre + canto * (noche ? 0.45 : 0.75);
  sale[1] = (noche ? 0.27 : 0.45) + (noche ? 0.62 : 0.58) * dif + lustre * 0.95 + canto * (noche ? 0.45 : 0.8);
  sale[2] = (noche ? 0.36 : 0.5) + (noche ? 0.42 : 0.5) * dif + lustre * 0.8 + canto;
}

const BOLAS = new Map<string, HTMLCanvasElement>();

/** Los materiales de lo que se mueve: el metal, el esmalte y la piel, uno por color. Sin luces: el brillo va pintado. */
export class Lustres {
  private readonly texturas = new Map<Brillo, CanvasTexture | null>();
  private readonly memo = new Map<string, MeshMatcapMaterial>();

  /** `lado`: cuántos puntos mide la bola pintada de cada brillo. */
  constructor(private readonly basura: Basura, private readonly tema: Tema, private readonly lado: number) {}

  private textura(tipo: Brillo): CanvasTexture | null {
    const ya = this.texturas.get(tipo);
    if (ya !== undefined) return ya;
    // La bola de cada brillo se pinta una sola vez por visita.
    const L = this.lado, clave = `${tipo} ${this.tema} ${L}`, hecha = BOLAS.get(clave), cx = hecha ? null : lienzo(L, L);
    let t: CanvasTexture | null = null;
    if (cx) {
      const im = cx.createImageData(L, L), c = [0, 0, 0];
      for (let j = 0; j < L; j++) {
        for (let i = 0; i < L; i++) {
          let x = ((i + 0.5) / L) * 2 - 1, y = 1 - ((j + 0.5) / L) * 2;
          const r = Math.hypot(x, y);
          if (r > 0.99) {
            x *= 0.99 / r;
            y *= 0.99 / r;
          }
          brilloEn(tipo, this.tema, x, y, c);
          const k = (j * L + i) * 4;
          for (let q = 0; q < 3; q++) im.data[k + q] = Math.min(255, Math.max(0, (c[q] as number) * 255));
          im.data[k + 3] = 255;
        }
      }
      cx.putImageData(im, 0, 0);
      BOLAS.set(clave, cx.canvas);
    }
    const bola = BOLAS.get(clave);
    if (bola) {
      t = this.basura.add(new CanvasTexture(bola));
      t.colorSpace = SRGBColorSpace;
    }
    this.texturas.set(tipo, t);
    return t;
  }

  /** Un material de este brillo y este color. `propio`: uno que no comparte nadie, para cambiarle el color por cuadro. */
  de(tipo: Brillo, color: number, o: { vertices?: boolean; map?: CanvasTexture | null; propio?: string } = {}): MeshMatcapMaterial {
    const k = `${tipo}|${color}|${o.vertices ? 1 : 0}|${o.map ? o.map.id : ""}|${o.propio ?? ""}`;
    let m = this.memo.get(k);
    if (!m) {
      m = this.basura.add(new MeshMatcapMaterial({ color, vertexColors: !!o.vertices }));
      const t = this.textura(tipo);
      if (t) m.matcap = t;
      if (o.map) m.map = o.map;
      this.memo.set(k, m);
    }
    return m;
  }

  /** El metal pulido de un color: las argollas, los pomos. */
  plano(color: number): MeshMatcapMaterial {
    return this.de("metal", color);
  }
}

/* ============================================================================ las formas */

export type Sdf = (x: number, y: number, z: number) => number;
/** Un bulto: su distancia, aproximada, desde un punto. */
export const bulto = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Sdf => (x, y, z) => {
  const a = (x - cx) / rx, b = (y - cy) / ry, c = (z - cz) / rz;
  const k0 = Math.hypot(a, b, c), k1 = Math.hypot(a / rx, b / ry, c / rz);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
/** Un palo redondo entre dos puntos, con un grosor en cada punta. */
export const palo = (a: V3, b: V3, ra: number, rb: number): Sdf => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l2));
    return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
  };
};
/** Une bultos sin dejar la costura: `k` es cuánto se funden. */
export const fundir = (k: number, ...fs: Sdf[]): Sdf => (x, y, z) => {
  let d = (fs[0] as Sdf)(x, y, z);
  for (let i = 1; i < fs.length; i++) {
    const e = (fs[i] as Sdf)(x, y, z), h = Math.max(0, k - Math.abs(d - e)) / k;
    d = Math.min(d, e) - h * h * k * 0.25;
  }
  return d;
};

/**
 * Esculpe una figura: una esfera de `w` por `h` caras que se apoya sobre la forma mirándola desde `centro`. Sirve para lo que se
 * ve entero desde su centro (un cuerpo, una pata, una palma). Las normales salen de la forma y no de las caras: queda lisa.
 */
export function esculpir(f: Sdf, centro: V3, alcance: number, w: number, h: number, pinta?: (p: Vector3, n: Vector3, c: Color) => void): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const p = new Vector3(), n = new Vector3(), c = new Color(), e = alcance * 0.004;
  for (let j = 0; j <= h; j++) {
    const v = (j / h) * Math.PI, sv = Math.sin(v), dy = Math.cos(v);
    for (let i = 0; i <= w; i++) {
      const u = (i / w) * Math.PI * 2, dx = sv * Math.sin(u), dz = sv * Math.cos(u);
      let r = alcance;
      for (let k = 0; k < 26; k++) {
        const d = f(centro[0] + dx * r, centro[1] + dy * r, centro[2] + dz * r);
        r = Math.max(0, r - d * 0.85);
        if (d < e * 0.5) break;
      }
      p.set(centro[0] + dx * r, centro[1] + dy * r, centro[2] + dz * r);
      n.set(f(p.x + e, p.y, p.z) - f(p.x - e, p.y, p.z), f(p.x, p.y + e, p.z) - f(p.x, p.y - e, p.z), f(p.x, p.y, p.z + e) - f(p.x, p.y, p.z - e)).normalize();
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      if (pinta) {
        pinta(p, n, c);
        col.push(c.r, c.g, c.b);
      }
      if (i < w && j < h) {
        const a = j * (w + 1) + i, b = a + w + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  if (pinta) g.setAttribute("color", new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Un tubo por una curva suave que pasa por los puntos, con su grosor en cada uno y las puntas redondas: un dedo, una rama, un labio. */
export function tubo(puntos: readonly V3[], grosor: (u: number) => number, lados: number, tramos: number, redonda = true): BufferGeometry {
  const P = puntos.map((q) => new Vector3(...q)), k = P.length - 1;
  const en = (u: number, s: Vector3): Vector3 => {
    const t = Math.min(k - 1e-6, Math.max(0, u * k)), i = Math.floor(t), f = t - i;
    const a = P[Math.max(0, i - 1)] as Vector3, b = P[i] as Vector3, c = P[i + 1] as Vector3, d = P[Math.min(k, i + 2)] as Vector3;
    const f2 = f * f, f3 = f2 * f;
    const w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1, w2 = -1.5 * f3 + 2 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2;
    return s.set(a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3, a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3);
  };
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const q = new Vector3(), q2 = new Vector3(), t = new Vector3(), a = new Vector3(0, 1, 0), b = new Vector3();
  // El primer costado: cualquiera que no vaya con la curva. Después se arrastra, sin torcerse.
  en(0, q);
  en(0.02, q2);
  t.subVectors(q2, q).normalize();
  if (Math.abs(t.y) > 0.9) a.set(1, 0, 0);
  const anillo = (u: number, r: number, corre: number, inclina: number): void => {
    en(Math.max(0, u - 0.01), q);
    en(Math.min(1, u + 0.01), q2);
    t.subVectors(q2, q).normalize();
    en(u, q).addScaledVector(t, corre);
    a.addScaledVector(t, -a.dot(t)).normalize();
    b.crossVectors(t, a);
    for (let i = 0; i <= lados; i++) {
      const g = (i / lados) * Math.PI * 2, ca = Math.cos(g), sa = Math.sin(g);
      const nx = a.x * ca + b.x * sa, ny = a.y * ca + b.y * sa, nz = a.z * ca + b.z * sa, co = Math.sqrt(Math.max(0, 1 - inclina * inclina));
      pos.push(q.x + nx * r, q.y + ny * r, q.z + nz * r);
      nor.push(nx * co + t.x * inclina, ny * co + t.y * inclina, nz * co + t.z * inclina);
      uv.push(i / lados, u);
    }
  };
  let n = 0;
  if (redonda) for (const w of [1, 0.75, 0.4]) { anillo(0, grosor(0) * Math.sqrt(1 - w * w) + 1e-5, -grosor(0) * w, -w); n++; }
  for (let i = 0; i <= tramos; i++) { anillo(i / tramos, grosor(i / tramos), 0, 0); n++; }
  if (redonda) for (const w of [0.4, 0.75, 1]) { anillo(1, grosor(1) * Math.sqrt(1 - w * w) + 1e-5, grosor(1) * w, w); n++; }
  const s = lados + 1;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < lados; i++) idx.push(j * s + i, j * s + i + 1, (j + 1) * s + i, j * s + i + 1, (j + 1) * s + i + 1, (j + 1) * s + i);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** La misma pieza inflada: vista de atrás es su contorno de tinta, parejo por todos lados. */
export function inflar(g: BufferGeometry, cuanto: number): BufferGeometry {
  const P = g.getAttribute("position"), N = g.getAttribute("normal"), pos: number[] = [];
  for (let i = 0; i < P.count; i++) pos.push(P.getX(i) + N.getX(i) * cuanto, P.getY(i) + N.getY(i) * cuanto, P.getZ(i) + N.getZ(i) * cuanto);
  const h = new BufferGeometry();
  h.setAttribute("position", new Float32BufferAttribute(pos, 3));
  h.setIndex(g.getIndex());
  return h;
}

/** Un ruido suave de 0 a 1, siempre el mismo en el mismo lugar. */
export function ruido(x: number, y: number, semilla = 0): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number): number => hash(p * 7 + semilla * 131, q * 13 + semilla * 17);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
