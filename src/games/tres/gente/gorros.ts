/**
 * Lo que va sobre el pelo: las dos maneras de llevar la gorra, el sombrero, la boina, el chulo, el gorro de lana, la vincha y los
 * auriculares. El cero está en el centro del cráneo y todo se mide en celdas, como en el pelo que asoma debajo (`pelos.ts`).
 */
import { cuelga, type Craneo } from "./cabeza";
import { HUESO, TINTA } from "./cosas";
import { tejido } from "./dibujo";
import { alFrente, bulto, delLado, enAltura, faja, girada, guarda, LADOS, lamina, parejo, pot, raiz, suave, TAU, tope, torno, tramo, tubo, type Forma, type Silueta, type Taller } from "./malla";

/** Una copa: el casco de un gorro, desde su borde hasta arriba. */
export const copa = (borde: number, alto: number, a: number, b: number, k = 2.3): Silueta => ({
  vuelta: 0.93,
  en: (y) => { const r = (1 - tope((y - borde) / alto) ** k) ** (1 / k); return [a * r, b * r, -0.5]; },
});
/** La copa de abajo a arriba, con las filas parejas sobre la curva. */
export const deCopa = (c: Silueta, borde: number, alto: number, k = 2.3, infla: (u: number, y: number) => number = () => 0): Forma => (u, v) => {
  const y = borde + alto * Math.sin((v * Math.PI) / 2) ** (2 / k);
  return enAltura(c, u, y, infla(u, y));
};
/** Un anillo que sobresale, con los bordes redondos: una vincha, el doblez de un gorro de lana. */
export const anillo = (s: Silueta, abajo: number, arriba: number, sale: number, k = 4): Forma => faja(s, abajo, arriba, (_u, v) => sale - 2.6 * (1 - raiz(1 - Math.abs(2 * v - 1) ** (3 * k))));
/** Una visera: un plato fino que sale de la copa hacia +z. */
export const visera = (y: number): Forma => (u, v) => {
  const g = (0.5 - u) * -2.3, lejos = pot(Math.sin(Math.PI * v), 0.3), largo = 9.6 * Math.max(0, Math.cos(g * 1.28)) ** 0.55;
  const r = lejos * largo, x = Math.sin(g) * (12.6 + r * 0.42), z = Math.cos(g) * 11.8 + r * 1.12;
  // En los dos extremos, que quedan adentro de la copa, el plato se cierra.
  return [x, y - 0.075 * r * lejos - 0.015 * x * x - 0.62 * pot(Math.cos(Math.PI * v), 0.5) * Math.min(1, v / 0.05, (1 - v) / 0.05), z];
};
const ZIGZAG = ["......", "#....#", ".#..#.", "..##..", "......"];

function gorra(t: Taller, atras: boolean): void {
  const c = copa(5.6, 12.2, 14.9, 14.2), da = (f: Forma): Forma => girada(f, 0, -5, [0, 6, 0]);
  t.tinta = TINTA.gorro;
  t.superficie(da(deCopa(c, 5.6, 12.2, 2.3, (u, y) => -0.22 * Math.exp(-(((((u * 6 + 6.5) % 1) - 0.5) / 0.05) ** 2)) * suave(17, 14, y))), t.fino ? 36 : 30, 9);
  // Puesta al revés asoma por un costado, como en la lista.
  t.superficie(da(girada(visera(6.4), 1, atras ? 142 : 0)), 14, t.fino ? [0, 0.05, 0.3, 0.45, 0.5, 0.55, 0.7, 0.95, 1] : [0, 0.05, 0.5, 0.95, 1]);
  t.tinta = TINTA.gorro2;
  t.superficie(da(bulto([0, 17.8, -0.5], [1.5, 0.8, 1.5])), 8, 3);
  t.superficie(da(anillo(c, 5.2, 7, 0.4)), 30, [0, 0.08, 0.5, 0.92, 1]);
  // La ventana de atrás, por donde se ve el pelo, y la tira que ajusta. Al revés, queda en la frente.
  const ventana = (ancho: number, alto: number, y0: number, sale: number): Forma => (u, v) => {
    const X = -ancho * (1 - v) * Math.sin(TAU * u), y = y0 + alto * (1 - v) * Math.max(-0.05, Math.cos(TAU * u));
    return [X, y, alFrente(c, X, y) + sale];
  };
  const alLado = (f: Forma): Forma => da(atras ? f : girada(f, 1, 180, [0, 0, -0.5]));
  t.superficie(alLado(ventana(6.2, 5.6, 7, 0.3)), 18, [0, 0.12, 1]);
  t.tinta = TINTA.peloSombra;
  t.superficie(alLado(ventana(4.9, 4.4, 7.2, 0.5)), 16, [0, 0.12, 1]);
  if (atras) return;
  // El paño de adelante, claro, con su llama. De lejos sobresale más, porque la copa tiene menos cortes.
  const sale = t.fino ? 0.24 : 0.65;
  t.tinta = TINTA.gorro2;
  t.superficie(da(tramo(deCopa(c, 5.6, 12.2, 2.3, () => sale), -0.15, 0.15, 0.06, 0.74)), 9, 5);
  t.relieve(tejido("gorra", { "#": TINTA.tinta }), (x, y) => {
    const X = (x - 18.4) * 0.95, Y = 16 - y * 0.95;
    return girada(() => [X, Y, alFrente(c, X, Y) + sale], 0, -5, [0, 6, 0])(0, 0);
  }, 0.35);
}

