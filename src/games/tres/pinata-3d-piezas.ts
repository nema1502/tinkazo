import { CanvasTexture, Quaternion, SRGBColorSpace, Vector3, type BufferGeometry, type Group, type Object3D } from "three";
import type { Basura, Motor3D } from "./motor";
import { Molde, mezclar, type P3, type RGB } from "./pinata-3d-molde";

/**
 * Las piezas que comparten las partes de la piñata en 3D: el contexto, la paleta del tema, el
 * dulce, la estrella y unas cuentas chicas para acomodar un cilindro entre dos puntos. Todo en píxeles del dibujo del 2D: el
 * escenario entero se escala una vez por `escala3D(u)`.
 */

export type Tema = "claro" | "oscuro";

/** Lo que cada parte necesita: el motor, dónde tirar lo que crea, y el escenario al que se suma. */
export interface Ctx {
  motor: Motor3D;
  B: Basura;
  tema: Tema;
  /** La raíz de todo lo que se dibuja: escalada a píxeles del 2D, con su y = 0 en el piso. */
  escenario: Group;
}

/** Los acentos de la marca del tema que corresponde (docs/marca.md): magenta, naranja, turquesa, amarillo, morado. */
export const ACENTOS: Record<Tema, readonly [number, number, number, number, number]> = {
  claro: [0xe93d9c, 0xff7a1a, 0x00a896, 0xffc629, 0x6c4ce0],
  oscuro: [0xff5cb3, 0xff8b3d, 0x17c3b2, 0xffd24d, 0x9b7bff],
};

/** Los colores de los siete picos y de los flecos, como `CONE` del 2D: magenta, naranja, turquesa, morado, amarillo, magenta, turquesa. */
export const coloresPicos = (t: Tema): number[] => {
  const [m, n, tu, a, mo] = ACENTOS[t];
  return [m, n, tu, mo, a, m, tu];
};

const ARRIBA = new Vector3(0, 1, 0);
const dirV = new Vector3();
const quatV = new Quaternion();

/** Pone un cilindro unitario (radio 1, alto 1, eje y) entre dos puntos, con su radio. */
export function entre(m: Object3D, ax: number, ay: number, az: number, bx: number, by: number, bz: number, radio: number): void {
  dirV.set(bx - ax, by - ay, bz - az);
  const largo = dirV.length() || 1e-6;
  m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  m.quaternion.copy(quatV.setFromUnitVectors(ARRIBA, dirV.multiplyScalar(1 / largo)));
  m.scale.set(radio, largo, radio);
}

/**
 * El caramelo en unidades de su tamaño `s` (el que usa el 2D): un cuerpo redondo acostado de 2,2 de largo con su rayita en espiral,
 * y las dos puntas del papel, retorcidas y abiertas en abanico. El eje largo es x. Va en claros y oscuros: el color es de su dueño.
 */
export function geometriaCaramelo(B: Basura, simple = false): BufferGeometry {
  const m = new Molde(), LADOS = simple ? 8 : 12;
  const perfil = [[-1.12, 0.17], [-1.04, 0.42], [-0.84, 0.62], [-0.42, 0.71], [0, 0.72], [0.42, 0.71], [0.84, 0.62], [1.04, 0.42], [1.12, 0.17]].filter((_, i) => !simple || [0, 2, 6, 8].includes(i)).map(([x, radio]): readonly [number, number] => [x!, radio!]);
  const en = (x: number, r: number, a: number): P3 => [x, Math.cos(a) * r, Math.sin(a) * r];
  for (let i = 0; i + 1 < perfil.length; i++) for (let k = 0; k < LADOS; k++) {
    const [x0, r0] = perfil[i]!, [x1, r1] = perfil[i + 1]!, a = (k / LADOS) * Math.PI * 2, b = ((k + 1) / LADOS) * Math.PI * 2;
    const nx = (r0 - r1) / Math.hypot(x1 - x0, r1 - r0), nr = (x1 - x0) / Math.hypot(x1 - x0, r1 - r0);
    const na: P3 = [nx, Math.cos(a) * nr, Math.sin(a) * nr], nb: P3 = [nx, Math.cos(b) * nr, Math.sin(b) * nr];
    const raya = ((((k * 12) / LADOS + i * 1.5) % 6) + 6) % 6 < 2 ? 1.9 : 0.92;
    m.cara([en(x0, r0, a), en(x0, r0, b), en(x1, r1, b), en(x1, r1, a)], [raya, raya, raya], { normales: [na, nb, nb, na] });
  }
  // El papel de las puntas: un abanico con sus pliegues.
  for (const s of [-1, 1]) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, b = ((k + 1) / 12) * Math.PI * 2;
    const borde = (q: number, giro: number): P3 => en(s * (q % 2 ? 1.61 : 1.5), q % 2 ? 0.6 : 0.42, giro), claro = k % 2 ? 1.35 : 0.8;
    const cuello = en(s * 1.08, 0.15, a);
    m.cara(s > 0 ? [cuello, borde(k + 1, b), borde(k, a)] : [cuello, borde(k, a), borde(k + 1, b)], [claro, claro, claro]);
  }
  return B.add(m.geometria());
}

