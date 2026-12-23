/** Sucre: la ciudad blanca de techos de teja subiendo la loma, la pared de las huellas y el cuello largo del dinosaurio de al lado. */
import { bulto, pot, TAU } from "../gente/malla";
import { aro } from "../premios/molde";
import { azar, chata, Maqueta, onda, SUBE } from "./maqueta";
import { mata, tejas, ventana } from "./piezas";
import { HUELLAS } from "../../../ui/espera-viva/micro/huellas";
import type { LugarEnMaqueta } from "./lugares";

const PARED = -30;
type P4 = readonly [number, number, number, number];

/** Una huella hundida, mirada de frente y con el medio en `x, y`. `k` la agranda. */
export function huella(m: Maqueta, x: number, y: number, z: number, tres: boolean, k: number, giro: number): void {
  m.grupo(() => {
    // La de tres dedos: largos, separados y terminados en garra. La otra es un óvalo grande y liso, sin dedos sueltos.
    if (tres) for (const [a, l] of [[-40, 6.2], [0, 7.8], [40, 6.2]] as const) { const r = (a * Math.PI) / 180, en = (t: number, g: number): P4 => [Math.sin(r) * l * t, -3 + Math.cos(r) * l * t, 0, g]; m.tubo([en(0, 1.5), en(0.3, 1.35), en(0.62, 1.25), en(0.86, 0.6), en(1, 0.12)], 12, 14, 0.4, 0.02); }
    else m.bola([0, 0, 0], [4.1, 5.4, 0.7], 26, 10);
  }, x, y, z, [0, 0, giro], k);
}

function casona(m: Maqueta, x: number, y: number, z: number, w: number, h: number, s: () => number): void {
  m.de(0xffffff, { brillo: 0.45 }).bloque([x, y + h / 2 - 6, z - 8], [w / 2, h / 2 + 6, 8], 0.9, 2);
  m.de(0xf1e4dc, { brillo: 0.4 }).bloque([x, y + 1.2, z - 7.6], [w / 2 + 0.4, 1.6, 8], 0.5, 1).bloque([x, y + h - 1, z - 7.6], [w / 2 + 0.7, 0.9, 8.2], 0.5, 1);
  tejas(m, x, y + h + 0.2, z + 1.8, w + 3.4, 13, 7.5, 0xd4603f, 0xe88157, { cada: 2.4, hiladas: 3 });
  const n = Math.max(1, Math.floor((w - 3) / 9.4)), pisos = Math.max(1, Math.floor((h - 4) / 15));
  for (let p = 0; p < pisos; p++) for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * 9.4, by = y + 8.6 + p * 15.5;
    ventana(m, cx, by, z + 0.2, 4.4, 8.4, { marco: 0x9a5a40, vidrio: 0x4a4f7e, sale: 0.5 });
    // El balcón de madera, con sus barrotes.
    if (p || pisos === 1) {
      m.de(0x8a4f38).bloque([cx, by - 4.9, z + 1.6], [3.9, 0.5, 1.7], 0.35, 1).bloque([cx, by - 1.3, z + 3], [3.9, 0.36, 0.36], 0.25, 1);
      for (let b = -3; b <= 3; b++) m.bloque([cx + b * 1.2, by - 3.1, z + 3], [0.24, 1.8, 0.24], 0.12, 1);
      if (s() < 0.5) for (let b = 0; b < 4; b++) m.de(b % 2 ? 0xff5f9f : 0x4fae6c).bola([cx - 2.4 + b * 1.6, by - 4 + s() * 0.6, z + 3.5], 1.05, 8, 6);
    }
  }
}

