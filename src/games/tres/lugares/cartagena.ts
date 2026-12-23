/** Cartagena: el mar de la tarde, la muralla con su garita, las palmeras y las casas de colores con balcones llenos de flores. */
import { TAU } from "../gente/malla";
import { azar, Maqueta, onda } from "./maqueta";
import { mata, palmera, tejas, ventana } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

/** El horizonte va alto y la muralla también: el mar, los veleros, las almenas y la garita se ven por encima de los micros. */
const HORIZONTE = -280;
/** Lo que sube la calle de atrás de la muralla. */
const CALLE = 12;

function casa(m: Maqueta, x: number, z: number, w: number, h: number, pared: number, madera: number, s: (a?: number, b?: number) => number): void {
  m.de(pared, { brillo: 0.55 }).bloque([x, h / 2, z - 9], [w / 2, h / 2, 9], 1, 2);
  m.de(0xfff0dc, { brillo: 0.5 }).bloque([x, h - 1.2, z - 8.6], [w / 2 + 0.6, 1, 9.2], 0.6, 1);
  for (const l of [-1, 1]) m.bloque([x + l * (w / 2 - 0.9), h / 2, z - 8.4], [1, h / 2, 9], 0.5, 1);
  tejas(m, x, h - 0.2, z + 2, w + 3.4, 12, 7, 0xc9583e, 0xe07c58, { cada: 2.5, hiladas: 3 });
  const n = Math.max(1, Math.floor((w - 4) / 13)), pisos = Math.floor((h - 20) / 21);
  for (let p = 0; p <= pisos; p++) for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * 13.5, y = 25 + p * 21 + 7.5;
    if (y + 8 > h) continue;
    ventana(m, cx, y, z + 0.2, 5.4, 12.4, { luz: s() < 0.4 ? 0.7 : 0, marco: 0xfff0dc, vidrio: 0x35506e, sale: 0.6 });
    for (const l of [-1, 1]) m.de(madera).bloque([cx + l * 4.3, y, z + 0.7], [1.2, 6.2, 0.45], 0.35, 1);
    // El balcón volado, con su techito.
    m.de(madera).bloque([cx, y - 6.8, z + 3], [6, 0.7, 3.2], 0.45, 1).bloque([cx, y - 2, z + 5.7], [6, 0.5, 0.5], 0.35, 1).bloque([cx, y + 8, z + 2], [6.2, 0.6, 2.6], 0.45, 1);
    for (let b = -4; b <= 4; b++) m.bloque([cx + b * 1.4, y - 4.3, z + 5.7], [0.32, 2.2, 0.32], 0.2, 1);
    for (const l of [-1, 1]) m.bloque([cx + l * 5.5, y + 0.5, z + 4.6], [0.38, 7, 0.38], 0.2, 1);
    // La santarrita, que se derrama por la baranda.
    const flor = [0xff4f9f, 0xff7ab8, 0xd63fae][(i + p) % 3]!, lado = s() < 0.5 ? -1 : 1;
    for (let b = 0; b < 26; b++) { const t = s(-1, 1), cae = s(0, 1) * (0.35 + 0.65 * Math.max(0, t * lado)); m.de(b % 4 === 0 ? 0x3f9a5c : b % 3 ? flor : 0xffa3cf, { brillo: 0.5 }).bola([cx + t * 5.6, y - 1.4 - cae * 9.5, z + 6.3 + s(-0.4, 0.5)], s(0.75, 1.3), 8, 6); }
  }
}

/** La muralla, con su paso de ronda y la garita redonda que mira al mar. */
function muralla(m: Maqueta, s: (a?: number, b?: number) => number): void {
  const P = [0xe2bd8c, 0xd4aa7a, 0xeccd9f] as const;
  m.de(0xc79c70, { brillo: 0.2 }).bloque([160, 22, -7], [164, 23, 6], 0.5, 1);
  for (let f = 0; f < 11; f++) for (let x = (f % 2) * 5; x < 320 - 0.5; ) { const w = Math.min(s(9, 14), 320 + (f % 2) * 5 - x); if (w > 1.5) m.de(P[Math.floor(s(0, 3))]!, { brillo: 0.3 }).bloque([x + w / 2, 2 + f * 4.2, -1], [w / 2 - 0.12, 2, 1.2], 0.7, 2); x += w; }
  m.de(0xf2d8ae, { brillo: 0.35 }).bloque([160, 47.4, -5], [164, 1.2, 6.4], 0.7, 2);
  for (let x = 8; x < 320; x += 16) if (Math.abs(x - 194) > 12) m.de(0xe8c795, { brillo: 0.35 }).bloque([x, 51.2, -3], [5.2, 3.4, 2.6], 1.2, 2);
  // La garita.
  m.de(0xeccd9f, { brillo: 0.4 }).tubo([[194, 26, 1, 3], [194, 37, 1, 8], [194, 44, 1, 9.4], [194, 52, 1, 9], [194, 70, 1, 8.8]], 30, 22, 1, 0.02);
  m.de(0xf7dfb8).tubo([[194, 69.2, 1, 10.3], [194, 70.6, 1, 10.6], [194, 71.8, 1, 10.1]], 30, 5, 1, 0.1).tubo([[194, 43.4, 1, 10.2], [194, 44.6, 1, 10.5], [194, 45.8, 1, 10.2]], 30, 5, 1, 0.1);
  m.de(0xd9674a).forma((u, v) => { const a = TAU * u, r = 9.5 * Math.cos((v * Math.PI) / 2); return [194 + r * Math.sin(a), 71 + 10.4 * Math.sin((v * Math.PI) / 2), 1 + r * Math.cos(a)]; }, 30, 12);
  m.de(0xfff0dc).bola([194, 82.4, 1], 1.9, 12, 8);
  for (const a of [-0.75, 0, 0.75]) m.de(0x4a3a54, { brillo: 0.6 }).tubo([[194 + Math.sin(a) * 8.6, 55, 1 + Math.cos(a) * 8.6, 1.35], [194 + Math.sin(a) * 8.6, 59, 1 + Math.cos(a) * 8.6, 1.35], [194 + Math.sin(a) * 8.6, 64, 1 + Math.cos(a) * 8.6, 1.35]], 10, 8, 0.5, 0.2);
}

