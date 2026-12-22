import { BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, LatheGeometry, Vector2 } from "three";
import { hash } from "./ids";

/**
 * Las piezas del árbol del Toborochi en 3D que no dependen de la hora: las flores, los racimos, las ramas y el tronco de botella.
 * Solo geometría (sin materiales ni escena); todo sale de cuentas y de un hash, nunca del azar.
 */

/* ============================================================================ la flor */

/** El rosa contra el que se tiñen los pétalos: la crema del centro sale de dividir por él, porque el color de la flor la multiplica. */
const ROSA = new Color(0xff8fc0);
const CREMA = new Color(0xfff3c9);
const VINO = new Color(0x8a1540);
const COLUMNA = new Color(0xffe6cf);
const BOTON = new Color(0xfff6e2);

/**
 * La flor de radio 1, en el plano XY mirando a +Z, con los pétalos del toborochi: cinco, largos, angostos en el pie y anchos
 * cerca de la punta, que se curva un poco hacia atrás, con el centro crema. El color de la flor lo pone la instancia y se
 * multiplica con el de cada vértice. Con `borde` crece ese tanto para todos lados: es el contorno, que con mucha gente va con menos caras (`TRAMOS`). Una sola pieza por flor.
 */
export function geoFlor(borde = 0, TRAMOS = 5): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const largo = 1 + borde;
  // El ancho medio del pétalo a lo largo de su eje, de 0 (el centro) a 1 (la punta).
  const ancho = (u: number): number => {
    const x = u < 0.66 ? (u - 0.66) / 0.74 : (u - 0.66) / 0.34;
    return 0.325 * Math.sqrt(Math.max(0, 1 - x * x)) + borde * (u < 1 ? 1 : 0);
  };
  const c = new Color();
  for (let p = 0; p < 5; p++) {
    const ang = Math.PI / 2 + (p * Math.PI * 2) / 5;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // Cada pétalo un poco más arriba que el anterior: donde se pisan no hay dos caras en el mismo plano.
    const capa = 0.014 * p;
    const punto = (u: number, lado: number): readonly [number, number, number, number, number, number] => {
      const a = largo * u, b = lado * ancho(u);
      const z = 0.03 + capa + 0.26 * Math.sin(Math.min(1, u * 1.12) * 1.9) * u + 0.06 * (1 - Math.abs(lado)) * Math.sin(Math.PI * u);
      // Del centro crema al rosa, y la punta un poco más encendida.
      const k = Math.max(0, Math.min(1, (u - 0.2) / 0.32));
      const brillo = 0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, u)) - 0.08 * Math.abs(lado);
      c.setRGB(1 + (CREMA.r / ROSA.r - 1) * (1 - k), 1 + (CREMA.g / ROSA.g - 1) * (1 - k), 1 + (CREMA.b / ROSA.b - 1) * (1 - k));
      return [a * ca - b * sa, a * sa + b * ca, z, c.r * brillo, c.g * brillo, c.b * brillo];
    };
    const tri = (...vs: (readonly [number, number, number, number, number, number])[]): void => {
      for (const v of vs) {
        pos.push(v[0], v[1], v[2]);
        col.push(v[3], v[4], v[5]);
      }
    };
    for (let j = 0; j < TRAMOS; j++) {
      const u0 = j / TRAMOS, u1 = (j + 1) / TRAMOS;
      const S0 = punto(u0, 0), S1 = punto(u1, 0);
      // Del lomo al borde, de cada lado; la punta se cierra en un solo vértice.
      tri(S0, S1, punto(u0, 1));
      tri(S0, punto(u0, -1), S1);
      if (j < TRAMOS - 1) {
        tri(punto(u0, 1), S1, punto(u1, 1));
        tri(punto(u0, -1), punto(u1, -1), S1);
      }
    }
  }
  return conColor(pos, col);
}

/** La flor de adorno, de radio 1: la misma, dicha con dos caras por pétalo. Va de a cientos. */
export function geoFlorChica(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const crema = new Color(0xfff0cf), rosa = new Color(0xffa3cd), punta = new Color(0xf46fae);
  const [cremaS, rosaS, puntaS] = [crema, rosa, punta].map((c) => c.clone().multiplyScalar(0.82)) as [Color, Color, Color];
  for (let p = 0; p < 5; p++) {
    const ang = Math.PI / 2 + (p * Math.PI * 2) / 5;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const v = (a: number, b: number, z: number, c: Color): void => {
      pos.push(a * ca - b * sa, a * sa + b * ca, z);
      col.push(c.r, c.g, c.b);
    };
    // Medio pétalo un poco más oscuro que el otro: el lomo se ve aunque la luz sea pareja.
    v(0, 0, 0, crema); v(1, 0, 0.3, punta); v(0.62, 0.36, 0.16, rosa);
    v(0, 0, 0, cremaS); v(0.62, -0.36, 0.16, rosaS); v(1, 0, 0.3, puntaS);
  }
  return conColor(pos, col);
}

