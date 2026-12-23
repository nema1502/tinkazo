/** Uyuni: el salar con una lámina de agua que espeja el cielo, los hexágonos de sal, la isla de cactus gigantes y los flamencos. */
import { TAU } from "../gente/malla";
import { azar, cano, Maqueta, onda } from "./maqueta";
import type { LugarEnMaqueta } from "./lugares";

/** El horizonte va alto: así el salar, sus hexágonos y la bandada se ven por encima de los micros. */
const HORIZONTE = -264;

/** Un cactus gigante, con sus costillas, sus espinas y su flor. Los brazos salen a un costado y suben. */
export function cactus(m: Maqueta, x: number, y: number, z: number, alto: number, r: number, brazos: readonly (readonly [lado: number, desde: number, largo: number])[], semilla = 1): void {
  const s = azar(semilla), COSTILLAS = 12, borde = (a: number): number => 1 + 0.085 * Math.cos(a * COSTILLAS), verde = [0x58b368, 0x4aa65c, 0x67bd72][semilla % 3]!;
  const columna = (puntos: readonly (readonly [number, number, number, number])[], largo: number, filas: number): void => {
    m.de(verde).forma(cano(puntos, borde, Math.min(0.4, (puntos[0]![3] * 1.15) / largo)), 72, filas);
    // Las espinas van en el filo de cada costilla, de a puntitos.
    m.de(0xfff3cf, { brillo: 0.4 });
    const f = cano(puntos, (a) => borde(a) * 1.01, 0.001), cada = 3.1;
    for (let i = -3; i <= 3; i++) for (let h = 1.6 + (i & 1) * 1.4; h < largo - 1.5; h += cada) { const [a, b, c] = f(((i / COSTILLAS) + 1) % 1, h / largo); m.bola([a, b, c], 0.34, 5, 4); }
  };
  columna([[x, y - 2, z, r * 0.86], [x + s(-0.6, 0.6), y + alto * 0.35, z, r], [x + s(-0.8, 0.8), y + alto * 0.7, z, r], [x, y + alto, z, r * 0.92]], alto + 2, 26);
  for (const [lado, desde, largo] of brazos) {
    const b = y + alto * desde, a = r * 0.68;
    columna([[x + lado * r * 0.5, b, z + 0.6, a * 0.9], [x + lado * (r + a * 1.3), b + a * 0.5, z + 1, a], [x + lado * (r + a * 1.9), b + a * 1.9, z + 1, a], [x + lado * (r + a * 1.95), b + a * 1.9 + largo * 0.5, z + 1, a], [x + lado * (r + a * 1.9), b + a * 1.9 + largo, z + 1, a * 0.94]], largo + a * 3.6, 22);
    if (s() < 0.7) flor(m, x + lado * (r + a * 1.9), b + a * 1.9 + largo, z + 1.4, a * 0.62);
  }
  flor(m, x - r * 0.3, y + alto - 0.2, z + 0.8, r * 0.55);
}
function flor(m: Maqueta, x: number, y: number, z: number, r: number): void {
  m.de(0xff8fc6);
  for (let i = 0; i < 6; i++) { const a = (TAU * i) / 6; m.bola([x + Math.sin(a) * r * 0.72, y + r * 0.35, z + Math.cos(a) * r * 0.72], [r * 0.55, r * 0.42, r * 0.55], 10, 6); }
  m.de(0xfff0dc).bola([x, y + r * 0.62, z], r * 0.42, 8, 5);
}

/** Una isla de piedra de coral: bultos gordos, unos encima de otros. */
function isla(m: Maqueta, x: number, z: number, ancho: number, alto: number, semilla: number): void {
  const s = azar(semilla), piedra = [0xb58d84, 0xa27d7c, 0xc6a08e, 0x957276];
  for (let i = 0; i < 26; i++) {
    const t = s(-1, 1), q = 1 - t * t, r = ancho * s(0.1, 0.2) * (0.55 + 0.45 * q), f = s(0, TAU);
    m.de(piedra[i % 4]!, { brillo: 0.28 }).domo([x + t * ancho * 0.42, -1.5, z + s(-9, 9)], [r, alto * (0.32 + 0.75 * q) * s(0.75, 1.05), r * 0.72], (a, v) => 1 + 0.07 * Math.sin(a * 3 + f) + 0.05 * Math.sin(a * 5 + v * 4 + f), 0.62, 26, 9);
  }
  // Las matas secas al pie, bajitas.
  for (let i = 0; i < 9; i++) { const t = s(-1, 1); m.de(i % 2 ? 0xd9b25e : 0xa9b55c, { brillo: 0.4 }).bola([x + t * ancho * 0.5, 1.2, z + s(6, 11)], [s(1.8, 3.2), s(1.6, 2.6), 2.2], 10, 6); }
}

