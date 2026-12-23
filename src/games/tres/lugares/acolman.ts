/** Acolman, la cuna de la piñata: las casas de colores con ventanas en arco, los nopales, los talleres con sus piñatas y el papel picado. */
import { TAU } from "../gente/malla";
import { azar, Maqueta, onda, SUBE } from "./maqueta";
import { mata, PRENDIDA } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

const CREMA = 0xfff0dc;

/** Una piñata de olla: la panza con sus flecos en vueltas de colores y los conos con su borla. `x, y, z` es su medio. */
export function pinata(m: Maqueta, x: number, y: number, z: number, k: number, [a, b, c]: readonly [number, number, number], giro = 0): void {
  m.grupo(() => {
    const R = 8, vueltas = 9, colores = [a, a, CREMA, b, b, CREMA, a, c, c];
    // Los flecos: cada vuelta es una pollerita que monta sobre la de abajo.
    for (let i = 0; i < vueltas; i++) {
      const v0 = i / vueltas, v1 = (i + 1.35) / vueltas;
      m.de(colores[i]!, { brillo: 0.55 }).forma((u, v) => { const w = TAU * u, t = Math.min(0.995, v0 + (v1 - v0) * v), g = (t - 0.5) * Math.PI, r = R * Math.cos(g) + 0.75 * (1 - v) * (0.75 + 0.25 * Math.sin(w * 22)); return [r * Math.sin(w), R * Math.sin(g) - 0.4 * (1 - v), r * Math.cos(w)]; }, 66, 4);
    }
    for (let i = 0; i < 6; i++) {
      const g = i < 5 ? (TAU * i) / 5 + 0.0 : 0, frente = i === 5, dx = Math.sin(g), dy = Math.cos(g);
      m.grupo(() => {
        for (let q = 0; q < 6; q++) m.de(q % 2 ? CREMA : [c, b, a][q >> 1]!, { brillo: 0.55 }).forma((u, v) => { const w = TAU * u, t = (q + v * 1.2) / 6, r = Math.max(0.3, 4.1 * (1 - t) + 0.45 * (1 - v)); return [r * Math.sin(w), 6 + t * 11.5, r * Math.cos(w)]; }, 22, 3);
        for (let h = 0; h < 7; h++) { const w = (TAU * h) / 7; m.de([a, b, c][h % 3]!, { brillo: 0.5 }).tubo([[0, 17.2, 0, 0.35], [Math.sin(w) * 1.6, 18.6, Math.cos(w) * 1.6, 0.42], [Math.sin(w) * 2.1, 17 - (h % 2), Math.cos(w) * 2.1, 0.36]], 6, 6); }
      }, frente ? 0 : 0, 0, 0, frente ? [72, 0, 0] : [0, 0, (-Math.atan2(dx, dy) * 360) / TAU], frente ? 0.8 : 0.92);
    }
  }, x, y, z, [0, giro, 0], k);
}

/** Una penca de nopal sobre otra, con sus tunas. */
function nopal(m: Maqueta, x: number, z: number, k: number, semilla: number): void {
  const s = azar(semilla);
  const penca = (px: number, py: number, giro: number, r: number, nivel: number): void => {
    const g = (giro * Math.PI) / 180, cx = px + Math.sin(g) * r * 1.25, cy = py + Math.cos(g) * r * 1.25;
    m.grupo(() => {
      m.de(nivel % 2 ? 0x5cba72 : 0x46a563, { brillo: 0.7 }).bola([0, 0, 0], [r, r * 1.36, r * 0.42], 22, 14);
      m.de(0xf6ffd8, { brillo: 0.4 });
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b < 6) { const ax = a * r * 0.36 + (b & 1) * r * 0.16, by = b * r * 0.46, q = 1 - (ax / r) ** 2 - (by / (r * 1.36)) ** 2; if (q > 0.05) m.bola([ax, by, r * 0.42 * Math.sqrt(q)], 0.3 / k, 5, 4); }
      if (nivel) for (let i = -1; i <= 1; i++) if (s() < 0.75) m.de(0xf0447a, { brillo: 1 }).bola([Math.sin(i * 0.5) * r, Math.cos(i * 0.5) * r * 1.42, 0], [r * 0.2, r * 0.28, r * 0.2], 9, 7);
    }, cx, cy, z + nivel * 0.4, [0, 0, -giro]);
    if (nivel < 2) for (const l of [-1, 1]) if (nivel === 0 || s() < 0.7) penca(cx + Math.sin(g + l * 0.6) * r * 1.1, cy + Math.cos(g + l * 0.6) * r * 1.1, giro + l * s(24, 44), r * 0.76, nivel + 1);
  };
  penca(x, -1, s(-6, 6), 6.4 * k, 0);
}