/** El corazón de la flor sin cara, para el radio 1: la estrella color vino del fondo y la columna clara que asoma. */
export function geoCorazon(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const v = (x: number, y: number, z: number, c: Color): void => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
  };
  for (let p = 0; p < 5; p++) {
    const a = Math.PI / 2 + (p * Math.PI * 2) / 5, b = 0.42;
    v(0, 0, 0.12, VINO); v(0.19 * Math.cos(a - b), 0.19 * Math.sin(a - b), 0.14, VINO); v(0.34 * Math.cos(a), 0.34 * Math.sin(a), 0.19, VINO);
    v(0, 0, 0.12, VINO); v(0.34 * Math.cos(a), 0.34 * Math.sin(a), 0.19, VINO); v(0.19 * Math.cos(a + b), 0.19 * Math.sin(a + b), 0.14, VINO);
  }
  // La columna, y un botón en la punta.
  const L = 5;
  for (let l = 0; l < L; l++) {
    const a = (l / L) * 6.2832, b = ((l + 1) / L) * 6.2832;
    const p = (g: number, r: number, z: number): [number, number, number] => [r * Math.cos(g) + 0.12 * z, r * Math.sin(g) + 0.16 * z, z];
    for (const [r0, z0, r1, z1, c] of [[0.06, 0.1, 0.05, 0.36, COLUMNA], [0.05, 0.36, 0.1, 0.42, COLUMNA], [0.1, 0.42, 0, 0.5, BOTON]] as const) {
      const A = p(a, r0, z0), B = p(b, r0, z0), C = p(b, r1, z1), D = p(a, r1, z1);
      v(...A, c); v(...B, c); v(...C, c);
      if (r1 > 0) { v(...A, c); v(...C, c); v(...D, c); }
    }
  }
  return conColor(pos, col);
}

/** Una mata de pasto de alto 1: tres hojas angostas que se abren, de una cara cada una. */
export function geoMata(): BufferGeometry {
  const pos: number[] = [];
  for (const [x, giro, alto] of [[-0.55, 0.5, 0.8], [0, 0, 1], [0.6, -0.6, 0.7]] as const) {
    const c = Math.cos(giro), s = Math.sin(giro);
    pos.push(x * 0.4 - 0.2 * c, 0, -0.2 * s, x * 0.4 + 0.2 * c, 0, 0.2 * s, x, alto, 0.15 * s);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  return geo;
}

/** Un pétalo suelto de largo 2 acostado en el piso (plano XZ), apenas doblado: dos caras. */
export function geoPetalo(): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-1, 0, 0, 0.35, 0.12, 0.42, 1, 0.3, 0, -1, 0, 0, 1, 0.3, 0, 0.35, 0.12, -0.42], 3));
  geo.computeVertexNormals();
  return geo;
}

function conColor(pos: number[], col: number[]): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/* ========================================================================== el racimo */

/**
 * Media bola de flores de radio 1, abollada, que mira a +Z: lo que da el volumen de la copa. La cara de atrás nunca se ve, y no va.
 * Cada cara lleva pintada la luz que recibe (`luz`, hacia dónde mira ya aplastada).
 */
