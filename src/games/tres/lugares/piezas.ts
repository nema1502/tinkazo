/** Las piezas con que se arman los lugares: casas con sus ventanas y sus techos, palmeras, faroles y montes nevados. */
import { TAU, type P3 } from "../gente/malla";
import { azar, cano, type Acabado, type Maqueta } from "./maqueta";

export const PRENDIDA = 0xffab60;
const CREMA = 0xfff0dc;

/** Una ventana con su marco. Prendida alumbra, y apagada es un vidrio oscuro. */
export function ventana(m: Maqueta, x: number, y: number, z: number, w: number, h: number, { luz = 0, marco = CREMA, vidrio = 0x3a4270, cruz = true, sale = 0.35 } = {}): void {
  m.de(marco, { brillo: 0.6 }).bloque([x, y, z], [w / 2 + 0.55, h / 2 + 0.55, sale], 0.3, 1);
  if (luz) m.de(PRENDIDA, { prende: luz, brillo: 0.5 });
  else m.de(vidrio, { brillo: 1.6 });
  m.bloque([x, y, z + sale * 0.62], [w / 2, h / 2, sale * 0.5], 0.12, 1);
  if (!cruz) return;
  m.de(marco, { brillo: 0.6 }).bloque([x, y, z + sale * 0.8], [0.22, h / 2, sale * 0.55], 0.1, 1);
  if (h > 4) m.bloque([x, y + h * 0.12, z + sale * 0.8], [w / 2, 0.22, sale * 0.55], 0.1, 1);
}

/** Un techo de tejas que baja hacia quien mira: `y` es el borde de adelante, en `z`, y sube `alto` hasta la cumbrera, `fondo` más atrás. */
export function tejas(m: Maqueta, x: number, y: number, z: number, w: number, fondo: number, alto: number, color: number, claro: number, { grueso = 0.75, cada = 2.5, hiladas = 0 } = {}): void {
  const n = Math.max(3, Math.round(w / cada)), filas = hiladas || Math.max(2, Math.round(Math.hypot(fondo, alto) / 3.6)), l = Math.hypot(fondo, alto), sy = fondo / l, sz = alto / l;
  // La tabla de abajo, que cierra el alero.
  m.de(color, { brillo: 0.55 }).forma((u, v) => [x + w * (u - 0.5), v < 0.15 ? y - grueso * 1.6 * (1 - v / 0.15) : y + (alto * (v - 0.15)) / 0.85, v < 0.15 ? z : z - (fondo * (v - 0.15)) / 0.85], 2, [0, 0.15, 1]);
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + ((i + 0.5) * w) / n, r = (w / n) * 0.52;
    m.de(i % 3 === 1 ? claro : color, { brillo: 0.7 });
    // Cada teja es un caño partido a lo largo, y cada hilada monta sobre la de abajo.
    m.forma((u, v) => {
      const a = (u - 0.5) * Math.PI * 1.02, t = v * filas, f = Math.min(filas - 1, Math.floor(t + 1e-6)), q = t - f, d = grueso * (0.4 + 1.3 * (1 - q)), s = (f + q) / filas;
      const alza = Math.cos(a) * r * 0.8 + d * 0.5 - (v === 0 ? r : 0);
      return [cx + Math.sin(a) * r * (1.06 - 0.12 * q), y + alto * s + sy * alza, z - fondo * s + sz * alza];
    }, 7, [...Array.from({ length: filas * 2 }, (_, j) => (Math.floor(j / 2) + (j % 2 ? 0.94 : 0)) / filas), 1]);
  }
  m.de(claro, { brillo: 0.7 }).tubo([[x - w / 2 - 0.3, y + alto + 0.5, z - fondo, 1], [x, y + alto + 0.5, z - fondo, 1], [x + w / 2 + 0.3, y + alto + 0.5, z - fondo, 1]], 9, 4, 1, 0.03);
}

/** Un monte con su nieve, que chorrea por los costados como el baño de una torta. */
export function nevado(m: Maqueta, x: number, z: number, ancho: number, alto: number, monte: number, nieve: number, cuanta: number, semilla: number, piso = -1): void {
  const s = azar(semilla), f = s(0, 6), g = s(0, 6), lomos = 5 + Math.round(s(0, 2));
  const punto = (a: number, v: number, infla: number): P3 => {
    const b = (v * Math.PI) / 2, k = Math.cos(b) ** 1.65 * (1 + (1 - v) * (0.14 * Math.sin(a * lomos + f) + 0.06 * Math.sin(a * 9 + g + v * 3)) + 0.035 * Math.sin(v * 11 + a * 2 + f)), h = Math.sin(b) ** 0.92;
    return [x + (ancho / 2) * k * Math.sin(a) + infla * Math.sin(a), piso + alto * h + infla * 0.8, z + ancho * 0.3 * k * Math.cos(a) + infla * Math.cos(a)];
  };
  m.de(monte, { brillo: cuanta ? 0.45 : 0.16 }).forma((u, v) => punto(TAU * u, v * 0.985, 0), 60, 22);
  if (!cuanta) return;
  const borde = (a: number): number => 1 - cuanta + 0.075 * Math.sin(a * lomos * 2 + g) + 0.05 * Math.sin(a * 7 + f) + 0.035 * Math.sin(a * 17 + f);
  m.de(nieve, { brillo: 0.7 }).forma((u, v) => { const a = TAU * u, b0 = borde(a), infla = 1.5 * Math.sqrt(Math.min(1, v / 0.1)) * (1 - v * 0.4); return punto(a, b0 + (0.992 - b0) * v, infla); }, 84, 22).bola([x, piso + alto + 0.35, z], [1.1, 0.5, 1.1], 14, 8);
}