/**
 * La estrella de adentro: gordita, de papel dorado, con sus dobleces y una cara contenta. Mide 1 del centro a la punta y mira hacia +z.
 */
export function geometriaEstrella(B: Basura): BufferGeometry {
  const m = new Molde(), LADOS = 50, claro: RGB = [1.32, 0.92, 0.3], oscuro: RGB = [1.08, 0.62, 0.12];
  /** El contorno: cinco puntas redondas. */
  const orilla = (a: number): number => 0.58 + 0.42 * (0.5 + 0.5 * Math.cos(5 * a)) ** 1.25;
  // Del centro a la orilla: panzona en el medio, y se redondea en el canto.
  const ANILLOS = [0, 0.3, 0.56, 0.76, 0.9, 0.975, 1], alto = (q: number): number => 0.46 * Math.sqrt(Math.max(0, 1 - Math.abs(q) ** 2.3));
  const en = (k: number, q: number, s: number): P3 => {
    const a = (k / LADOS) * Math.PI * 2, r = orilla(a) * q;
    // El lomo de cada punta queda un poco más alto que los valles.
    return [Math.sin(a) * r, Math.cos(a) * r, s * alto(q) * (0.84 + 0.3 * (orilla(a) - 0.58))];
  };
  const norma = (k: number, q: number, s: number): P3 => {
    const a = (k / LADOS) * Math.PI * 2, o = 1e-3, cae = q > 0.985 ? 40 : (alto(q - o) - alto(q + o)) / (2 * o), giro = (orilla(a + o) - orilla(a - o)) / (2 * o) / orilla(a), x = Math.sin(a) - Math.cos(a) * giro, y = Math.cos(a) + Math.sin(a) * giro, l = Math.hypot(x * cae, y * cae, 1);
    return [(x * cae) / l, (y * cae) / l, s / l];
  };
  for (const s of [1, -1]) for (let k = 0; k < LADOS; k++) for (let i = 0; i + 1 < ANILLOS.length; i++) {
    const q0 = ANILLOS[i]!, q1 = ANILLOS[i + 1]!, pts = [en(k, q0, s), en(k + 1, q0, s), en(k + 1, q1, s), en(k, q1, s)], nor = [norma(k, q0, s), norma(k + 1, q0, s), norma(k + 1, q1, s), norma(k, q1, s)];
    // Los dobleces del papel: cada punta tiene un lado más claro que el otro.
    const c = mezclar(Math.floor((k / LADOS) * 10) % 2 ? claro : oscuro, claro, 0.35), orden = s > 0 ? [3, 2, 1, 0] : [0, 1, 2, 3];
    m.cara(orden.map((o) => pts[o]!), c, { normales: orden.map((o) => nor[o]!) });
  }
  // La cara, en cuadritos como la de todos: los ojos con su brillo, la sonrisa y los cachetes.
  const tinta: RGB = [0.05, 0.02, 0.03], blanco: RGB = [2.2, 2.1, 1.9], rubor: RGB = [1.5, 0.42, 0.3], Z = 0.475;
  const cuadro = (x0: number, y0: number, x1: number, y1: number, c: RGB, z = Z): void => m.cara([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], c, { normal: [0, 0, 1] });
  for (const l of [-1, 1]) {
    cuadro(l * 0.2 - 0.055, -0.06, l * 0.2 + 0.055, 0.14, tinta);
    cuadro(l * 0.2 - 0.045, 0.06, l * 0.2 + 0.01, 0.125, blanco, Z + 0.012);
    cuadro(l * 0.32 - 0.05, -0.13, l * 0.32 + 0.05, -0.075, rubor, Z - 0.02);
    cuadro(l * 0.1 - 0.025, -0.13, l * 0.1 + 0.025, -0.075, tinta);
  }
  cuadro(-0.075, -0.18, 0.075, -0.125, tinta);
  return B.add(m.geometria());
}

/** Una textura dibujada en un lienzo al arrancar (como mucho 512 de lado). */
export function textura(c: Ctx, w: number, h: number, dibujar: (cx: CanvasRenderingContext2D) => void): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const lienzo = document.createElement("canvas");
  lienzo.width = w;
  lienzo.height = h;
  const cx = lienzo.getContext("2d");
  if (!cx) return null;
  dibujar(cx);
  const t = c.B.add(new CanvasTexture(lienzo));
  t.colorSpace = SRGBColorSpace;
  return t;
}

export const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;
