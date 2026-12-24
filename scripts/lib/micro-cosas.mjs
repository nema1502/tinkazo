/**
 * Lo que va con el micro y no es de chapa: los bultos del techo, moldeados con el taller de los premios (`src/games/tres/premios/molde.ts`),
 * y la llama que maneja, que es la lanuda de la carrera. Los pinta `pintor-de-vinilo.mjs`, el mismo de
 * los premios: al lado de uno son de la misma caja. Los bultos no tienen carita, así ninguno parece un premio.
 */
import { C, corazon, corrido, elipse, estrella, aro, Molde, tarjeta } from "../../src/games/tres/premios/molde.ts";
import { hash } from "../../src/games/tres/ids.ts";

/** Una valija de las de antes, con sus correas, su manija y las pegatinas de los viajes. */
function valija(m) {
  m.de(C.naranja).caja([0, 11, 0], [15, 11, 6.2], 0.28, 30, 14);
  m.de(C.crema).caja([0, 11, 0], [15.35, 0.75, 6.55], 0.3, 30, 6);
  m.de(C.cacao);
  for (const x of [-8.6, 8.6]) m.caja([x, 11, 0], [1.35, 11.5, 6.8], 0.3, 16, 14);
  m.forma(aro([0, 22.6, 0], 3.7, 0.95, 2, 2.5), 18, 8);
  m.de(C.oro);
  for (const x of [-8.6, 8.6]) m.calco(corrido(tarjeta(1.9, 1.5, 0.6), x, 14.6), 0.6, 16, 2, 0.12);
  m.de(C.mentaClaro).calco(corrido(elipse(3), -2.2, 5.6), 0.35, 20, 2, 0.12);
  m.de(C.blanco).calco(corrido(estrella(2), -2.2, 5.6), 0.3, 24, 2, 0.16);
  m.de(C.rosaClaro).calco(corrido(corazon(2.2), 3.6, 16.6), 0.45, 20, 2, 0.12);
}

/** Un atado de aguayo: la tela a rayas, con su labor de rombos y el nudo arriba. */
function atado(m) {
  m.de(C.rosa).caja([0, 8.6, 0], [15, 8.6, 9.5], 0.8, 30, 16, 0.9);
  const raya = (y, color, r) => m.de(color).raya(Array.from({ length: 13 }, (_, i) => { const x = -13.4 + (26.8 * i) / 12; return [x * (1 - 0.0024 * (y - 8) ** 2), y + 1.4 * (1 - (x / 14) ** 2) * ((y - 8) / 8)]; }), r, 26, 6, -r * 0.35);
  raya(2.7, C.menta, 0.95);
  raya(4.9, C.crema, 0.7);
  raya(12.2, C.crema, 0.7);
  raya(14.1, C.naranja, 0.95);
  for (let i = -2; i <= 2; i++) m.de(i % 2 ? C.oro : C.crema).calco(corrido((u) => { const t = u * 4, k = Math.floor(t), f = t - k, p = [[2.3, 0], [0, 2.5], [-2.3, 0], [0, -2.5], [2.3, 0]]; return [p[k][0] + (p[Math.min(4, k + 1)][0] - p[k][0]) * f, p[k][1] + (p[Math.min(4, k + 1)][1] - p[k][1]) * f]; }, i * 5, 8.6), 0.5, 20, 2, 0.12);
  m.de(C.violeta);
  for (const l of [-1, 1]) m.grupo(() => m.bola([0, 4.2, 0], [2.7, 4.9, 1.8], 16, 10), l * 1.4, 17, 0, [0, 0, -l * 52]);
  m.de(C.lila).bola([0, 17.7, 0.8], [2.7, 2.3, 2.6], 16, 10);
}

/** Una caja de cartón con su cinta y su cordel. */
function carton(m) {
  m.de(C.miel).caja([0, 9.5, 0], [13, 9.5, 8.5], 0.16, 32, 16);
  m.de(C.crema).caja([0, 9.5, 0], [2.5, 9.75, 8.75], 0.16, 20, 16);
  m.de(C.menta).caja([0, 6, 0], [13.45, 0.75, 8.95], 0.2, 32, 6);
  m.caja([-7.4, 9.5, 0], [0.75, 9.95, 8.95], 0.2, 14, 16);
  m.bola([-7.4, 6, 9], [1.7, 1.5, 1], 12, 8);
  m.de(C.rosa).calco(corrido(corazon(3.1), 7.4, 12.6), 0.6, 24, 2, 0.14);
}

export const BULTOS = [valija, atado, carton].map((hace) => () => { const m = new Molde(); hace(m); return m; });

/**
 * La llama que maneja, de cerca: con las medidas y los colores de la llama de la carrera, la lana hecha de rulos, el collar, los pompones en
 * las orejas y la cara tierna. Mira al camino y un poco a quien mira.
 */