/** Un flamenco parado, mirando hacia un costado. */
export function flamenco(m: Maqueta, x: number, z: number, k: number, lado: 1 | -1, come = false): void {
  const L = lado;
  m.grupo(() => {
    m.de(0xf0609f);
    m.tubo([[0.6, 0, 0.6, 0.5], [0.5, 6.4, 0.6, 0.55], [0.2, 12.6, 0.5, 0.75]], 8, 10);
    m.tubo([[-3.4 * L, 6.6, -0.6, 0.45], [2.6 * L, 7.4, -0.6, 0.55], [0.4, 12.6, -0.6, 0.75]], 8, 12);
    m.bola([0.6, 6.5, 0.6], 0.95, 9, 6).bola([1.4 * L, 0.3, 0.8], [1.7, 0.45, 1], 10, 5);
    m.de(0xff8fc6).forma((u, v) => { const a = TAU * u, b = (v - 0.5) * Math.PI, c = Math.cos(b), t = Math.sin(b); return [L * (7.6 * t * (1 + 0.06 * t)), 15 + 4.5 * c * Math.cos(a) + 1.3 * (1 - t) * 0.5, 4.1 * c * Math.sin(a) * L]; }, 20, 14);
    m.de(0xff6fb0).forma((u, v) => { const a = TAU * u, b = (v - 0.5) * Math.PI, c = Math.cos(b), t = Math.sin(b); return [L * (6 * t - 1.6), 16.1 + 3.3 * c * Math.cos(a) + 0.5 * (1 - t), 2 + 2.9 * c * Math.sin(a) * L]; }, 18, 12);
    m.de(0xe03f8e).bola([-7.6 * L, 15.8, 0.9], [2.4, 1.3, 2], 12, 7);
    m.de(0xff8fc6);
    if (come) m.tubo([[6 * L, 16.4, 0, 2], [10.6 * L, 17.4, 0.2, 1.4], [12.6 * L, 12, 0.4, 1.15], [11.6 * L, 6.6, 0.4, 1.1], [12.2 * L, 3.6, 0.4, 1.25]], 10, 22).bola([12.4 * L, 3.4, 0.5], [1.9, 1.7, 1.6], 12, 8).de(0xfff0dc).tubo([[13 * L, 2.6, 0.5, 1], [13.2 * L, 1.2, 0.5, 0.95]], 8, 5).de(0x2a1a34).tubo([[13.2 * L, 1.4, 0.5, 0.95], [12.4 * L, 0.2, 0.5, 0.7]], 8, 5);
    else {
      m.tubo([[6 * L, 16.4, 0, 2], [9.8 * L, 18.6, 0.2, 1.45], [9 * L, 23.4, 0.4, 1.15], [7.2 * L, 27, 0.4, 1.1], [8.4 * L, 30.6, 0.4, 1.25]], 10, 24).bola([9 * L, 30.8, 0.5], [2.3, 1.95, 1.85], 14, 9);
      m.de(0xfff0dc).tubo([[10.6 * L, 30.7, 0.5, 1.15], [12.2 * L, 30, 0.5, 1]], 9, 6).de(0x2a1a34).tubo([[12 * L, 30.1, 0.5, 1], [13 * L, 28.3, 0.5, 0.6]], 9, 6).bola([9.4 * L, 31.5, 2.1], 0.5, 8, 5);
    }
  }, x, 0, z, [0, 0, 0], k);
}

