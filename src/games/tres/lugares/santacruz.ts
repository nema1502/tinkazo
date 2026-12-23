/** Santa Cruz: el atardecer sobre el monte, la galería de teja, los motacús y los toborochis panzones en flor, con su perezoso colgado. */
import { TAU, type P3 } from "../gente/malla";
import { azar, Maqueta, onda } from "./maqueta";
import { mata, palmera, PRENDIDA, tejas } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

const FLOR = [0xff8cc8, 0xff6fb6, 0xffa9d6, 0xf552a4] as const;

/** Un toborochi: la panza de botella con sus púas, las ramas gruesas y la copa redonda, toda de flores. Devuelve de dónde cuelga una rama. */
export function toborochi(m: Maqueta, x: number, z: number, e: number, semilla: number): P3 {
  const s = azar(semilla), PERFIL = [[-1, 12.5], [2, 10.4], [7, 9.6], [14, 11.2], [21, 11.6], [28, 9.6], [35, 6.6], [42, 4.7], [49, 4]] as const;
  const radio = (y: number): number => { let i = 0; while (i < PERFIL.length - 2 && y > PERFIL[i + 1]![0]) i++; const [a, b] = PERFIL[i]!, [c, d] = PERFIL[i + 1]!, t = Math.max(0, Math.min(1, (y - a) / (c - a))); return b + (d - b) * t * t * (3 - 2 * t); };
  m.de(0x8fb27e, { brillo: 0.6 }).forma((u, v) => { const a = TAU * u, y = -1 + 50 * v, r = radio(y) * (1 + (0.1 * Math.max(0, 1 - y / 9)) * Math.sin(a * 5 + semilla)); return [x + e * r * Math.sin(a), e * y, z + e * r * Math.cos(a)]; }, 40, 30);
  // Las púas, gordas y cortas.
  m.de(0xe9f0cf, { brillo: 0.8 });
  for (let f = 0; f < 10; f++) for (let k = -3; k <= 3; k++) { const y = 5 + f * 3.7, a = k * 0.43 + (f & 1) * 0.21, r = radio(y); m.bola([x + e * r * Math.sin(a), e * y, z + e * r * Math.cos(a)], [e * 0.62, e * 0.62, e * 0.95], 7, 5); }
  const cy = 66 * e, puntas: P3[] = [];
  m.de(0x7fa371, { brillo: 0.6 });
  for (const [dx, dy, g] of [[-19, 60, 2.4], [18, 62, 2.4], [-8, 70, 2.6], [8, 72, 2.4], [1, 66, 2.8]] as const) {
    m.tubo([[x, 44 * e, z, 3.6 * e], [x + dx * 0.35 * e, 51 * e, z + 1, 3 * e], [x + dx * 0.8 * e, (dy - 5) * e, z + 1, g * e], [x + dx * e, dy * e, z, g * 0.7 * e]], 12, 10);
    puntas.push([x + dx * e, dy * e, z]);
  }
  // La copa: una masa de bolas y, encima, las flores de cinco pétalos que miran para todos lados.
  const bolas: [number, number, number, number][] = [];
  for (let i = 0; i < 62; i++) { const a = i * 2.39996, q = Math.sqrt((i + 0.5) / 62), r = s(4.6, 6.4) * (1.1 - 0.35 * q); bolas.push([x + e * 25.5 * q * Math.cos(a), cy + e * (13.5 * q * Math.sin(a) + 3 * (1 - q)), z + e * (12 * (1 - q * q) + s(-3, 3)), r * e]); }
  for (const [i, [a, b, c, r]] of bolas.entries()) { const alto = (b - cy) / (16 * e); m.de(alto > 0.35 ? FLOR[2] : alto > -0.3 ? FLOR[i % 2]! : FLOR[3], { brillo: 0.3 }).bola([a, b, c], [r * 1.08, r * 0.94, r], 16, 10); }
  for (let i = 0; i < 420; i++) {
    const [a, b, c, r] = bolas[Math.floor(s(0, 62))]!, g = s(-1.25, 1.25), h = s(-0.5, 1.25), n: P3 = [Math.sin(g) * Math.cos(h), Math.sin(h), Math.cos(g) * Math.cos(h)], q = e * s(0.7, 1.05), o: P3 = [a + n[0] * r * 1.03, b + n[1] * r * 0.95, c + n[2] * r];
    // Que no quede enterrada en la bola de al lado.
    if (bolas.some(([p, t, w, v]) => Math.hypot(o[0] - p, o[1] - t, o[2] - w) < v * 0.93)) continue;
    m.grupo(() => { m.de([0xffd3ea, 0xffb8de, 0xfff0f6][i % 3]!, { brillo: 0.6 }); for (let k = 0; k < 5; k++) { const w = (TAU * k) / 5; m.bola([Math.sin(w) * 0.95, Math.cos(w) * 0.95, 0], [0.82, 0.82, 0.42], 7, 4); } m.de(0xff5fae).bola([0, 0, 0.35], 0.45, 6, 4); }, ...o, [(-h * 180) / Math.PI, (g * 180) / Math.PI, s(0, 72)], q);
  }
  return puntas[0]!;
}