export function llamaAlVolante() {
  const m = new Molde(), LANA = 0xfff0d8;
  /** Rulos parejos sobre un huevo: bolitas blandas, cada una con su tono. */
  const rulos = (c, r, cuantos, radio, va) => {
    for (let i = 0; i < cuantos; i++) {
      const y = 1 - (2 * (i + 0.5)) / cuantos, a = i * 2.39996, q = Math.sqrt(1 - y * y), p = [c[0] + r[0] * q * Math.cos(a), c[1] + r[1] * y, c[2] + r[2] * q * Math.sin(a)];
      if (!va(...p)) continue;
      const k = radio * (0.85 + 0.35 * hash(i, 7));
      m.de([0xfff3df, 0xffeed4, 0xfbe6c8][i % 3]).bola(p, [k, k * 0.95, k], 10, 7);
    }
  };
  // El cuello, que sube apenas inclinado hacia adelante.
  const cuello = [[-2, -4, 9], [-0.8, 2, 8.4], [0.4, 8, 7.8], [1.6, 14, 7.2], [2.8, 20, 6.8]];
  m.de(LANA).tubo(cuello.map(([x, y, r]) => [x, y, 0, r]), 20, 14, 1, 0.6);
  cuello.slice(1).forEach(([x, y, r], k) => rulos([x, y - 2, 0], [r * 0.93, 6, r * 0.93], 70, 2.4, (_a, b) => Math.abs(b - y + 2) < 4.2 && (k > 0 || b > 5.5)));
  m.de(0xe93d9c).torno([[1.2, 9.7], [1.4, 10.3], [4.6, 10], [4.8, 9.3]], 28, 6).de(0x1fae7c).torno([[-0.6, 9.9], [-0.4, 10.4], [1, 10.4], [1.2, 9.8]], 28, 6);
  [0xff7a2a, 0xf0388f, 0x4db8e8, 0x7a4ce0, 0xff7a2a, 0x1fae7c, 0xf0388f].forEach((color, i) => {
    const a = -0.5 + i * 0.44, x = 10.6 * Math.cos(a), z = 10.6 * Math.sin(a);
    m.de(0xfff3df).bola([x, -0.8, z], 1).de(color).grupo(() => m.torno([[-5, 0.2], [-4.8, 1.9], [-2, 1.2], [0, 0.4]], 10, 6), x, -0.9, z);
  });
  // La cabeza, girada hacia quien mira.
  m.grupo(() => {
    m.de(LANA).bola([2.4, 4.6, 0], [9, 7.6, 7], 26, 16);
    const desde = m.dat.length;
    m.de(LANA).bola([11.2, 2.2, 0], [6.9, 4.7, 4.6], 30, 18);
    // El hocico se oscurece de a poco hacia la nariz.
    for (let i = desde; i < m.dat.length; i += 4) {
      const x = m.pos[(i / 4) * 3], k = Math.round(7 * Math.max(0, Math.min(1, (x - 7.5) / 9))) / 7;
      m.dat[i + 3] = m.de([[0xff, 0xb0], [0xf0, 0x86], [0xd8, 0x62]].reduce((h, [a, b]) => h * 256 + Math.round(a + (b - a) * k), 0)).tinta;
    }
    rulos([1.6, 5.6, 0], [8.4, 7.8, 7.4], 150, 2.4, (x, y, z) => x < -0.5 || (y > 10.2 && x < 6.5 && Math.abs(z) < 6));
    for (const l of [1, -1]) {
      m.de(0x140d1c).bola([6.6, 6.7, l * 5.7], [2.75, 3.2, 1.9], 18, 12);
      m.de(0xffffff).bola([7.7, 8.1, l * 7.2], [0.95, 1.05, 0.6], 10, 7).bola([6, 5.2, l * 7.4], [0.45, 0.45, 0.35], 8, 6);
      m.de(0xff9d96).bola([8.6, 2.3, l * 4.3], [1.6, 1, 0.6], 12, 7);
    }
    m.de(0x3a1f22).bola([17, 4.3, 0], [1.6, 1.3, 2.1], 16, 10);
    const boca = (t) => { const z = 3.3 * t, y = 0.55 + 0.9 * t * t, k = Math.sqrt(Math.max(0, 1 - ((y - 2.2) / 4.7) ** 2 - (z / 4.6) ** 2)); return [11.2 + 6.9 * k + 0.05, y, z, 0.32]; };
    m.tubo([-1, -0.7, -0.35, 0, 0.35, 0.7, 1].map(boca), 6, 14).tubo([[17.7, 3.6, 0, 0.3], [18, 2, 0, 0.3], [17.75, 0.6, 0, 0.3]], 6, 8);
    // Las orejas, con su pompón.
    for (const l of [1, -1]) m.grupo(() => {
      m.de(LANA).tubo([[0, -1.5, 0, 1.9], [-0.6, 3.5, 0, 2.9], [-0.7, 8, 0, 2.3], [0.6, 12.4, 0, 0.7]], 12, 12, 0.7);
      m.de(0xf2a3a0).tubo([[1.6, 1, 0, 0.9], [1.7, 4.4, 0, 1.5], [1.3, 8.4, 0, 0.8]], 8, 8, 0.8);
      m.de(0xe93d9c).bola([-0.6, 8.2, 0], 3.3, 14, 9);
      for (let i = 0; i < 30; i++) { const y = 1 - (2 * (i + 0.5)) / 30, q = Math.sqrt(1 - y * y), a = i * 2.39996; m.de(i % 2 ? 0xf2489f : 0xe02f8c).bola([-0.6 + 3.1 * q * Math.cos(a), 8.2 + 3.1 * y, 3.1 * q * Math.sin(a)], 1.25, 8, 6); }
    }, -0.6, 10.6, l * 3.6, [l * 16, 0, 4]);
  }, 3, 22, 0, [0, -26, 0]);
  return m;
}