function casa(m: Maqueta, x: number, z: number, w: number, h: number, pared: number, marco: number, puerta: number, s: (a?: number, b?: number) => number, taller = false): void {
  m.de(pared, { brillo: 0.5 }).bloque([x, h / 2, z - 8], [w / 2, h / 2, 8], 0.9, 2);
  m.de(marco, { brillo: 0.5 }).bloque([x, 3.4, z - 7.6], [w / 2 + 0.2, 3.6, 8], 0.5, 1);
  m.de(CREMA, { brillo: 0.5 }).bloque([x, h, z - 7.6], [w / 2 + 0.8, 1, 8.4], 0.6, 1);
  // La cornisa en escalones.
  for (const [q, y] of [[0.42, 2.2], [0.28, 4.8], [0.14, 7.2]] as const) m.de(pared, { brillo: 0.5 }).bloque([x, h + y, z - 6], [w * q, 1.7, 4], 0.8, 2);
  const arco = (cx: number, y: number, ancho: number, alto: number, color: number, luz: number): void => {
    m.de(CREMA, { brillo: 0.6 }).tubo([[cx, y, z + 0.2, ancho + 1.2], [cx, y + alto * 0.4, z + 0.2, ancho + 1.2], [cx, y + alto + 1.2, z + 0.2, ancho + 1.2]], 20, 16, 0.2, 0.28);
    if (luz) m.de(PRENDIDA, { prende: luz });
    else m.de(color, { brillo: 0.7 });
    m.tubo([[cx, y + 0.8, z + 0.9, ancho], [cx, y + alto * 0.4, z + 0.9, ancho], [cx, y + alto, z + 0.9, ancho]], 20, 16, 0.16, 0.28);
  };
  if (taller) {
    // El taller abierto: la repisa con las piñatas a la venta.
    m.de(0x5a2f55).bloque([x, 17, z + 0.1], [w / 2 - 4, 10.5, 0.5], 1.4, 2).de(PRENDIDA, { prende: 0.45 }).bloque([x, 17, z + 0.5], [w / 2 - 5, 9.6, 0.3], 1, 1);
    const F = [[0xff5cb3, 0x22cdbb, 0x7a5cf0], [0x7a5cf0, 0xff8b3d, 0xff5cb3], [0x22cdbb, 0xff5cb3, 0xff8b3d]] as const;
    for (let i = 0; i < 3; i++) pinata(m, x + (i - 1) * (w / 3.4), 18, z + 6, 0.5, F[i]!, i * 9);
    for (let i = 0; i < 9; i++) m.de(i % 2 ? CREMA : 0xf0444f).bloque([x + (i - 4) * ((w - 4) / 9), 29.4, z + 3.4], [(w - 4) / 18, 1.5, 3.4], 0.7, 2);
  } else {
    arco(x, 0, 4.2, 18, puerta, 0);
    m.de(CREMA).bola([x + 2.4, 9, z + 2], 0.6, 8, 6);
    if (w > 36) for (const l of [-1, 1]) arco(x + l * w * 0.31, 8, 3, 10, puerta, s() < 0.6 ? 0.8 : 0);
  }
  const n = Math.floor(w / 13);
  if (h > 44) for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * 12.6;
    arco(cx, h - 21, 3.2, 12, puerta, s() < 0.66 ? 0.8 : 0);
    m.de(puerta).bloque([cx, h - 21.6, z + 2.4], [4.6, 0.6, 2], 0.4, 1);
    for (let b = 0; b < 4; b++) m.de(b % 2 ? 0xff6fae : 0x4fae6c).bola([cx - 3.2 + b * 2.1, h - 20, z + 3.6], 1.15, 8, 6);
  }
}