export function geoRacimo(luz: (x: number, y: number, z: number) => Color, aplaste: number): BufferGeometry {
  const bola = new IcosahedronGeometry(1, 1).getAttribute("position");
  const caras: number[] = [];
  for (let i = 0; i < bola.count; i += 3) {
    if (bola.getZ(i) + bola.getZ(i + 1) + bola.getZ(i + 2) < 0) continue;
    for (let k = 0; k < 3; k++) caras.push(bola.getX(i + k), bola.getY(i + k), bola.getZ(i + k));
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(caras, 3));
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 0.94 + 0.1 * hash(Math.round(x * 50) * 131 + Math.round(y * 50), Math.round(z * 50));
    pos.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  const normal = geo.getAttribute("normal"), col: number[] = [];
  for (let i = 0; i < normal.count; i++) {
    const x = normal.getX(i), y = normal.getY(i) / aplaste, z = normal.getZ(i), l = Math.hypot(x, y, z) || 1;
    const c = luz(x / l, y / l, z / l);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.deleteAttribute("normal");
  return geo;
}

/* ========================================================================== el tronco */

/** El diámetro del tronco en cada altura (0 en el pie, 1 en la punta del cuello), con la panza en 1: una botella. */
const NUDOS: readonly (readonly [number, number])[] = [
  [0, 0.82], [0.05, 0.8], [0.14, 0.93], [0.27, 1.0], [0.38, 0.95], [0.52, 0.76], [0.68, 0.55], [0.84, 0.42], [1, 0.36],
];

/** Un diámetro suave entre los nudos (Catmull-Rom). */
export function diametroDelTronco(s: number): number {
  const x = Math.max(0, Math.min(1, s));
  let i = 0;
  while (i < NUDOS.length - 2 && x > (NUDOS[i + 1] as readonly [number, number])[0]) i++;
  const a = NUDOS[Math.max(0, i - 1)] as readonly [number, number];
  const b = NUDOS[i] as readonly [number, number];
  const c = NUDOS[i + 1] as readonly [number, number];
  const d = NUDOS[Math.min(NUDOS.length - 1, i + 2)] as readonly [number, number];
  const k = (x - b[0]) / Math.max(1e-6, c[0] - b[0]);
  const k2 = k * k, k3 = k2 * k;
  return 0.5 * (2 * b[1] + (-a[1] + c[1]) * k + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * k2 + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * k3);
}

export interface MedidasTronco {
  /** De dónde a dónde va el tronco, de abajo hacia arriba (alturas sobre el piso). */
  y0: number;
  y1: number;
  /** El diámetro del vientre. */
  ancho: number;
}

/** El radio del tronco a la altura `y`. */
export const radioDelTronco = (m: MedidasTronco, y: number): number => (m.ancho * diametroDelTronco((y - m.y0) / (m.y1 - m.y0))) / 2;

/**
 * El tronco de botella: la panza en el tercio de abajo, el cuello largo y el pie que se abre en raíces para agarrarse al suelo.
 * Es un torno de curva suave con vetas a lo largo (el color de cada vértice): gris verdoso, más oscuro al pie.
 */
export function geoTronco(m: MedidasTronco, piel: number, sombra: number, lados = 20, anillos = 13): BufferGeometry {
  const pts: Vector2[] = [];
  for (let i = 0; i <= anillos; i++) {
    const y = m.y0 + (m.y1 - m.y0) * (i / anillos);
    pts.push(new Vector2(i === anillos ? 0.01 : radioDelTronco(m, y), y));
  }
  const geo = new LatheGeometry(pts, lados);
  const pos = geo.getAttribute("position");
  const cP = new Color(piel), cS = new Color(sombra), c = new Color();
  const col: number[] = [];
  for (let v = 0; v < pos.count; v++) {
    // El corte del torno queda atrás.
    const x = -pos.getX(v), z = -pos.getZ(v), y = pos.getY(v);
    const lado = Math.floor(v / (anillos + 1)) % lados;
    const ang = (lado / lados) * Math.PI * 2;
    const s = (y - m.y0) / (m.y1 - m.y0);
    // Las raíces: cinco lomos que salen del pie y se apagan enseguida.
    const raiz = 1 + 0.24 * Math.pow(Math.max(0, 1 - s / 0.12), 2) * (0.5 + 0.5 * Math.cos(ang * 5));
    pos.setXYZ(v, x * raiz, y, z * raiz);
    c.copy(cS).lerp(cP, Math.min(1, 0.3 + 0.7 * Math.min(1, Math.max(0, s / 0.3))));
    // Una veta clara y una oscura, de abajo hasta arriba, cada una con su fuerza.
    const veta = 1 + (lado % 2 ? -1 : 1) * (0.07 + 0.09 * hash(lado, 61)) + 0.05 * (hash(lado, 100 + Math.round(s * anillos)) - 0.5);
    col.push(c.r * veta, c.g * veta, c.b * veta);
  }
  geo.setAttribute("color", new Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Una espina de alto 1 y ancho 2: cuatro caras y sin tapa abajo, que queda adentro de la corteza. */
export function geoEspina(): BufferGeometry {
  const pos: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, b = a + Math.PI / 2;
    pos.push(Math.sin(a), 0, Math.cos(a), Math.sin(b), 0, Math.cos(b), 0, 1, 0);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Una rama en el mundo: del cuello del tronco sube y se abre, como las varillas de una sombrilla. */
export interface RamaFija {
  de: readonly [number, number, number];
  a: readonly [number, number, number];
  r0: number;
  r1: number;
}

/** Todas las ramas en una sola pieza: tubos finos de cuatro lados que suben primero y se abren después. */
export function geoRamas(ramas: readonly RamaFija[], tramos = 6, lados = 4): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const { de, a, r0, r1 } of ramas) {
    const base = pos.length / 3;
    const cx = de[0] + (a[0] - de[0]) * 0.42, cy = de[1] + (a[1] - de[1]) * 0.8, cz = de[2] + (a[2] - de[2]) * 0.4;
    for (let j = 0; j <= tramos; j++) {
      const u = j / tramos, p = (1 - u) * (1 - u), q = 2 * u * (1 - u), w = u * u;
      const x = p * de[0] + q * cx + w * a[0], y = p * de[1] + q * cy + w * a[1], z = p * de[2] + q * cz + w * a[2];
      // La dirección de la curva y dos lados que la cruzan.
      const tx = (1 - u) * (cx - de[0]) + u * (a[0] - cx), ty = (1 - u) * (cy - de[1]) + u * (a[1] - cy);
      const l = Math.hypot(tx, ty) || 1;
      const r = r0 + (r1 - r0) * u;
      for (let k = 0; k < lados; k++) {
        const g = (k / lados) * Math.PI * 2;
        pos.push(x - (ty / l) * Math.cos(g) * r, y + (tx / l) * Math.cos(g) * r, z + Math.sin(g) * r);
        if (j < tramos) {
          const A = base + j * lados + k, B = base + j * lados + ((k + 1) % lados);
          idx.push(A, B, A + lados, B, B + lados, A + lados);
        }
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