/** Una palmera de tronco anillado y hojas gordas que caen. `cocos` le pone los suyos. */
export function palmera(m: Maqueta, x: number, z: number, alto: number, k: number, semilla: number, { y = 0, hojas = [0x3fae6a, 0x2f9a5c, 0x58c07c] as readonly number[], cocos = true } = {}): void {
  const s = azar(semilla), dobla = s(-3.5, 3.5) * k, punta: P3 = [x + dobla, y + alto, z];
  m.de(0xb98662, { brillo: 0.5 }).forma(cano([[x, y - 1, z, 2.3 * k], [x + dobla * 0.12, y + alto * 0.33, z, 1.7 * k], [x + dobla * 0.45, y + alto * 0.68, z, 1.5 * k], [punta[0], punta[1], z, 1.35 * k]], (_, v) => { const q = (v * alto) / (3.1 * k); return 1 + 0.16 * (1 - (q - Math.floor(q))); }, 0.02), 14, Math.round((alto / (3.1 * k)) * 4));
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (TAU * (i + s(-0.2, 0.2))) / n, largo = s(15, 18.5) * k, alza = s(2.5, 7) * k, cae = s(8, 13) * k, dx = Math.sin(a), dz = Math.cos(a);
    m.de(hojas[i % hojas.length]!, { brillo: 0.8 });
    // La hoja es una lámina doblada por el nervio, con el borde en gajos.
    const nervio = (t: number): P3 => [punta[0] + dx * largo * t, punta[1] + alza * Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.62) - cae * t * t * t * 0.95, punta[2] + dz * largo * t];
    m.forma((u, v) => {
      const w = TAU * u, t = 0.02 + 0.98 * v, p = nervio(t), gajo = 0.72 + 0.28 * Math.abs(Math.sin(t * 21)), ancho = 3.5 * k * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05)) ** 0.7 * gajo, c = Math.sin(w), e = Math.cos(w);
      return [p[0] - dz * c * ancho, p[1] - Math.abs(c) * ancho * 0.62 + e * 0.42 * k, p[2] + dx * c * ancho];
    }, 14, 34);
  }
  m.de(0x3f8f52, { brillo: 0.8 }).bola([punta[0], punta[1] + 0.6 * k, z], [2 * k, 1.8 * k, 2 * k], 12, 8);
  if (cocos) for (let i = 0; i < 3; i++) m.de(0x9a6340).bola([punta[0] + (i - 1) * 2.1 * k, punta[1] - 1.5 * k - (i === 1 ? 0.8 * k : 0), z + 1.8 * k], 1.45 * k, 10, 7);
}

/** Un farol de poste, con su globo prendido. */
export function farol(m: Maqueta, x: number, y: number, z: number, alto: number, poste: number, luz: Acabado = { prende: 1.6 }, globos: 1 | 2 = 1): void {
  m.de(poste).tubo([[x, y, z, 1.5], [x, y + alto * 0.1, z, 0.8], [x, y + alto * 0.5, z, 0.65], [x, y + alto, z, 0.6]], 10, 10, 1, 0.02);
  for (const l of globos === 2 ? [-1, 1] : [0]) {
    if (l) m.de(poste).tubo([[x, y + alto - 1, z, 0.5], [x + l * 2, y + alto + 0.4, z, 0.5], [x + l * 3, y + alto - 0.6, z, 0.5]], 7, 8);
    m.de(PRENDIDA, luz).bola([x + l * 3, y + alto + (l ? 0.8 : 1.6), z], 1.75, 14, 9);
  }
}

/** Una mata o la copa de un árbol: bolas gordas pegadas. */
export function mata(m: Maqueta, x: number, y: number, z: number, r: number, color: number, claro: number, semilla: number, n = 7): void {
  const s = azar(semilla);
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / Math.max(1, n - 1), d = i ? r * 0.55 : 0, q = r * s(0.48, 0.66);
    m.de(i % 3 ? color : claro, { brillo: 0.6 }).bola([x + Math.sin(a) * d * 1.15, y + Math.cos(a) * d * 0.6, z + s(0, 0.5) * r], [q * 1.1, q, q], 14, 9);
  }
}