export const acolman: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xffd0dc, 1.6], suelo: [0xffa890, 1.5], sol: [0xffd8b0, 2], desde: [-90, 65, 80], aire: { tono: 0xffa89c, de: -10, a: -110, poco: 0.1, mucho: 0.42 } },
    medio: { cielo: [0xffe0e4, 1.5], suelo: [0xf0a088, 1.35], sol: [0xffe4bc, 2.1], desde: [-80, 80, 100], halo: { ancho: 2.2, cuanto: 0.3 } },
  },
  lejos() {
    const m = new Maqueta(), s = azar(53);
    for (const [x, y, w, q] of [[128, 54, 50, 6], [268, 62, 44, 13]] as const) m.de(0xffc2b8, { brillo: 0.3 }).nube(x, y, -110, w, q);
    for (const [z, alto, tono, v, c] of [[-104, 42, 0xb070b4, 1, 1], [-72, 32, 0xa05aa0, 2, 2.4], [-40, 20, 0x8a5a94, 3, 0.4]] as const) m.de(tono, { brillo: 0.35 }).terreno((x, zz) => alto + onda(x, v, c) * 9 + onda(x, v + 2, c * 2) * 4 - Math.abs(zz - z) ** 1.4 * 0.16, z, z + 62, 160, 20);
    // Los magueyes de la loma: puntas gordas en ronda.
    for (let i = 0; i < 15; i++) { const x = i * 21.3 + s(-5, 5), y = 20 + onda(x, 3, 0.4) * 9 + onda(x, 5, 0.8) * 4 - 2, k = s(0.8, 1.25); for (let h = -3; h <= 3; h++) { const a = h * 0.42; m.de(h % 2 ? 0x7f8fb0 : 0x93a4c0, { brillo: 0.5 }).tubo([[x, y, -33, 1.4 * k], [x + Math.sin(a) * 4 * k, y + Math.cos(a) * 4.4 * k, -32, 1.3 * k], [x + Math.sin(a) * 8.4 * k, y + Math.cos(a) * 9 * k, -32, 0.3]], 8, 8, 0.6, 0.05); } }
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(19);
    m.de(0xd99a78, { brillo: 0.35 }).terreno((x, z) => 0.4 + 0.3 * onda(x, 6, z * 0.2), -60, 8, 90, 8);
    for (const [x, z, w, h, a, b, c, t] of [[23, -26, 44, 50, 0xff5fae, 0x7a5cf0, 0x2f56c8, 0], [62, -30, 33, 62, 0x3f7ce8, CREMA, 0xff8b3d, 0], [104, -24, 49, 38, 0xff9348, 0xd63f86, 0xc23a83, 1], [146, -30, 34, 58, 0x25c9b8, CREMA, 0xff5fae, 0], [188, -25, 48, 47, 0xffc4a0, 0xf0444f, 0x2f56c8, 0], [230, -30, 33, 63, 0xd63f92, CREMA, 0x22cdbb, 0], [268, -25, 42, 38, 0x7a5cf0, 0xff8b3d, 0xff8b3d, 1], [304, -29, 29, 56, 0xff7a6b, CREMA, 0x25c9b8, 0]] as const) casa(m, x, z, w, h, a, b, c, s, t === 1);
    // Los postes de las tiras. Arriba llegan hasta la fila 13.
    for (const x of [16, 148, 280]) { const alto = 107 - 12 * SUBE; m.de(0x8a4f6c).tubo([[x + 1, 0, -12, 1.8], [x + 1, 6, -12, 1.4], [x + 1, alto * 0.6, -12, 1.35], [x + 1, alto, -12, 1.3]], 12, 9, 1, 0.01).de(0xff8b3d).bola([x + 1, alto + 0.6, -12], 2.2, 14, 9); }
    for (const [x, k, q] of [[44, 0.8, 3], [133, 0.9, 5], [172, 0.7, 9], [211, 0.9, 12], [296, 0.85, 21]] as const) nopal(m, x, -10, k, q);
    for (let i = 0; i < 8; i++) {
      const x = 6 + i * 40.3;
      m.de([0x2f7ce0, 0xff8b3d, 0xf0444f][i % 3]!).tubo([[x, 0, -5, 2.4], [x, 2.6, -5, 3.3], [x, 5.4, -5, 2.9], [x, 6.4, -5, 3.3]], 18, 9, 1, 0.04);
      mata(m, x, 9, -5, 4, 0x46a05c, 0xff6fae, i + 2, 7);
    }
    return m;
  },
};