/** El dinosaurio de cuello largo, de tamaño natural, que mira por encima de los techos. */
function dino(m: Maqueta, x: number, z: number, k: number): void {
  m.grupo(() => {
    const V = 0x4fb6a0, C = 0x8fdcc4;
    m.de(V).tubo([[-46, 7, -2, 0.8], [-34, 6, -2, 2.4], [-20, 15, 0, 6], [-6, 22, 0, 11.5], [9, 23, 0, 10.5], [18, 31, 0, 6.6], [22, 46, 0, 4.6], [21, 62, 0, 3.7], [24, 74, 0, 3.6]], 26, 56, 1, 0.06);
    for (const [a, b, c] of [[-9, 5, V], [8, 5, V], [-3, -6, 0x3f9c8a], [13, -6, 0x3f9c8a]] as const) m.de(c).tubo([[a, 18, b, 5], [a, 9, b, 4.2], [a + 0.6, 2, b, 4.4], [a + 0.6, -1, b, 4.4]], 16, 8, 1, 0.05).de(0xfff0dc).bola([a - 1.6, 0.8, b + 3.6], [1, 1, 0.7], 8, 5).bola([a + 1.4, 0.8, b + 3.9], [1, 1, 0.7], 8, 5);
    m.de(V).bola([28, 76.5, 0.6], [7.2, 4.9, 4.7], 24, 14);
    m.de(C).bola([32, 74.8, 1.2], [4.4, 3.1, 4], 18, 10);
    m.de(0x1d1430).bola([27.4, 78.4, 4.6], [1.35, 1.65, 0.8], 12, 8).bola([35.2, 76.4, 3.2], [0.45, 0.35, 0.4], 7, 5).de(0xffffff).bola([26.9, 79.1, 5.2], 0.52, 7, 5);
    m.de(0xff9aa8).bola([29.4, 74.6, 4.9], [1.3, 0.8, 0.5], 9, 5);
    m.de(0x1d1430).tubo([[31.4, 73.6, 4.6, 0.3], [33.4, 72.8, 4.5, 0.32], [35.4, 73.8, 3.8, 0.3]], 6, 8);
    // Las manchas del lomo.
    for (const [a, b, r] of [[-14, 25.6, 2.4], [-5, 31, 2.8], [5, 31, 2.4], [15, 34, 1.9], [19.4, 45, 1.5], [18.6, 57, 1.3]] as const) m.de(0x2f8f86).bola([a, b, 6.2 - a * 0.06], [r, r * 0.8, 1.4], 12, 7);
  }, x, 0, z, [0, 0, 0], k);
}