/** El borde de adentro de un gorro, que se ve mirando desde abajo. */
const ruedo = (t: Taller, c: Silueta, y: number): void => t.superficie((u, v) => { const p = enAltura(c, u, y, -3 * (1 - v)); return [p[0], y + 0.5 * (1 - v), p[2]]; }, 22, 1);

/** El chulo. `giro` es hacia dónde miran las orejeras, en grados desde el frente: un poco hacia adelante, para que se vean de frente. */
function chulo(t: Taller, s: Craneo, { arriba = TINTA.gorro as number, borde = TINTA.gorro2 as number, dibujo = TINTA.tinta as number, orejas = TINTA.gorro as number, giro = 68 } = {}): void {
  const c = copa(5, 12.2, 15, 14.3, 2.05), en = (v0: number, v1: number): Forma => tramo(deCopa(c, 5, 12.2, 2.05), 0, 1, v0, v1);
  t.tinta = borde;
  t.superficie(en(0, 0.1), 30, 1);
  ruedo(t, c, 5);
  guarda(t, en(0.1, 0.42), ZIGZAG, 11, { "#": dibujo });
  // De lejos el tejido no se ve: el de frío lleva dos rayas en su lugar.
  if (giro > 90 && !t.fino) {
    t.tinta = dibujo === TINTA.tinta ? TINTA.blanco : dibujo;
    for (const v of [0.14, 0.33]) t.superficie(tramo(deCopa(c, 5, 12.2, 2.05, () => 0.35), 0, 1, v, v + 0.06), 24, 1);
  }
  t.tinta = arriba;
  t.superficie(en(0.42, 1), 26, 5);
  t.tinta = borde;
  t.superficie((u, v) => { const p = bulto([0, 0, 0], [3.9, 3.5, 3.9])(u, v), k = 1 + 0.09 * Math.sin(p[0] * 2.4) * Math.sin(p[1] * 2.6) * Math.sin(p[2] * 2.4 + 1); return [p[0] * k, 18.6 + p[1] * k, p[2] * k - 0.5]; }, 14, 8);
  for (const l of LADOS) {
    // Llevan su guarda de cuadritos, el cordón y la borla.
    const orejera = (sale: number): Forma => (u, v) => {
      const y = -7.6 + 14.6 * v, ancho = 5.2 * raiz(1 - (1 - Math.min(1, v / 0.4)) ** 2) + 0.05, g = (giro * Math.PI) / 180 + ((2 * u - 1) * ancho) / 13.6, [a, b] = s.en(Math.max(-5, y));
      return [(Math.max(12.4, a) + sale) * Math.sin(g), y, (Math.max(11.4, b) + sale) * Math.cos(g)];
    };
    t.tinta = orejas;
    t.superficie(delLado(l, lamina(orejera(2.3), orejera(0.5))), [0, 0.04, 0.115, 0.23, 0.345, 0.46, 0.5, 0.73, 0.96, 1], t.fino ? [0, 0.03, 0.08, 0.16, 0.28, 0.42, 0.7, 1] : [0, 0.1, 0.4, 1]);
    if (t.fino) t.superficie(delLado(l, tramo(orejera(2.42), 0.08, 0.92, 0.24, 0.46)), parejo(6), parejo(3), (i, j) => ((i + j) % 2 ? (orejas === borde ? arriba : borde) : orejas));
    t.huesos = cuelga;
    t.tinta = borde;
    t.superficie(tubo([[13.4 * l, -6.6, giro > 90 ? -1.4 : 5.6, 0.62], [13.4 * l, -10, giro > 90 ? 3 : 7.4, 0.62], [12.7 * l, -14, 8.6, 0.62]], 1, 0.05), 5, 4);
    t.superficie(bulto([12.7 * l, -15.6, 8.6], [1.9, 2.1, 1.9]), 9, 6);
    t.huesos = HUESO.cabeza;
  }
}

