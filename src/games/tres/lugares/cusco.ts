/** Cusco: los andenes verdes con sus muros de piedra, las casas de balcones azules sobre la piedra vieja y, arriba de todo, la vía del tren. */
import { azar, Maqueta, onda, SUBE } from "./maqueta";
import { farol, mata, nevado, tejas, ventana, PRENDIDA } from "./piezas";
import type { LugarEnMaqueta } from "./lugares";

const PIEDRA = [0xb3a0ac, 0xa08e9e, 0xc2b0b6, 0x93829a] as const;
/** La fila de la tira por donde va la vía. */
const VIA = 43;

/** Un muro de piedras gordas, que encajan unas con otras, cada hilada más baja que la de abajo. */
function muro(m: Maqueta, x0: number, x1: number, y0: number, y1: number, z: number, s: (a?: number, b?: number) => number, alto = 4.6): void {
  for (let y = y0, f = 0; y < y1 - 0.8; f++) {
    const h = Math.min(alto * Math.max(0.6, 1 - f * 0.06), y1 - y);
    for (let x = x0 - (f % 2 ? 3 : 0); x < x1 - 0.5; ) {
      const w = s(5.4, 9.6), a = Math.max(x0, x), b = Math.min(x1, x + w);
      if (b - a > 1.4) m.de(PIEDRA[Math.floor(s(0, 4))]!, { brillo: 0.3 }).bloque([(a + b) / 2, y + h / 2, z - 2], [(b - a) / 2 - 0.12, h / 2 - 0.1, 2.4 + s(-0.3, 0.3)], 1, 2);
      x += w;
    }
    y += h;
  }
}

/** Una casa de dos pisos: abajo piedra vieja con su puerta y sus ventanas chicas, y arriba la pared clara con los balcones azules, que es lo que asoma por encima de los micros. */
function casa(m: Maqueta, x: number, z: number, w: number, h: number, s: (a?: number, b?: number) => number): void {
  const piedra = h - 18;
  m.de(0xfdf1dc, { brillo: 0.4 }).bloque([x, h / 2, z - 8], [w / 2, h / 2, 7.4], 0.8, 2);
  muro(m, x - w / 2 - 0.4, x + w / 2 + 0.4, 0, piedra, z, s);
  tejas(m, x, h, z + 2.2, w + 4, 13, 8.5, 0xc9573c, 0xdf7a55, { cada: 2.6, hiladas: 3 });
  const n = Math.max(1, Math.floor((w - 2) / 14));
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * 14, y = piedra + 9.4;
    // El balcón azul, tallado y cerrado abajo.
    m.de(0x2f74d8).bloque([cx, y - 5, z + 1.8], [5.4, 2.4, 2], 0.7, 2).bloque([cx, y + 5.4, z + 1.6], [5.6, 0.7, 1.9], 0.5, 1);
    for (const l of [-1, 1]) m.bloque([cx + l * 4.8, y, z + 2.6], [0.55, 5.2, 0.55], 0.3, 1);
    m.de(0x6aa6f4).bloque([cx, y - 2.5, z + 2.2], [5.8, 0.5, 2.1], 0.35, 1);
    for (let b = -2; b <= 2; b++) m.bloque([cx + b * 2, y - 5, z + 3.8], [0.5, 1.6, 0.4], 0.25, 1);
    ventana(m, cx, y + 1.3, z - 0.3, 6.6, 6.6, { luz: s() < 0.72 ? 0.95 : 0, marco: 0x1f4f9c, sale: 0.5 });
    if (s() < 0.6) for (let b = 0; b < 4; b++) m.de(b % 2 ? 0xff5f8f : 0x4fae6c).bola([cx - 3.6 + b * 2.4, y - 1.4, z + 3.8], 1.2, 9, 6);
  }
  // En la piedra, las ventanitas de abajo, más angostas arriba, y la puerta.
  for (const l of [-1, 1]) m.de(0xdccbd0, { brillo: 0.3 }).bloque([x + l * w * 0.3, 22, z + 0.4], [3.4, 5, 0.8], 0.6, 1).de(PRENDIDA, { prende: 0.7 }).bloque([x + l * w * 0.3, 22, z + 0.9], [2.2, 3.7, 0.5], 0.4, 1);
  m.de(0xdccbd0, { brillo: 0.3 }).bloque([x, 4.4, z + 0.4], [4, 4.8, 0.8], 0.6, 1).de(0x2f74d8).bloque([x, 4, z + 0.9], [2.9, 4, 0.6], 0.4, 1).de(PRENDIDA, { prende: 0.8 }).bloque([x, 6, z + 1.3], [1.8, 0.8, 0.4], 0.3, 1);
}