export const sucre: LugarEnMaqueta = {
  luz: {
    lejos: { cielo: [0xeaf2ff, 1.75], suelo: [0xffdcb8, 1.6], sol: [0xfff0d0, 1.9], desde: [-80, 80, 80], aire: { tono: 0xd8ecf6, de: -10, a: -110, poco: 0.1, mucho: 0.5 } },
    medio: { cielo: [0xeef4ff, 1.85], suelo: [0xffe6cc, 1.6], sol: [0xfff3de, 2], desde: [-85, 80, 95] },
  },
  lejos() {
    const m = new Maqueta(), s = azar(41);
    for (const [x, y, w, q] of [[52, 66, 52, 4], [168, 58, 44, 10], [262, 70, 60, 21]] as const) m.de(0xffffff, { brillo: 0.3 }).nube(x, y, -110, w, q);
    for (const [z, alto, tono, v, c] of [[-100, 40, 0xb79ad2, 2, 0.6], [-70, 30, 0xcf9fae, 3, 2], [-40, 20, 0xc9b070, 2, 4]] as const) m.de(tono, { brillo: 0.35 }).terreno((x, zz) => alto + onda(x, v, c) * 9 + onda(x, v + 3, c * 2) * 3 - Math.abs(zz - z) ** 1.4 * 0.16, z, z + 62, 160, 20);
    // Los eucaliptos de la loma, en hilera.
    for (let i = 0; i < 40; i++) { const x = i * 8 + s(-2, 2), y = 21 + onda(x, 2, 4) * 9 + onda(x, 5, 8) * 3; m.de(i % 3 ? 0x7fa860 : 0x94b86c, { brillo: 0.3 }).bola([x, y + 1, -36], [2.6, s(2.6, 5), 2.6], 10, 7); }
    return m;
  },
  medio() {
    const m = new Maqueta(), s = azar(31), t = (): number => s(), loma = (x: number, z: number): number => Math.max(0, -z * (0.36 + 0.12 * Math.cos(((x - 46) / 320) * TAU)));
    m.de(0x9dbb5e, { brillo: 0.3 }).terreno((x, z) => loma(x, z) + 0.8 + onda(x, 5, z * 0.1) * 0.7, -110, 20, 140, 46);
    // La ciudad blanca, de atrás hacia adelante. Donde está la pared no hay casas.
    for (const [x, z, w, h] of [[10, -88, 30, 22], [42, -92, 26, 25], [72, -90, 30, 21], [102, -86, 26, 20], [318, -84, 30, 22], [312, -58, 26, 19], [28, -60, 32, 23], [62, -62, 28, 34], [94, -58, 32, 20], [6, -30, 34, 19], [44, -32, 34, 34], [82, -30, 32, 20]] as const) casona(m, x, loma(x, z), z, w, h, t);
    dino(m, 252, -13, 1.06);
    // La pared: una losa de caliza inclinada, con sus capas y el borde roto. Los costados entran y salen con cada capa y doblan hacia atrás, así
    // se le ve el canto. Está cortada en la loma: arriba tiene pasto y árboles, y a los costados sigue el monte, con piedras y matas que trepan.
    const alto = (x: number): number => 84 + 5 * onda(x, 3, 2.2) + 2 * onda(x, 11), CAPAS = [0xe9cdb0, 0xf3dfc6, 0xe2c2a4, 0xf0d6b8, 0xe6c8ac] as const;
    const costado = (y: number, l: -1 | 1): number => (l < 0 ? 131 : 250) + l * (6 * (1 - y / 88) + 3.2 * Math.sin(y * 0.16 + l) + 1.8 * Math.sin(y * 0.41 + l * 2));
    const veta = (x: number, f: number): number => (f <= 0 ? 0 : (alto(x) * Math.min(f, 10)) / 10 + (f < 10 ? 1.1 * onda(x, 4, f) + 0.6 * onda(x, 9, f * 2) : 0));
    for (let f = 0; f < 10; f++) m.de(CAPAS[f % 5]!, { brillo: 0.35 }).forma((u, v) => {
      const cerca = (f + v) * 8.6, x0 = costado(cerca, -1) - (f % 2) * 1.4, x1 = costado(cerca, 1) + (f % 3), x = x0 + (x1 - x0) * u, y = veta(x, f) + (veta(x, f + 1) - veta(x, f)) * v;
      const canto = Math.max(0, 1 - Math.min(x - x0, x1 - x) / 5), hondo = 9 * (1 - Math.sqrt(Math.max(0, 1 - canto * canto)));
      return [x, y, PARED - y * 0.03 - hondo + 0.6 * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2))];
    }, [0, 0.004, 0.012, 0.024, 0.04, ...Array.from({ length: 86 }, (_, i) => 0.05 + (0.9 * i) / 85), 0.96, 0.976, 0.988, 0.996, 1], [0, 0.03, 0.1, 0.3, 0.7, 0.9, 0.97, 1]);
    for (const [x, r, h, z] of [[106, 40, 66, -52], [122, 30, 80, -50], [268, 36, 76, -50], [288, 34, 56, -54], [192, 68, 87, -50]] as const) m.de(0x86b552, { brillo: 0.35 }).domo([x, -2, z], [r, h, 13], (w, v) => 1 + 0.05 * Math.sin(w * 4 + x) + 0.05 * Math.sin(v * 7 + x), 0.85, 44, 20);
    for (const l of [-1, 1] as const) for (let y = 4, i = 0; y < 84; i++) {
      const g = s(3, 7.4), x = costado(y, l) + l * (g * 0.4 + s(-1, 3));
      if (s() < 0.6) mata(m, x + l * 1.5, y, PARED - 5, g, i % 2 ? 0x6fa04c : 0x7fae50, 0x93bf62, i + 20 + l, 6);
      else m.de(CAPAS[i % 5]!, { brillo: 0.35 }).forma(bulto([x, y, PARED - 5], [g * 1.05, g * 0.8, 4.6], 0.85, 0.9), 16, 10);
      y += g * s(0.9, 2.1);
    }
    // El pasto, que se asoma por el borde.
    for (let i = 0; i < 31; i++) { const x = 127 + i * 4.2; m.de(i % 3 ? 0x86b552 : 0x9cc862, { brillo: 0.35 }).bola([x, alto(x) + 0.6, PARED - 4], [3.6 + (i % 4) * 0.5, 2.2 + (i % 3) * 0.7, 4], 12, 8); }
    for (const [x, r, q] of [[146, 5, 3], [160, 6.6, 5], [218, 6, 8], [234, 7.4, 11]] as const) { m.de(0x9a6a4c).tubo([[x, alto(x), PARED - 9, 1.2], [x, alto(x) + 5, PARED - 9, 1], [x, alto(x) + 9, PARED - 9, 1]], 9, 5); mata(m, x, alto(x) + 8 + r * 0.5, PARED - 9, r, 0x5f9c48, 0x85bd5c, q, 8); }
    for (const { x, y, tres, n } of HUELLAS) {
      const z = PARED + 0.5 - (112 - y) * 0.03, sube = 120 - y + z * SUBE;
      // El barro que empujó la pata grande quedó levantado alrededor.
      if (!tres) m.de(0xf0d8bc, { brillo: 0.3 }).grupo(() => m.forma(aro([0, 0, -0.35], 4.2, 0.8, 2, 5.5), 30, 8), x, sube, z, [0, 0, 22], 1.2);
      m.de(0x9a6656, { brillo: 0.25 });
      huella(m, x, sube, z, tres, 1.2, tres ? (n % 2 ? -26 : -34) : 22);
    }
    // Las piedras del pie y las matas.
    for (let i = 0; i < 18; i++) { const x = 122 + i * 7.8; m.de(i % 2 ? 0xdcb68c : 0xc79c78, { brillo: 0.3 }).forma(chata(bulto([x, 0.6, PARED + 6 + s(0, 5)], [s(3, 5.4), s(2.6, 5), 3.6], 0.8, 0.9), 0), 14, 8); }
    for (let i = 0; i < 22; i++) { const x = i * 14.5 + s(-4, 4), z = s(-12, 2); mata(m, x, loma(x, z) + 2, z, s(3, 5), 0x6fa04c, 0x93bf62, i + 2, 5); }
    return m;
  },
};