/** La sal: placas de muchos lados con su reborde levantado, más chicas cuanto más lejos. */
function sal(m: Maqueta, z0: number, z1: number, semilla: number): void {
  const s = azar(semilla), puntos: (readonly [number, number])[] = [];
  // En la cuenta, el fondo se estira para que lejos entren más placas por fila.
  const FONDO = 6.4, hondo = (z: number): number => ((z1 - z) / (z1 - z0)) ** 1.35 * FONDO, lado = (h: number): number => 25 / (1 + 0.16 * h);
  for (let f = -1; f <= FONDO + 1; f += 0.86) { const n = Math.round(320 / (lado(Math.max(0, f)) * 1.12)); for (let i = 0; i < n; i++) puntos.push([((i + (Math.round(f / 0.86) & 1) * 0.5 + s(-0.2, 0.2)) / n) * 320, f + s(-0.15, 0.15)]); }
  const reborde = (x: number, z: number): number => {
    const h = hondo(z), e = lado(h);
    let a = Infinity, b = Infinity;
    for (const [px, pf] of puntos) {
      if (Math.abs(pf - h) > 2.4) continue;
      let dx = Math.abs(px - x) % 320;
      if (dx > 160) dx = 320 - dx;
      const d = Math.hypot(dx / e, pf - h);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const filo = Math.min(1, (b - a) / 0.17);
    return (1 - filo * filo * (3 - 2 * filo)) * (0.5 + 1.5 / (1 + 0.5 * h)) + 0.12 * onda(x, 9, z * 0.2);
  };
  m.de(0xf6faff, { brillo: 0.5, borra: [z0 + 4, z0 + 46], agua: { cuanto: 0.34, mueve: 0.12, pierde: 0 } }).terreno(reborde, z0, z1, 640, 150);
}

export const uyuni: LugarEnMaqueta = {
  luz: {
    lejos: {
      cielo: [0xe9f4ff, 1.75], suelo: [0xe6f0fa, 2.7], sol: [0xfff0d8, 1.9], desde: [-70, 85, 90],
      aire: { tono: 0xd9ecfa, de: -60, a: -264, mucho: 0.34 },
      refleja: [[54, 0xffeadb], [68, 0xc9e8f8], [98, 0x8cc8f0], [120, 0x6fb2e8]],
    },
    medio: { cielo: [0xe9f4ff, 1.65], suelo: [0xcfdff2, 1.6], sol: [0xfff0d8, 2.05], desde: [-70, 85, 90], refleja: [[58, 0xffeadb], [76, 0xc4e4f8], [120, 0x86c2ee]] },
  },
  lejos() {
    const m = new Maqueta();
    m.de(0xb9def2, { brillo: 0, agua: { cuanto: 0.82, mueve: 0.4, pierde: 0.3 } }).terreno(() => 0, HORIZONTE - 2, 30, 64, 12);
    // La orilla blanca, en el horizonte.
    m.de(0xffffff, { brillo: 0.3 }).terreno((x, z) => (z < HORIZONTE + 2 ? 1.1 : 0.05) + 0.2 * onda(x, 7), HORIZONTE - 4, HORIZONTE + 7, 90, 4);
    const s = azar(17);
    for (const [x, alto, ancho] of [[16, 11, 40], [58, 17, 56], [104, 10, 44], [146, 21, 66], [196, 13, 48], [238, 19, 60], [284, 12, 52]] as const)
      for (const [dx, k, z] of [[0, 1, -9], [-ancho * 0.3, 0.62, -5], [ancho * 0.31, 0.7, -6]] as const) {
        const f = s(0, 6);
        m.de([0x9a86d6, 0x8b7ccf, 0xa995de][Math.floor(s(0, 3))]!, { brillo: 0.5 }).domo([x + dx, -1, HORIZONTE + z], [ancho * 0.42 * k, alto * k, 7], (a, v) => 1 + 0.05 * Math.sin(a * 5 + f) + 0.04 * Math.sin(a * 9 + v * 6), 1.25, 44, 14);
      }
    for (const [x, y, w, q] of [[20, 21, 58, 3], [128, 26, 44, 8], [204, 20, 66, 21], [286, 27, 46, 5]] as const) m.de(0xffffff, { brillo: 0.35 }).nube(x, y, HORIZONTE, w, q);
    return m;
  },
  medio() {
    const m = new Maqueta();
    sal(m, -236, 8, 29);
    isla(m, 60, -150, 92, 17, 7);
    cactus(m, 56, 12, -150, 52, 5.6, [[-1, 0.34, 16], [1, 0.46, 18]], 4);
    cactus(m, 84, 8, -146, 36, 4.4, [[1, 0.36, 11]], 9);
    cactus(m, 31, 6, -145, 31, 4.1, [[-1, 0.42, 9]], 5);
    cactus(m, 70, 11, -157, 38, 4, [], 3);
    cactus(m, 97, 3, -142, 17, 3.2, [], 6);
    isla(m, 278, -168, 56, 10, 23);
    cactus(m, 272, 7, -168, 40, 4.6, [[-1, 0.4, 12], [1, 0.3, 13]], 11);
    cactus(m, 292, 4, -164, 24, 3.7, [[1, 0.42, 7]], 7);
    // La bandada, parada en la lámina de agua.
    for (const [x, z, k, lado, come] of [[122, -186, 1.16, -1, false], [150, -170, 1.3, 1, false], [183, -194, 1.1, -1, true], [208, -178, 1.24, 1, false], [242, -190, 1.12, -1, true]] as const) flamenco(m, x, z, k, lado, come);
    return m;
  },
};
