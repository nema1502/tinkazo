/** Montevideo: la rambla al anochecer, con el faro sobre las piedras, la luna en el agua y los edificios bajos de esquinas redondas. */
import { TAU } from "../gente/malla";
import { azar, Maqueta, onda, SUBE } from "./maqueta";
import { farol, mata, palmera, PRENDIDA, ventana } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

const HORIZONTE = -216;

/** Un edificio de esquinas redondas, con sus balcones corridos. */
function edificio(m: Maqueta, x: number, z: number, w: number, h: number, pared: number, franja: number, s: (a?: number, b?: number) => number): void {
  m.de(pared, { brillo: 0.55 }).bloque([x, h / 2, z - 9], [w / 2, h / 2, 9], 4, 5);
  m.de(franja, { brillo: 0.55 }).bloque([x, h + 0.6, z - 9], [w / 2 + 0.7, 1.4, 9.7], 1.2, 3);
  if (s() < 0.6) m.bloque([x, h + 5, z - 11], [w * 0.24, 4, 5], 1.6, 3).de(0x3a3560).tubo([[x + 2, h + 8, z - 9, 0.3], [x + 2, h + 13, z - 9, 0.3], [x + 2, h + 17, z - 9, 0.3]], 7, 4);
  const pisos = Math.floor((h - 6) / 11), n = Math.max(2, Math.floor((w - 5) / 6.6));
  for (let p = 0; p < pisos; p++) {
    const y = h - 7 - p * 11;
    m.de(franja, { brillo: 0.5 }).bloque([x, y - 4.6, z - 7.6], [w / 2 + 1.5, 0.7, 9.8], 0.6, 2);
    for (let i = 0; i < n; i++) ventana(m, x + (i - (n - 1) / 2) * 6.4, y, z + 0.1, 4, 6, { luz: s() < 0.58 ? 0.7 + s(0, 0.5) : 0, marco: 0xfff0dc, vidrio: 0x35407c, cruz: s() < 0.5 });
  }
}

/** El faro: la torre blanca con sus franjas rojas, el balcón y la linterna de vidrio. */
function faro(m: Maqueta, x: number, z: number): void {
  const y = (fila: number): number => 120 - fila + z * SUBE, base = y(88) - 2, alto = y(30), r = (t: number): number => 9.6 - 3.6 * t ** 0.8;
  const FRANJAS = [0, 0.16, 0.32, 0.5, 0.68, 0.84, 1];
  for (let i = 0; i < FRANJAS.length - 1; i++) {
    const a = FRANJAS[i]!, b = FRANJAS[i + 1]!;
    m.de(i % 2 ? 0xf0444f : 0xfff6ec, { brillo: 0.9 }).forma((u, v) => { const t = a + (b - a) * v, k = r(t) + 0.35 * Math.sin(Math.PI * v) ** 0.4; return [x + k * Math.sin(TAU * u), base + (alto - base) * t, z + k * Math.cos(TAU * u)]; }, 40, 10);
  }
  m.de(0x3a3560).bloque([x, base + 5, z + 9.4], [2.7, 5, 1], 1, 3);
  for (const t of [0.3, 0.58]) m.de(PRENDIDA, { prende: 1 }).bloque([x, base + (alto - base) * t, z + r(t)], [1.2, 2, 0.5], 0.6, 2);
  m.de(0x4a4474).tubo([[x, alto - 0.8, z, 8.8], [x, alto + 0.4, z, 9.4], [x, alto + 1.4, z, 9]], 36, 6, 1, 0.1);
  for (let i = -5; i <= 5; i++) { const a = i * 0.29; m.de(0xfff6ec).tubo([[x + 8.7 * Math.sin(a), alto + 1, z + 8.7 * Math.cos(a), 0.3], [x + 8.7 * Math.sin(a), alto + 3, z + 8.7 * Math.cos(a), 0.3], [x + 8.7 * Math.sin(a), alto + 5, z + 8.7 * Math.cos(a), 0.3]], 6, 3); }
  m.de(0xfff6ec).forma((u, v) => { const a = TAU * u, g = TAU * v, R = 8.7 + 0.45 * Math.cos(g); return [x + R * Math.sin(a), alto + 5 + 0.45 * Math.sin(g), z + R * Math.cos(a)]; }, 40, 8);
  m.de(0xffefc0, { prende: 2.2 }).tubo([[x, alto + 1, z, 5], [x, alto + 6, z, 5.2], [x, alto + 11, z, 5]], 28, 8, 1, 0.03);
  for (let i = -2; i <= 2; i++) { const a = i * 0.62; m.de(0x4a4474).tubo([[x + 5.3 * Math.sin(a), alto + 1, z + 5.3 * Math.cos(a), 0.4], [x + 5.3 * Math.sin(a), alto + 6, z + 5.3 * Math.cos(a), 0.4], [x + 5.3 * Math.sin(a), alto + 11, z + 5.3 * Math.cos(a), 0.4]], 6, 4); }
  m.de(0xf0444f, { brillo: 1 }).forma((u, v) => { const a = TAU * u, k = 7.2 * Math.cos((v * Math.PI) / 2) ** 0.8; return [x + k * Math.sin(a), alto + 11 + 7.4 * Math.sin((v * Math.PI) / 2), z + k * Math.cos(a)]; }, 32, 12);
  m.de(0x4a4474).bola([x, alto + 19.2, z], 1.4, 10, 7);
}