/** Cada gorro, sobre un cráneo. */
export const GORROS: Readonly<Record<string, (t: Taller, s: Craneo) => void>> = {
  gorra: (t) => gorra(t, false),
  reves: (t) => gorra(t, true),
  sombrero: (t) => {
    const da = (f: Forma): Forma => girada(f, 0, -5, [0, 6, 0]);
    t.tinta = TINTA.gorro;
    t.superficie(da(torno([[6, 14.6, 13.9], [10, 14, 13.2], [14.6, 13, 12.2], [17.4, 11.6, 10.6], [18.2, 9, 7.6], [17.2, 5, 3.4], [16.8, 0, 0]], 0.95)), 26, 10);
    t.superficie(da((u, v) => {
      const p = torno([[5.9, 13.9, 13.2], [5.7, 17, 16], [6.2, 20.6, 19], [6.9, 21.6, 19.9], [7.5, 20.6, 19], [6.9, 17, 16], [7.1, 13.9, 13.2]], 1)(u, v);
      return [p[0], p[1] + 0.0075 * Math.max(0, Math.abs(p[0]) - 10) ** 2 * 1.6 - 0.006 * Math.max(0, Math.abs(p[2]) - 12) ** 2, p[2]];
    }), 34, 8);
    t.tinta = TINTA.gorro2;
    guarda(t, da((u, v) => torno([[7, 15, 14.3], [8.4, 14.9, 14.1], [10.4, 14.4, 13.6]], 0.95)(u, v)), ["..", "#.", ".#", ".."], 22, { "#": TINTA.cosa });
  },
  boina: (t) => {
    t.tinta = TINTA.gorro2;
    t.superficie(anillo(copa(4.4, 14, 14.4, 13.6), 5, 9.4, 0.4), 30, [0, 0.03, 0.12, 0.5, 1]);
    t.tinta = TINTA.gorro;
    t.superficie(girada(bulto([1.4, 10.9, -0.8], [16.8, 5.8, 15.8], 0.86), 2, -7, [0, 9, 0]), 30, 10);
    t.superficie(tubo([[1.6, 15.8, -0.8, 0.8], [2, 17.4, -0.8, 0.75], [2.7, 18.6, -0.8, 0.6]], 1, 0.2), 6, 3);
  },
  chulo: (t, s) => chulo(t, s),
  // Los de una noche de frío (`abrigo.ts`): con las orejeras sobre las orejas, así de costado y de atrás se le ve la cara a quien monta.
  "chulo de frio": (t, s) => chulo(t, s, { orejas: TINTA.gorro2, giro: 97 }),
  "chulo de su ropa": (t, s) => chulo(t, s, { arriba: TINTA.ropa, borde: TINTA.gorro, dibujo: TINTA.blanco, orejas: TINTA.gorro, giro: 97 }),
  lana: (t) => {
    const c = copa(4.6, 13, 14.7, 14, 2.5);
    t.tinta = TINTA.gorro;
    t.superficie(deCopa(c, 4.6, 13, 2.5, (u, y) => 0.32 * Math.cos(TAU * 16 * u) * suave(17.4, 13, y)), 48, t.fino ? [0.3, 0.45, 0.6, 0.75, 0.88, 1] : [0.3, 0.55, 0.8, 1]);
    t.tinta = TINTA.gorro2;
    t.superficie(faja(c, 5, 11.4, (u, v) => (1.5 + 0.2 * Math.cos(TAU * 26 * u)) * (1 - Math.abs(2 * v - 1) ** 4) ** 0.25), t.fino ? 78 : 40, t.fino ? [0, 0.03, 0.12, 0.88, 0.97, 1] : [0, 0.12, 0.88, 1]);
  },
  vincha: (t, s) => {
    const sigue: Silueta = { vuelta: s.vuelta, en: (y) => { const [a, b] = s.en(y * 0.86); return [a + 2, b + 2, 0]; } };
    t.tinta = TINTA.gorro2;
    t.superficie(anillo(sigue, 4.8, 10, 0.7), 30, [0, 0.05, 0.12, 0.88, 0.95, 1]);
    guarda(t, faja(sigue, 5.5, 9.4, 0.8), ZIGZAG, 11, { "#": TINTA.gorro });
    t.tinta = TINTA.gorro;
    t.superficie(bulto([14.4, 7, -6.6], [2, 2.2, 2]), 9, 6);
    t.huesos = cuelga;
    for (const [y, z] of [[-1.5, -8.4], [-0.2, -5.4]] as const) t.superficie(tubo([[14, 8, -6.8, 1], [16.4, 5.4, z + 0.6, 1.4], [16.6, y, z, 1.7], [16.2, y - 2.4, z, 1.5]], 0.4, 0.06), 8, 6);
    t.huesos = HUESO.cabeza;
  },
  auriculares: (t) => {
    t.tinta = TINTA.gorro;
    t.superficie(tubo([[-15.8, -1, -0.2, 1.7], [-15.9, 5.6, -0.2, 1.8], [-11.8, 12.9, -0.2, 2], [0, 16.3, -0.2, 2.3], [11.8, 12.9, -0.2, 2], [15.9, 5.6, -0.2, 1.8], [15.8, -1, -0.2, 1.7]], 0.55, 0.03), 8, 18);
    for (const l of LADOS) {
      t.tinta = TINTA.tinta;
      t.superficie(bulto([14.4 * l, -1.4, -0.2], [2.4, 5, 4.7], 0.6), 14, 7);
      t.tinta = TINTA.gorro;
      t.superficie(bulto([16.6 * l, -1.4, -0.2], [1.9, 5.5, 5.2], 0.55), 14, 8);
      t.tinta = TINTA.gorro2;
      t.superficie(bulto([18.2 * l, -1.4, -0.2], [0.8, 3.3, 3.1], 0.5), 12, 5);
    }
  },
};