/** Un perezoso colgado de una rama, que mira tranquilo. */
function perezoso(m: Maqueta, x: number, y: number, z: number, k: number): void {
  m.grupo(() => {
    const P = 0xb08a6c, O = 0x8f6c54;
    m.de(0x7fa371, { brillo: 0.6 }).tubo([[-13, 1.2, 0, 1.5], [0, 0, 0, 1.6], [13, 1.4, 0, 1.4]], 10, 8);
    m.de(P, { brillo: 0.35 }).bola([0, -7.4, 1], [6.4, 4.6, 4.2], 20, 12);
    for (const [a, b] of [[-5.2, -6.6], [-2.6, -3.4], [3, 3.4], [5.4, 7]] as const) m.de(O, { brillo: 0.35 }).tubo([[a, -6, 2, 1.7], [b, -2.6, 2.6, 1.35], [b, 0.9, 1.8, 1.2]], 10, 8).de(0xfff0dc).tubo([[b, 0.9, 2.3, 0.9], [b, 2, 0.6, 0.5]], 7, 5);
    m.de(P, { brillo: 0.35 }).bola([-6.8, -9.8, 3.4], [4, 3.6, 3.3], 18, 11);
    m.de(0xf1dcc0, { brillo: 0.4 }).bola([-7, -10, 5], [2.9, 2.5, 2], 16, 9);
    for (const l of [-1, 1]) m.de(0x6b4a3c).bola([-7 + l * 1.45, -9.7, 6.5], [0.95, 0.62, 0.5], 9, 6).de(0x1d1430).bola([-7 + l * 1.25, -9.6, 6.95], 0.36, 7, 5);
    m.de(0x3a2230).bola([-7, -10.7, 7], [0.62, 0.42, 0.4], 8, 5);
  }, x, y, z, [0, 0, 0], k);
}

/** La galería: pilares de madera, puertas con luz y un techo largo de teja. */
function galeria(m: Maqueta, x: number, z: number, w: number): void {
  const h = 31, paso = 18;
  m.de(0xfbe6c4, { brillo: 0.4 }).bloque([x, h / 2, z - 14], [w / 2, h / 2, 4], 0.6, 1);
  m.de(0xb9694a, { brillo: 0.4 }).bloque([x, 0.8, z - 5], [w / 2 + 2, 1.4, 8], 0.7, 2);
  for (let a = x - w / 2 + 9; a < x + w / 2 - 4; a += paso) {
    m.de(0x7a4634).bloque([a, 13, z - 9.6], [5, 12.4, 0.7], 0.5, 1).de(PRENDIDA, { prende: 0.9 }).bloque([a, 13.4, z - 9.1], [3.9, 11, 0.5], 0.3, 1).de(0x7a4634).bloque([a, 13.4, z - 8.8], [0.5, 11, 0.5], 0.2, 1).bloque([a, 17, z - 8.8], [3.9, 0.45, 0.5], 0.2, 1);
    m.de(0xfff0dc).tubo([[a - 5.4, 26, z - 9.4, 0.7], [a, 27.4, z - 9.4, 0.7], [a + 5.4, 26, z - 9.4, 0.7]], 7, 6);
  }
  for (let a = x - w / 2; a <= x + w / 2 + 0.1; a += paso) {
    m.de(0x8a5238, { brillo: 0.7 }).tubo([[a, 0, z, 1.7], [a, 3, z, 1.35], [a, 25, z, 1.3], [a, h - 2, z, 1.6]], 12, 9, 1, 0.02);
    for (const l of [-1, 1]) m.tubo([[a, 23, z, 0.8], [a + l * 2.6, 26, z, 0.8], [a + l * 3.6, 29.4, z, 0.8]], 8, 6);
  }
  m.de(0x8a5238).bloque([x, h - 1, z], [w / 2 + 2.6, 1.2, 1.4], 0.6, 1);
  tejas(m, x, h + 0.4, z + 3.4, w + 9, 17, 12.5, 0xd9674a, 0xec8562, { cada: 3.1, hiladas: 5 });
  // Las macetas de la entrada.
  for (let a = x - w / 2 + 9 + paso / 2; a < x + w / 2 - 9; a += paso) { m.de(0xc4573c).tubo([[a, 0, z + 4, 1.9], [a, 2, z + 4, 2.2], [a, 3.8, z + 4, 2.7]], 14, 6, 1, 0.05); mata(m, a, 5.6, z + 4, 3, 0x3f9a5c, 0x5cbf74, 3); }
}