export const montevideo: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xc9c8ff, 1.6], suelo: [0xe0a0c0, 1.5], sol: [0xffe0dc, 1.6], desde: [-70, 70, 90], refleja: [[66, 0xffbfa8], [76, 0xc08cc8], [94, 0x5f64c0], [120, 0x39479c]], aire: { tono: 0xf0a8c0, de: -100, a: -220, mucho: 0.26 } },
    medio: { cielo: [0xc4c0ff, 1.6], suelo: [0xd090b8, 1.3], sol: [0xffdccc, 1.8], desde: [-85, 85, 95], halo: { ancho: 2.6, cuanto: 0.4 } },
  },
  lejos() {
    const m = new Maqueta(), s = azar(37);
    for (let i = 0; i < 34; i++) m.de(s() < 0.5 ? 0xfff0dc : 0xd0ccff, { prende: 1.5 }).bola([s(0, 320), s(36, 66), HORIZONTE], s() < 0.2 ? 0.75 : 0.42, 7, 5);
    m.de(0x5a64c4, { brillo: 0.2, agua: { cuanto: 0.72, mueve: 1 } }).terreno(() => 0, HORIZONTE, 30, 64, 40);
    // La luna, con sus cráteres suaves.
    m.de(0xfff6e4, { prende: 0.62, brillo: 0.4 }).bola([62, 42, HORIZONTE], [11, 11, 4], 40, 20);
    for (const [dx, dy, r] of [[-3.6, 3, 2.2], [3.4, -1.6, 2.8], [-2, -5, 1.6], [4.6, 5, 1.3]] as const) m.de(0xf0dcd8, { prende: 0.5, brillo: 0.2 }).bola([62 + dx, 42 + dy, HORIZONTE + 3.1], [r, r, 1.1], 14, 8);
    for (const [x, y, w, q] of [[232, 22, 58, 5], [128, 30, 42, 9]] as const) m.de(0xd8a8dc, { brillo: 0.3 }).nube(x, y, HORIZONTE + 2, w, q);
    // La otra orilla de la bahía, con sus lucecitas.
    for (const [x, r, h] of [[252, 44, 8], [288, 34, 6], [216, 26, 5]] as const) m.de(0x7a68b4, { brillo: 0.3 }).domo([x, 0, HORIZONTE + 4], [r, h, 4], (a) => 1 + 0.04 * Math.sin(a * 6), 1, 30, 8);
    for (let i = 0; i < 18; i++) m.de(PRENDIDA, { prende: 1.6 }).bola([200 + i * 6.8 + s(-2, 2), s(1, 3.6), HORIZONTE + 9], 0.5, 6, 4);
    for (let i = 0; i < 60; i++) { const q = s(0, 1) ** 0.8, z = HORIZONTE + 8 + q * 205, x = s(0, 320), l = 4 + q * 13; m.de(0xdcdcff, { brillo: 0.7 }).tubo([[x - l, 0.1, z, 0.1], [x - l * 0.4, 0.45, z + 0.6, 0.14 + q * 0.22], [x + l * 0.4, 0.45, z + 0.6, 0.14 + q * 0.22], [x + l, 0.1, z, 0.1]], 7, 8, 0.7); }
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(3);
    for (const [x, z, w, h, a, b] of [[16, -34, 34, 60, 0xf29aa8, 0xfff0dc], [45, -40, 28, 48, 0x8fa8f4, 0xfff0dc], [74, -34, 32, 66, 0xffcfa8, 0xf0777f], [104, -40, 26, 50, 0xb79af0, 0xfff0dc], [250, -36, 30, 56, 0x6fcfc6, 0xfff0dc], [280, -34, 32, 70, 0xf6a184, 0xfff0dc], [308, -42, 26, 48, 0xc9b6f4, 0xf29aa8]] as const) edificio(m, x, z, w, h, a, b, s);
    // La punta de piedra y el faro.
    const PIEDRA = [0x7d72b4, 0x8f84c4, 0x6c62a0, 0xa197d0] as const;
    for (let i = 0; i < 30; i++) { const t = s(-1, 1), q = 1 - t * t, f = s(0, 6); m.de(PIEDRA[i % 4]!, { brillo: 0.35 }).domo([172 + t * 40, -1, -58 + s(-8, 10)], [s(8, 14), (7 + 17 * q) * s(0.8, 1.05), 9], (a) => 1 + 0.08 * Math.sin(a * 3 + f), 0.6, 24, 9); }
    faro(m, 172, -58);
    // La rambla, con su baranda baja y el piso rosado.
    m.de(0xe0a8b4, { brillo: 0.4 }).bloque([160, 5, -14], [166, 5.4, 12], 0.8, 2);
    m.de(0xb088b4, { brillo: 0.3 }).bloque([160, 3, -1.4], [166, 3.4, 1.4], 0.5, 1);
    for (let x = 2; x < 320; x += 8) m.de(0xf7d8d4, { brillo: 0.45 }).bloque([x + 2, 12, -4], [0.9, 2.2, 0.9], 0.6, 2);
    m.de(0xfff0ea, { brillo: 0.5 }).bloque([160, 14.6, -4], [166, 0.9, 1.5], 0.7, 2);
    for (const x of [122, 226]) farol(m, x, 9, -14, 44, 0x3a3560, { prende: 1.7 }, 2);
    palmera(m, 134, -30, 50, 0.9, 4, { cocos: false, y: 9 });
    palmera(m, 216, -30, 44, 0.84, 9, { cocos: false, y: 9 });
    for (let i = 0; i < 9; i++) { const x = i * 35.6 + 8; mata(m, x, 12, -20, 4.6, 0x4f8f8a, 0x74b8a4, i + 3, 6); }
    m.de(0x5f5590, { brillo: 0.2 }).terreno((x) => 0.2 + 0.1 * onda(x, 4), -2, 8, 24, 2);
    return m;
  },
};