export const cusco: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xd9c4ff, 1.5], suelo: [0xff9f8a, 1.5], sol: [0xffc49c, 2.3], desde: [-105, 60, 60], blando: 0.05, aire: { tono: 0xf0a0b4, de: -10, a: -110, poco: 0.08, mucho: 0.26 } },
    medio: { cielo: [0xdcd0ff, 1.5], suelo: [0xe89a9a, 1.3], sol: [0xffd6ac, 2.1], desde: [-90, 80, 85], halo: { ancho: 2.4, cuanto: 0.35 } },
  },
  lejos() {
    const m = new Maqueta();
    for (const [x, y, w, q] of [[104, 62, 44, 4], [236, 68, 50, 12]] as const) m.de(0xffb8b4, { brillo: 0.3 }).nube(x, y, -110, w, q);
    for (const [x, w, h, n, q, z] of [[34, 136, 64, 0, 5, -104], [98, 116, 54, 0, 31, -98], [152, 140, 74, 0, 11, -108], [204, 110, 62, 0, 23, -100], [254, 120, 55, 0, 41, -98], [302, 136, 70, 0, 17, -106]] as const) nevado(m, x, z, w, h, 0x7f6cc4, 0xfff4f2, n, q);
    for (const [x, w, h, q, z] of [[6, 110, 42, 8, -62], [70, 96, 34, 14, -64], [126, 110, 40, 20, -62], [196, 116, 42, 26, -60], [262, 104, 36, 37, -62]] as const) nevado(m, x, z, w, h, 0x9c6fb0, 0, 0, q);
    m.de(0x7f7a8c, { brillo: 0.3 }).terreno((x, z) => 26 + onda(x, 3, 2) * 4 - (z + 40) * 0.2, -42, 30, 90, 6);
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(7);
    // La vía, sobre su terraplén.
    const z = -112, y = 120 - VIA + z * SUBE;
    m.de(0x8d7c92, { brillo: 0.2 }).terreno((x, zz) => y - 2.4 - Math.max(0, zz - z - 7) * 0.7, z - 6, z + 40, 40, 8);
    for (let x = 1; x < 320; x += 5) m.de(0x9a6a50, { brillo: 0.4 }).bloque([x + 1.5, y - 1.6, z], [1.1, 0.8, 5.4], 0.4, 1);
    for (const d of [-3, 3]) m.de(0xd9dcf0, { brillo: 1.4 }).tubo([[0, y - 0.4, z + d, 0.55], [160, y - 0.4, z + d, 0.55], [320, y - 0.4, z + d, 0.55]], 8, 4, 1, 0.0001);
    // Los andenes: cada uno con su muro, su pasto y sus surcos.
    const HONDO = 13, BAJA = 6;
    for (let f = 0; f < 5; f++) {
      const zf = z + 22 + f * HONDO, top = y - 4.6 - f * BAJA, borde = (x: number): number => zf + 3.4 * onda(x, 2, f * 0.7) + 1.6 * onda(x, 5, f);
      for (let x = (f % 2) * 3, desde = x; x < desde + 320 - 0.5; ) { const w = Math.min(s(5.4, 9.4), desde + 320 - x), cx = x + w / 2; if (w > 1.2) m.de(PIEDRA[Math.floor(s(0, 4))]!, { brillo: 0.25 }).bloque([cx, top - 3.2, borde(cx) - 2], [w / 2 - 0.1, 3, 2.4], 1, 2); x += w; }
      m.de(f % 2 ? 0x86d46c : 0x6fc45c, { brillo: 0.35 }).forma((u, v) => { const x = 320 * u, q = 1 - v; return [x, top - 1 + 1.6 * Math.min(1, (1 - q) * 9, q * 30) ** 0.5, borde(x) + 0.7 - (HONDO + 5) * v]; }, 120, [0, 0.01, 0.03, 0.06, 0.12, 0.3, 0.6, 1]);
      // Los surcos con lo sembrado, en hileras.
      for (let x = 5 + f * 4; x < 316; x += 6.4) if (Math.sin(x * 0.045 + f * 1.7) > -0.1) m.de([0x4fa552, 0xa6dc7c, 0xf0a860, 0xe07a94][Math.floor(x / 42 + f) % 4]!, { brillo: 0.4 }).bola([x, top + 1.5, borde(x) - 6 - (f % 3) * 2], [1.9, 1.9, 1.7], 10, 7);
    }
    // Atrás de las casas, el muro que sostiene todo.
    muro(m, 0, 320, 0, 17, -33, s);
    for (const [x, zc, w, h] of [[24, -16, 44, 56], [80, -13, 31, 53], [122, -18, 45, 58], [178, -13, 32, 54], [226, -17, 44, 57], [282, -14, 34, 54]] as const) casa(m, x, zc, w, h, s);
    for (const x of [55, 101, 155, 200, 254]) { farol(m, x, 0, -6, 21, 0x3a2f5c, { prende: 1.5 }); mata(m, x + 5, 3, -14, 4.6, 0x4f9a58, 0x74bf6c, x, 6); }
    m.de(0xa594a4, { brillo: 0.3 }).terreno((_, zz) => (zz < -36 ? 0.9 : 0.3), -92, 8, 8, 25);
    return m;
  },
};