export const santacruz: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xffc6d0, 1.6], suelo: [0xff9a78, 1.6], sol: [0xffdcae, 1.5], desde: [-60, 60, 100], aire: { tono: 0xff9c84, de: 10, a: -80, poco: 0.08, mucho: 0.42 } },
    medio: { cielo: [0xffdcd6, 1.55], suelo: [0xf0a08c, 1.4], sol: [0xffe0b4, 2.1], desde: [-80, 80, 105], halo: { ancho: 2.4, cuanto: 0.35 } },
  },
  lejos() {
    const m = new Maqueta(), s = azar(11);
    m.de(0xffe9bc, { prende: 0.75, brillo: 0 }).bola([200, 34, -110], [22, 22, 4], 40, 20);
    for (const [x, y, w, q] of [[46, 52, 56, 3], [262, 42, 48, 9], [142, 62, 40, 15]] as const) m.de(0xffb0b4, { brillo: 0.3 }).nube(x, y, -90, w, q);
    // El monte: copas y más copas, cada fila más abajo.
    for (const [z, alto, tono, r] of [[-70, 32, 0x9a5a9c, 9], [-48, 24, 0x82508e, 10], [-26, 14, 0x6c4a80, 11]] as const) for (let x = 0; x < 320; x += r * 0.92) m.de(tono, { brillo: 0.35 }).bola([x + s(-2, 2), alto + onda(x, 2, z) * 5 + s(-2, 3), z], [r * s(0.8, 1.15), r * s(0.75, 1.05), r], 14, 9);
    m.de(0x6c4a80, { brillo: 0.2 }).terreno((x, z) => 30 + onda(x, 2, -70) * 4 - (z + 72) * 0.28, -72, 40, 64, 6);
    for (const [x, h] of [[34, 68], [57, 56], [132, 62], [262, 70], [286, 58]] as const) palmera(m, x, -52, h, 0.62, x, { hojas: [0x7a5a98, 0x6c4f8c, 0x8a68a6], cocos: false });
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(5);
    // El pasto, en lomas suaves, con el sendero de ladrillo adelante.
    m.de(0x5fae5c, { brillo: 0.35 }).terreno((x, z) => 1.4 + onda(x, 3, 1) * 1.3 + onda(x, 5, z * 0.05) * 0.8 + Math.max(0, -z - 60) * 0.12, -96, 20, 160, 20);
    galeria(m, 187, -40, 72);
    for (const [x, z, r, q] of [[8, -74, 11, 3], [30, -80, 13, 8], [62, -78, 12, 4], [118, -80, 13, 6], [138, -76, 10, 9], [238, -80, 12, 2], [282, -80, 13, 7], [306, -76, 11, 5]] as const) mata(m, x, 7, z, r, 0x3b8f58, 0x57b06c, q, 9);
    palmera(m, 34, -58, 78, 1.08, 3);
    palmera(m, 141, -66, 86, 1.05, 8);
    palmera(m, 296, -58, 80, 1.1, 14);
    const [a, b, c] = toborochi(m, 92, -34, 1.24, 5);
    toborochi(m, 253, -42, 1.06, 17);
    perezoso(m, a + 1, b - 9, c + 9, 0.92);
    // Matas y flores adelante.
    for (let i = 0; i < 26; i++) { const x = i * 12.3 + s(-3, 3), z = s(-6, 4); if (i % 3) mata(m, x, 2.4, z, s(3, 4.6), 0x3f9a5c, 0x6cc47c, i + 1, 5); else for (let k = 0; k < 4; k++) m.de([0xff6fb0, 0xff8b3d, 0xa48cff][i % 2 + (k & 1)]!).bola([x + s(-4, 4), 3 + s(0, 2.4), z + 3 + s(0, 2)], s(0.9, 1.4), 9, 6); }
    return m;
  },
};