export const cartagena: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xdff6ff, 1.7], suelo: [0xffd8b0, 1.6], sol: [0xffe6bc, 1.8], desde: [-60, 70, 100], refleja: [[50, 0xffdca8], [60, 0x9fdccf], [82, 0x3fb2c4], [120, 0x1f86b4]], aire: { tono: 0xffe2b8, de: -140, a: -282, mucho: 0.22 } },
    medio: { cielo: [0xe4f2ff, 1.5], suelo: [0xffcfa4, 1.35], sol: [0xffecc8, 2.1], desde: [-80, 80, 100], halo: { ancho: 2, cuanto: 0.25 } },
  },
  lejos() {
    const m = new Maqueta(), s = azar(23);
    m.de(0x3fb6c6, { brillo: 0.2, agua: { cuanto: 0.72, mueve: 1.1 } }).terreno(() => 0, HORIZONTE, 30, 64, 40);
    m.de(0xfff0c8, { prende: 0.8, brillo: 0 }).bola([170, 9, HORIZONTE - 6], [18, 18, 3], 40, 20);
    for (const [x, y, w, q] of [[40, 33, 52, 6], [268, 27, 58, 15]] as const) m.de(0xffffff, { brillo: 0.3 }).nube(x, y, HORIZONTE + 2, w, q);
    // Una isla bajita, con su playa.
    for (const [x, r, h] of [[84, 26, 6], [100, 18, 8], [66, 15, 4.6]] as const) m.de(0x5fae8c, { brillo: 0.3 }).domo([x, 0, HORIZONTE + 6], [r, h, 5], (a) => 1 + 0.05 * Math.sin(a * 7), 0.9, 30, 8);
    m.de(0xffe9c4, { brillo: 0.3 }).domo([84, 0, HORIZONTE + 9], [42, 1.6, 5], () => 1, 1, 30, 5);
    // Las crestas de las olas, más largas cuanto más cerca.
    for (let i = 0; i < 70; i++) { const q = s(0, 1) ** 0.8, z = HORIZONTE + 8 + q * 262, x = s(0, 320), l = 4 + q * 13; m.de(0xe9fbff, { brillo: 0.8 }).tubo([[x - l, 0.1, z, 0.1], [x - l * 0.4, 0.5, z + 0.6, 0.16 + q * 0.24], [x + l * 0.4, 0.5, z + 0.6, 0.16 + q * 0.24], [x + l, 0.1, z, 0.1]], 7, 8, 0.7); }
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(13);
    palmera(m, 152, -34, 88, 1.12, 5);
    palmera(m, 236, -40, 82, 1.02, 12);
    mata(m, 160, 52, -26, 7, 0x3f9a5c, 0x5cbf74, 4, 8);
    mata(m, 228, 52, -28, 8, 0x3f9a5c, 0x5cbf74, 7, 8);
    const B = 0xfff0dc;
    for (const [x, w, h, pared, madera] of [[20, 35, 66, 0xffb066, 0x8a4f38], [54, 31, 76, 0xff7f72, B], [87, 34, 63, 0x3fc2b4, B], [121, 33, 72, 0xff8cc4, 0x8a4f38], [264, 36, 70, 0x7f9bff, B], [302, 37, 62, 0xffd2a4, 0x2b7fd6]] as const) m.grupo(() => casa(m, 0, 0, w, h, pared, madera, s), x, CALLE, -24 - (w % 3) * 2);
    muralla(m, s);
    m.de(0x4f7f8c, { brillo: 0.3 }).terreno((x) => 0.2 + 0.2 * onda(x, 9), -4, 8, 40, 2);
    return m;
  },
};
