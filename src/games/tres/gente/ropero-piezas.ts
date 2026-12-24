/**
 * Las piezas que se suman en el vestidor (#849): la barba y el bigote, otros peinados y lentes, la ropa de todos los días y la colección de
 * Stellar. Bajan aparte, recién cuando alguien de la lista lleva una (`traerLasDe`, en `a-medida.ts`). Van con el mismo vinilo y las mismas
 * medidas que las demás, y no le tocan a nadie por su nombre: solo a quien las elige.
 */
import type { Muneco } from "./a-medida";
import { CENTRO, cuelga, type Craneo } from "./cabeza";
import { HUESO, TINTA } from "./cosas";
import { aLosCostados, cano, delBrazo, HOMBRO, INGLE, moldearBrazos, parche, TRONCO } from "./cuerpo";
import { anillo, copa, deCopa, visera } from "./gorros";
import { alFrente, bulto, curva, delLado, enAltura, faja, girada, LADOS, parejo, pot, raiz, suave, TAU, tope, torno, tramo, tubo, type Forma, type P3, type Taller } from "./malla";
import { casco, CORTO, type Bola } from "./pelos";
import { cuello, lisa, pega } from "./ropa";
import { BORDE, CARA, coser, enSuSitio, FONDO, type Logos, type Sitio } from "./ropero-logos";

export { hayLogos, traerLogos } from "./ropero-logos";

/* ---------------------------------------------------------------- la barba y el bigote */

/** Hasta dónde sube la barba, por su giro desde el frente: deja libre la boca, pasa por el cachete y termina en la patilla, delante de la oreja. */
const LINEA: readonly (readonly [grados: number, corta: number, completa: number])[] = [[0, -10.5, -10.3], [14, -10.4, -10], [21, -9.7, -8.9], [29, -8.3, -6.7], [42, -7.4, -5.3], [58, -5.9, -3.9], [70, -3, -1.4], [79, 1.6, 2], [90, 3.4, 3.4], [102, 2, 2]];
const linea = (g: number, k: 1 | 2): number => {
  let i = 0;
  while (i < LINEA.length - 2 && g > LINEA[i + 1]![0]) i++;
  const a = LINEA[i]!, b = LINEA[i + 1]!;
  return a[k] + (b[k] - a[k]) * suave(a[0], b[0], g);
};
/** Una barba: la cáscara que va del cuello a esa línea, y de una patilla a la otra. */
const barbada = (t: Taller, s: Craneo, completa: boolean): Forma => (u, v) => {
  const g = (2 * u - 1) * (100 - 34 * suave(0.75, 0.15, v)), lejos = Math.abs(g), hasta = s.giro(linea(lejos, completa ? 2 : 1)), p = enAltura(s, g / 360, s.altura(-Math.PI / 2 + (hasta + Math.PI / 2) * v)), R = Math.hypot(...p);
  // El borde se apoya de a poco en la piel, sin un canto que brille, y termina apenas por fuera: hundido, la línea era el cruce de dos mallas y
  // salía en sierra. De lejos va más gorda, porque tiene menos cortes, y ahí sí se hunde.
  const labio = suave(0, 0.24, 1 - v) ** 0.7 * raiz(1 - (1 - tope((1 - Math.abs(2 * u - 1)) / 0.09)) ** 2), baja = suave(-5, -12, p[1]);
  const gordo = (completa ? 0.75 + 1.25 * baja * suave(70, 20, lejos) : 0.42 + 0.15 * baja) + 0.5 * t.nivel, mecha = completa && t.fino ? 0.2 * Math.cos(TAU * 15 * u + 2.4 * Math.sin(p[1] * 0.55)) * suave(-4, -8, p[1]) : 0;
  const fin = t.fino ? 0.06 : -0.25, q = 1 + ((gordo + mecha - fin) * labio + fin) / R, punta = completa ? 0.9 * suave(24, 0, lejos) * suave(-9.8, -12.6, p[1]) * labio : 0;
  return [p[0] * q, p[1] * q - punta, p[2] * q + punta * 0.35];
};
export function barba(t: Taller, s: Craneo, suma: string): void {
  const completa = suma.includes("barba completa");
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.barba;
  if (completa || suma.includes("barba corta")) t.superficie(barbada(t, s, completa), t.fino ? (completa ? 72 : 56) : t.nivel < 2 ? 18 : 10, t.fino ? [0, 0.12, 0.3, 0.48, 0.62, 0.72, 0.8, 0.86, 0.91, 0.95, 0.98, 1] : t.nivel < 2 ? [0, 0.25, 0.5, 0.72, 0.9, 1] : [0, 0.6, 1]);
  // El bigote: dos mitades que nacen debajo de la nariz y terminan en punta, por encima de la boca de cualquier gesto. De lejos la punta es
  // roma, que con pocos cortes la fina se ve como la de un moño de papel.
  const [r1, r2, r3] = t.fino ? [1, 0.66, 0.1] : [1.2, 1, 0.42];
  if (suma.includes("bigote")) for (const l of LADOS) t.superficie(tubo(([[-0.15, -4.9, 0.72], [1.3, -4.75, 1.02], [3, -4.95, r1], [4.6, -5.55, r2], [6, -6.5, r3]] as const).map(([x, y, r]) => [x * l, y, alFrente(s, x, y) + 0.3, r] as const), 0.75, 0.06), t.fino ? 9 : t.nivel < 2 ? 7 : 5, t.fino ? 12 : t.nivel < 2 ? 8 : 4);
}

/* ---------------------------------------------------------------- los lentes */

/** El puente y las patillas de unos lentes: del borde del vidrio, `[x, y]`, a la oreja. */
function patillas(t: Taller, z: (x: number) => number, x: number, y: number, r: number): void {
  const f = (n: number, lejos: number): number => (t.fino ? n : lejos);
  for (const l of LADOS) t.superficie(tubo([[x * l, y, z(x), r], [11.4 * l, y * 0.6 + 0.6, 8.2, r], [13.5 * l, 1.5, 3.8, r], [14.2 * l, 1.1, 0, r], [13.7 * l, 0, -2.6, r * 0.7]], 1, 0.05), f(6, 3), f(8, 3));
}
/** El borde de un vidrio: un alambre que sigue `en`, que da un punto del contorno a cada giro. */
const aro = (en: (a: number, m: number) => readonly [number, number], z: (x: number) => number, r: number): Forma => (u, v) => {
  const g = TAU * v, [x, y] = en(TAU * u, 1 + (r * Math.cos(g)) / 3.4);
  return [x, y, z(x) + r * Math.sin(g) + 0.12];
};
export const lentes: Readonly<Record<string, (t: Taller, s: Craneo) => void>> = {
  /** Dos gotas de vidrio oscuro en un marco fino, con doble puente. */
  aviador: (t, s) => {
    t.huesos = HUESO.cabeza;
    const z = (x: number): number => alFrente(s, 0, 0.7) + 0.95 - 0.022 * x * x;
    for (const l of LADOS) {
      // Recto arriba, y abajo cae hacia afuera.
      const en = (a: number, m: number): readonly [number, number] => { const c = -Math.cos(a), baja = Math.max(0, -c); return [(5.3 + 0.75 * baja + m * (4 - 0.9 * baja) * pot(Math.sin(a), 0.84)) * l, 1.1 + m * (c > 0 ? 2.1 * pot(c, 0.5) : -4.3 * pot(baja, 0.96))]; };
      const vidrio = (m: number, sale: number): Forma => (u, v) => { const [x, y] = en(l > 0 ? TAU * u : -TAU * u, m * (1 - v)); return [x, y, z(x) + sale + 0.5 * Math.sqrt(1 - (1 - v) ** 2)]; };
      t.tinta = TINTA.tinta;
      t.superficie(vidrio(1, 0), t.fino ? 26 : parejo(t.nivel < 2 ? 12 : 7), t.fino ? 4 : parejo(t.nivel < 2 ? 2 : 1));
      t.tinta = TINTA.blanco;
      if (t.fino) t.superficie(girada(bulto([5.3 * l - 1.5, 1.9, z(5.3 * l - 1.5) + 0.42], [1.15, 0.3, 0.14]), 2, 20, [5.3 * l - 1.5, 1.9, 0]), 10, 4);
      t.tinta = TINTA.metal;
      t.superficie(l > 0 ? aro(en, z, 0.27) : aro((a, m) => en(-a, m), z, 0.27), t.fino ? 28 : parejo(t.nivel < 2 ? 12 : 7), t.fino ? 5 : parejo(3));
    }
    for (const [y, sube] of [[2.95, 0.05], [1.4, 0.5]] as const) t.superficie(tubo([[-2.1, y, z(2), 0.25], [-0.8, y + sube, z(0) + 0.25, 0.25], [0.8, y + sube, z(0) + 0.25, 0.25], [2.1, y, z(2), 0.25]], 1, 0.05), t.fino ? 6 : 3, t.fino ? 6 : 2);
    patillas(t, z, 9.1, 2, 0.27);
  },
  /** De leer: dos medias lunas apoyadas en la punta de la nariz, con los ojos asomando por encima. */
  lectura: (t, s) => {
    t.huesos = HUESO.cabeza;
    const z = (x: number): number => alFrente(s, 0, -2) + 1.45 - 0.034 * x * x;
    t.tinta = TINTA.peloSombra;
    const en = (l: number) => (a: number, m: number): readonly [number, number] => { const c = -Math.cos(a); return [(5 + 3.35 * m * pot(Math.sin(a), 0.8)) * l, -1.5 + m * (c > 0 ? 0.6 * pot(c, 0.4) : -2.4 * pot(-c, 0.8))]; };
    for (const l of LADOS) t.superficie(l > 0 ? aro(en(l), z, 0.34) : aro((a, m) => en(l)(-a, m), z, 0.34), t.fino ? 26 : parejo(t.nivel < 2 ? 12 : 8), t.fino ? 6 : parejo(3));
    t.superficie(tubo([[-1.75, -1.4, z(1.7), 0.32], [-0.8, -0.95, z(0) + 0.35, 0.32], [0.8, -0.95, z(0) + 0.35, 0.32], [1.75, -1.4, z(1.7), 0.32]], 1, 0.05), t.fino ? 6 : 3, t.fino ? 6 : 2);
    patillas(t, z, 8.2, -1.2, 0.32);
  },
};

/* ---------------------------------------------------------------- los peinados */

/** Los rulos cortos: muchos y chicos, pegados a la cabeza. */
const RULITOS: readonly Bola[] = Array.from({ length: 84 }, (_, i): Bola => {
  const y = 1 - (i + 0.5) / 54, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
  return [r * Math.sin(a) * 12.9, y * 12.4 + 0.9, r * Math.cos(a) * (Math.cos(a) > 0 ? 13 : 11.8) - 0.4, 2.55 + 0.35 * Math.sin(i * 7)];
}).filter(([x, y, z]) => y > (z > 4 ? 4.8 : Math.abs(x) > 9 && z > -4 ? 2.5 : -6.5));
/** El casco de un corte, con las filas juntas donde el labio se dobla. */
const FILAS = [0, 0.025, 0.07, 0.14, 0.25, 0.37, 0.5, 0.62, 0.74, 0.87, 1], DE_LEJOS = [[], [0, 0.05, 0.14, 0.36, 0.6, 0.82, 1], [0, 0.12, 0.42, 0.7, 1]] as const;
/** Rapado a los costados: hasta dónde llega la parte larga, que se peina para un lado. */
const ARRIBA = { linea: [7.4, 7, 6.8, 7.2, 7.6, 7.8, 7.8, 7.8, 7.6, 7.2, 6.8, 7], grosor: 0.35, bolas: [[-7.6, 11.4, 4.8, 4.9], [-2.4, 12.8, 5.6, 5.3], [3, 12.2, 5.4, 4.9]] as readonly Bola[], peina: (x: number, y: number, z: number): number => 1.4 * suave(8, 11.5, y) * suave(-10, 1, z) - 0.3 * suave(2, -5, z) + 0.36 * Math.cos(x * 1.1 + z * 0.55) * suave(7.5, 11, y) };
/** Hacia dónde se tira el pelo atado: arriba y atrás. */
const NUDO: P3 = [0, 7.6, -11.4];
export const pelo: Readonly<Record<string, (t: Taller, s: Craneo) => void>> = {
  "rulos cortos": (t, s) => t.superficie(casco(s, { linea: [7.8, 6.8, 3, 2.2, -7.2, -9.2, -9.8, -9.2, -7.2, 2.2, 3, 6.8], grosor: 0.8 + 0.75 * t.nivel, bolas: RULITOS }), t.fino ? 74 : t.nivel < 2 ? 30 : 16, t.fino ? 27 : DE_LEJOS[t.nivel]),
  "raya rapado": (t, s) => {
    // Los costados son casi piel abajo y se van cerrando hacia arriba.
    const cortes = t.fino ? [0, 0.05, 0.14, 0.24, 0.36, 0.5, 0.64, 0.8] : DE_LEJOS[t.nivel], linea = CORTO.map((y, i) => (i % 11 ? y : 7.6)), tintas = cortes.map((v) => (v < 0.04 ? TINTA.piel : v < 0.2 ? TINTA.peloClaro : TINTA.pelo));
    // De lejos es una sola pieza: con tan pocos cortes, dos cáscaras se cruzaban en dientes y asomaba la cabeza.
    if (!t.fino) return t.superficie(casco(s, { ...ARRIBA, linea, grosor: 1.2 + 0.2 * t.nivel }), 44, cortes, undefined, tintas);
    t.superficie(casco(s, { linea, grosor: 0.3 }), 36, cortes, undefined, tintas);
    t.superficie(casco(s, ARRIBA), 44, FILAS);
  },
  "raya atado": (t, s) => {
    // Todo peinado hacia el nudo: las vetas salen de ahí.
    t.superficie(casco(s, { linea: [9.8, 8.6, 4.4, 1.4, -6.4, -8.6, -9.2, -8.6, -6.4, 1.4, 4.4, 8.6], grosor: 1.05, peina: (x, y, z) => 0.2 * Math.cos(17 * Math.atan2(x, Math.hypot(y - NUDO[1], 0.4) * Math.sign(y - NUDO[1] || 1))) * suave(3, 9, Math.hypot(x - NUDO[0], y - NUDO[1], z - NUDO[2])) }), 48, t.fino ? FILAS : DE_LEJOS[t.nivel]);
    t.huesos = cuelga;
    colita(t, [[0, 6.6, -9.6, 2.1], [0, 8.4, -13, 2.3], [0, 8, -16.2, 3.2], [0, 4, -18, 3.6], [0, -1.6, -17.8, 3.2], [0, -6.4, -16.9, 2], [0, -10, -16.2, 0.12]]);
    t.huesos = HUESO.cabeza;
    nudo(t, [0, 8, -12.5], 62, 2.35);
  },
};
/** Una cola de pelo, con sus mechas. */
function colita(t: Taller, puntos: readonly (readonly [number, number, number, number])[]): void {
  // Va toda en el medio de la cabeza: el costado es siempre x, y así no se retuerce al pasar de subir a bajar.
  const f: Forma = (u, v) => {
    const [, y = 0, z = 0, r = 0] = curva(puntos, v), a = curva(puntos, Math.min(1, v + 0.01)), b = curva(puntos, Math.max(0, v - 0.01)), l = Math.hypot(a[1]! - b[1]!, a[2]! - b[2]!) || 1;
    const x = r * Math.sin(TAU * u), n = 0.86 * r * Math.cos(TAU * u);
    return [x, y + (n * (b[2]! - a[2]!)) / l, z + (n * (a[1]! - b[1]!)) / l];
  };
  t.tinta = TINTA.pelo;
  t.superficie((u, v) => {
    const p = f(u, v), c = f(u + 0.5, v), k = 1 + (t.fino ? 0.07 * Math.cos(TAU * 7 * u + 3 * v) * suave(0, 0.2, v) : 0);
    return [0, 1, 2].map((i) => { const m = (p[i]! + c[i]!) / 2; return m + (p[i]! - m) * k; }) as P3;
  }, t.fino ? 28 : parejo(t.nivel < 2 ? 8 : 6), t.fino ? 20 : parejo(t.nivel < 2 ? 9 : 7));
}
/** El colet que la ata. */
function nudo(t: Taller, c: P3, grados: number, radio = 1.75): void {
  t.tinta = TINTA.gorro2;
  t.superficie(girada((u, v) => { const a = TAU * u, g = TAU * v, k = 0.85 + (t.fino ? 0.14 * Math.cos(9 * a) : 0), r = radio + k * Math.cos(g); return [c[0] + r * Math.sin(a), c[1] + 0.95 * k * Math.sin(g), c[2] + r * Math.cos(a)]; }, 0, -grados, c), t.fino ? 36 : 10, t.fino ? 8 : 4);
}
/** El pelo atado de quien lleva un gorro: una cola baja que asoma por atrás. */
export function cola(t: Taller): void {
  t.huesos = cuelga;
  colita(t, [[0, -3.2, -11.2, 1.6], [0, -3, -14.6, 2.4], [0, -6, -16.8, 2.6], [0, -9.8, -16.4, 1.7], [0, -13, -15.6, 0.15]]);
  t.huesos = HUESO.cabeza;
  nudo(t, [0, -3.1, -12.5], 84);
  t.tinta = TINTA.pelo;
}

/* ---------------------------------------------------------------- los parches de Stellar */

/** Un parche apoyado en `y`, con la inclinación de la tela ahí. */
const sitio = (y: number, ancho: number, z: (y: number) => number, o: { hueso?: number; atras?: boolean; cero?: number; infla?: number } = {}): Sitio => {
  const { hueso = HUESO.torso, atras = false, cero = 0, infla = 0 } = o;
  return { hueso, c: [0, y, (atras ? -1 : 1) * (z(y) + infla)], sube: Math.atan((z(y - 1.7) - z(y + 1.7)) / 3.4), atras, ancho, cero };
};
const PECHO = (y: number): number => alFrente(TRONCO, 0, y), ESPALDA = (y: number): number => { const [, b, z] = TRONCO.en(y); return b - z; };
const COPA = copa(5.6, 12.2, 14.9, 14.2), TUERCE = (5 * Math.PI) / 180;
/** Los gorros van apenas echados hacia atrás. */
const echada = (f: Forma): Forma => girada(f, 0, -5, [0, 6, 0]);
const EN_LA_GORRA = ((): Sitio => {
  const s = sitio(10, 8.6, (y) => alFrente(COPA, 0, y), { hueso: HUESO.cabeza, cero: CENTRO });
  return { ...s, c: echada(() => [...s.c])(0, 0), sube: s.sube + TUERCE };
})();
/** En qué prendas va el logo, y dónde. Las medias llevan solo los colores: a ese tamaño no se leería. */
export const SITIOS: Readonly<Record<string, Sitio>> = {
  "buzo stellar": sitio(21.4, 9.4, PECHO, { infla: 0.25 }),
  "remera stellar": sitio(21.2, 9.4, PECHO),
  "campera stellar": sitio(20.6, 10.4, ESPALDA, { atras: true, infla: 0.3 }),
  "mochila stellar": sitio(23, 9.4, () => 13.75, { atras: true }),
  "gorra stellar": EN_LA_GORRA,
};
/** El parche en sí: una placa lisa, del color de la prenda, donde se apoya el dibujo. */
function placa(t: Taller, donde: Sitio): void {
  if (t.nivel > 1) return;
  const w = donde.ancho / 2, h = ((donde.ancho - BORDE) * FONDO.alto) / FONDO.ancho / 2 + BORDE / 2;
  t.superficie(enSuSitio(donde, bulto([0, 0, CARA - 0.8], [w, h, 0.8], 0.18, 0.18)), t.fino ? 28 : 20, t.fino ? 14 : 8);
}
export const coserLogos = (quienes: readonly Muneco[], malla: Parameters<typeof coser>[1]): Logos | undefined => coser(quienes, malla, (p) => [p.cuerpo, p.detalle, p.pelo].flatMap((x) => SITIOS[x] ?? []));

/* ---------------------------------------------------------------- los gorros */

/** Una gorra de seis gajos, lisa: la visera al frente, el ojal en cada gajo y la tira que ajusta atrás. */
function gorra(t: Taller, donde?: Sitio): void {
  // El paño de adelante va plano donde se cose un parche, que es plano: sobre la curva, sus esquinas quedaban en el aire.
  const plano = (u: number, y: number): number => { const x = Math.abs(14.6 * Math.sin(TAU * u)); return donde && Math.cos(TAU * u) > 0 ? (alFrente(COPA, 0, y) - alFrente(COPA, Math.min(x, 5.6), y)) * suave(8.4, 4.8, x) * suave(5.8, 7.4, y) * suave(16, 13.4, y) : 0; };
  // Las seis costuras, con el gajo del medio justo al frente y los cortes juntos en cada una.
  const costura = (u: number): number => Math.exp(-(((((u * 6 + 6) % 1) - 0.5) / 0.05) ** 2)), gajos = [...Array.from({ length: 6 }, (_, i) => [0, 0.16, 0.32, 0.42, 0.46, 0.5, 0.54, 0.58, 0.68, 0.84].map((x) => (i + x) / 6)).flat(), 1];
  t.tinta = TINTA.gorro;
  t.superficie(echada(deCopa(COPA, 5.6, 12.2, 2.3, (u, y) => plano(u, y) - 0.42 * costura(u) * suave(17.6, 15, y))), t.fino ? gajos : 30, t.fino ? 12 : 9);
  // La visera, con el canto del otro color, como un sándwich.
  const plato = visera(6.4);
  t.superficie(echada(plato), t.fino ? 20 : 14, t.fino ? [0, 0.05, 0.3, 0.42, 0.47, 0.53, 0.58, 0.7, 0.95, 1] : [0, 0.05, 0.5, 0.95, 1]);
  t.tinta = TINTA.gorro2;
  if (t.fino) t.superficie(echada((u, v) => { const w = 0.06 + 0.88 * u, p = plato(w, 0.5), g = TAU * v, fin = raiz(1 - (2 * u - 1) ** 6), q = plato(w, 0.44), l = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1; return [p[0] + ((p[0] - q[0]) / l) * 0.32 * fin * Math.cos(g), p[1] + 0.3 * fin * Math.sin(g), p[2] + ((p[2] - q[2]) / l) * 0.32 * fin * Math.cos(g)]; }), 30, 6);
  t.superficie(echada(bulto([0, 17.8, -0.5], [1.4, 0.75, 1.4])), 10, 4);
  const ruedo = (): void => { t.tinta = TINTA.gorro; t.superficie(echada(anillo(COPA, 5.2, 6.6, 0.3)), 36, [0, 0.08, 0.5, 0.92, 1]); };
  if (t.fino) for (const u of [-1.5, -0.5, 0.5, 1.5, 2.5, 3.5]) { const p = enAltura(COPA, u / 6, 13.6, 0.05), f = girada(bulto([0, 0, 0], [0.42, 0.42, 0.3]), 1, u * 60); t.superficie(echada((a, b) => { const [x, y, z] = f(a, b); return [x + p[0], y + p[1], z + p[2]]; }), 8, 4); }
  const ventana = (ancho: number, alto: number, y0: number, sale: number): Forma => echada(girada((u, v) => { const X = -ancho * (1 - v) * Math.sin(TAU * u), y = y0 + alto * (1 - v) * Math.max(-0.05, Math.cos(TAU * u)); return [X, y, alFrente(COPA, X, y) + sale]; }, 1, 180, [0, 0, -0.5]));
  t.superficie(ventana(6, 5.4, 7, 0.3), 18, [0, 0.12, 1]);
  t.tinta = TINTA.peloSombra;
  t.superficie(ventana(4.8, 4.3, 7.2, 0.5), 16, [0, 0.12, 1]);
  ruedo();
  if (donde) placa(t, donde);
}
export const gorros: Readonly<Record<string, (t: Taller) => void>> = { "gorra visera": (t) => gorra(t), "gorra stellar": (t) => gorra(t, EN_LA_GORRA) };

/* ---------------------------------------------------------------- la ropa */

/** Una tira angosta que baja por el frente, pegada a la curva de la tela: `x` dice por dónde pasa a cada altura. */
const liston = (t: Taller, tinta: number, ancho: number, desde: number, hasta: number, sale: number, x: (y: number) => number = () => 0): void => {
  t.tinta = tinta;
  t.superficie((u, v) => { const y = desde + (hasta - desde) * v, X = x(y) + (2 * u - 1) * ancho, k = 2 * v - 1; return [X, y, alFrente(TRONCO, X, y) + sale * raiz(1 - Math.abs(2 * u - 1) ** 5) * raiz(1 - Math.abs(k) ** 40) - 0.05]; }, t.fino ? 6 : 3, t.fino ? 16 : 8);
};
/** El elástico de abajo, acanalado, con los bordes hundidos en la tela: así la costura queda pareja. */
const cinta = (t: Taller, tinta: number): void => {
  t.tinta = tinta;
  t.superficie(faja(TRONCO, 9.5, 12.1, (u, v) => { const k = raiz(1 - Math.abs(2 * v - 1) ** 5); return -0.3 + (1.15 + 0.09 * Math.cos(TAU * 24 * u)) * k; }), t.fino ? 96 : 24, t.fino ? [0, 0.03, 0.12, 0.3, 0.7, 0.88, 0.97, 1] : [0, 0.12, 0.88, 1]);
};
/** Un cierre: la tira, los dientes y el tirador. */
function cierre(t: Taller, desde: number, hasta: number, sale: number): void {
  liston(t, TINTA.ropaSombra, 0.8, desde, hasta, sale);
  liston(t, TINTA.metal, 0.24, desde + 0.1, hasta - 0.1, sale + 0.24);
  if (!t.fino) return;
  const y = hasta - 0.9, z = alFrente(TRONCO, 0, y) + sale + 0.35;
  t.superficie(bulto([0, y, z], [0.5, 0.55, 0.32], 0.6, 0.6), 8, 5);
  t.superficie(bulto([0, y - 1.35, z + 0.05], [0.3, 0.95, 0.2], 0.6, 0.6), 8, 5);
}
/** La capucha caída: la vuelta alrededor del cuello, su forro y la bolsa que cuelga atrás, con su costura. */
function capucha(t: Taller, forro: number): void {
  cuello(t, TINTA.ropa, 28.4, 6.4, 2.05, 1.1);
  // Más ancha en los hombros que en la punta, y con la costura al medio hundida.
  const bolsa = bulto([0, 26.4, -5.9], [7.9, 5.4, 4], 0.86, 0.95);
  t.superficie((u, v) => { const [x, y, z] = bolsa(u, v), angosta = 1 - 0.3 * suave(28, 21.5, y); return [x * angosta, y, z + (t.fino ? 0.4 * Math.exp(-((x / 0.35) ** 2)) * suave(-7, -9, z) * suave(20.9, 22.4, y) : 0)]; }, t.fino ? [0, 0.08, 0.16, 0.24, 0.32, 0.38, 0.43, 0.465, 0.48, 0.49, 0.495, 0.5, 0.505, 0.51, 0.52, 0.535, 0.57, 0.62, 0.68, 0.76, 0.84, 0.92, 1] : 14, t.fino ? 14 : 7);
  cuello(t, forro, 29.5, 5.4, 1.2, 1);
}
/** Una vuelta fina alrededor del tronco. */
const vuelta = (t: Taller, tinta: number, abajo: number, arriba: number, sale: number): void => { t.tinta = tinta; t.superficie(faja(TRONCO, abajo, arriba, (_u, v) => sale + 0.22 * Math.sqrt(1 - (2 * v - 1) ** 2)), 32, 3); };
/** Dos rayas a lo largo de la manga, por afuera. */
const conRayas = (t: Taller) => (f: Forma): void => t.superficie(f, [0, 0.06, 0.12, 0.175, 0.225, 0.275, 0.325, 0.38, 0.44, 0.5, 0.56, 0.62, 0.675, 0.725, 0.775, 0.825, 0.88, 0.94, 1], 9, (i) => ([3, 5, 12, 14].includes(i) ? TINTA.ropa2 : TINTA.ropa));
/** Un anillo fino en las dos mangas, a la altura `y`. */
const anilloEnLasMangas = (t: Taller, tinta: number, y: number, r: number): void => aLosCostados(t, HOMBRO[0], (l) => {
  const antes = t.huesos;
  t.huesos = delBrazo(l);
  t.tinta = tinta;
  t.superficie(cano([[y - 0.4, r - 0.3], [y - 0.3, r], [y + 0.3, r], [y + 0.4, r - 0.3]]), 16, 3);
  t.huesos = antes;
});

function deportiva(t: Taller, donde?: Sitio): void {
  lisa(t, 10.4, 29.6, 0.3);
  // Dos vivos en el pecho y en la espalda. En la de Stellar, uno solo y del amarillo de su marca.
  if (donde) vuelta(t, TINTA.vivo, 24.2, 24.8, 0.3);
  else for (const y of [23.6, 24.9]) vuelta(t, TINTA.ropa2, y, y + 0.7, 0.3);
  cinta(t, TINTA.ropa2);
  // El cuello parado, abierto un poco adelante.
  const parado = (r: number, alto: number): Forma => torno([[27.4, 6 + r, 5.6 + r], [29.2, 5.6 + r, 5.2 + r, -0.1], [30.4 + alto, 5.5 + r, 5.1 + r, -0.3]], 0.95), abre = (f: Forma): Forma => (u, v) => { const [x, y, z] = f(u, v); return [x, y - 1.5 * v * Math.max(0, Math.cos(TAU * u)) ** 2, z]; };
  t.tinta = TINTA.ropa2;
  t.superficie(abre(parado(0.5, 0)), 40, 5);
  t.superficie(abre((u, v) => parado(-0.35, 0)(1 - u, v)), 32, 3);
  t.superficie(abre((u, v) => { const g = TAU * v; return [(5.55 + 0.5 * Math.cos(g)) * pot(Math.sin(TAU * u), 0.95), 30.4 + 0.42 * Math.sin(g) - 1.5 * Math.max(0, Math.cos(TAU * u)) ** 2, -0.3 + (5.15 + 0.5 * Math.cos(g)) * pot(Math.cos(TAU * u), 0.95)]; }), 40, 6);
  cierre(t, 10.4, 28.2, 0.5);
  for (const l of LADOS) liston(t, TINTA.ropaSombra, 0.42, 13.2, 17.6, 0.45, (y) => (4.7 + (y - 13) * 0.26) * l);
  t.tinta = TINTA.ropa;
  if (donde) placa(t, donde);
  moldearBrazos(t, "lisa", TINTA.ropa2, conRayas(t));
}
/** El dibujo de la polera: el sol que sale detrás de dos cerros nevados, en un cuadro de puntas redondas. */
function estampa(t: Taller): void {
  const cx = 0, cy = 20.7, rx = 4.7, ry = 4.1, en = (x: number, y: number, sale: number): P3 => [x, y, alFrente(TRONCO, x, y) + sale];
  const disco = (x0: number, y0: number, a: number, b: number, k: number, sale: number): Forma => (u, v) => { const m = 1 - v; return en(x0 + a * m * pot(Math.sin(TAU * u), k), y0 - b * m * pot(Math.cos(TAU * u), k), 0.04 + sale * Math.min(1, v * 9)); };
  const pone = (tinta: number, f: Forma, n: number, filas: number | readonly number[] = 3): void => { t.tinta = tinta; t.superficie(f, t.fino ? n : parejo(t.nivel < 2 ? 14 : 8), t.fino ? filas : [0, 0.12, 1]); };
  pone(TINTA.ropa2, disco(cx, cy, rx, ry, 0.45, 0.2), 40, [0, 0.06, 0.12, 0.4, 0.7, 1]);
  pone(TINTA.blanco, disco(1.5, 22.2, 1.45, 1.45, 1, 0.32), 22);
  // Un cerro, del pie a la cumbre, adentro del cuadro.
  const alto = (x: number, x0: number, h: number, w: number): number => 17.5 + h * Math.exp(-(((x - x0) / w) ** 2)), pie = (x: number): number => cy - (ry - 0.35) * (1 - Math.min(1, Math.abs((x - cx) / (rx - 0.3))) ** 4.4) ** 0.23;
  const cerro = (perfil: (x: number) => number, sale: number, desde = pie): Forma => (u, v) => { const x = (2 * u - 1) * (rx - 0.35), a = desde(x), b = Math.max(a + 0.08, perfil(x)); return en(x, a + (b - a) * v, sale); };
  const lejano = (x: number): number => Math.max(alto(x, -1.9, 4.6, 1.5), alto(x, 3, 2.4, 1.6)), cercano = (x: number): number => alto(x, 1.6, 1.5, 2.6) - 0.1;
  const pinta = (tinta: number, f: Forma, n = 26): void => { t.tinta = tinta; t.superficie(f, t.fino ? n : parejo(10), t.fino ? 3 : 1); };
  pinta(TINTA.ropaSombra, cerro(lejano, 0.36));
  if (t.fino) pinta(TINTA.blanco, cerro(lejano, 0.42, (x) => Math.max(pie(x), 20.6 + 0.35 * Math.cos(x * 6))), 30);
  pinta(TINTA.ropa, cerro(cercano, 0.48));
}
function polera(t: Taller): void {
  lisa(t, 9.8, 29.6);
  t.tinta = TINTA.ropa;
  t.superficie(faja(TRONCO, 9.7, 11.3, (_u, v) => 0.3 * (1 - (2 * v - 1) ** 4)), 24, 3);
  cuello(t, TINTA.ropa2, 28.7, 5, 1.05);
}
export const ropas: Readonly<Record<string, (t: Taller) => void>> = {
  "buzo cierre": (t) => {
    lisa(t, 10.4, 29.6, 0.35);
    cinta(t, TINTA.ropa2);
    // Dos bolsillos, uno a cada lado del cierre.
    for (const l of LADOS) {
      pega(t, TINTA.ropaSombra, delLado(l, parche(TRONCO, [[1.5, 12.5], [6.6, 12.5]], [[1.5, 18.6], [4.2, 18.6]], 0.55)));
      pega(t, TINTA.ropa, delLado(l, parche(TRONCO, [[1.5, 12.7], [6.1, 12.7]], [[1.5, 18.3], [3.8, 18.3]], 0.85)));
    }
    capucha(t, TINTA.ropa2);
    cierre(t, 10.2, 26.6, 0.6);
    if (t.fino) for (const l of LADOS) {
      t.tinta = TINTA.ropa3;
      t.superficie(tubo([[2.4 * l, 27.3, 6.9, 0.4], [2.7 * l, 25, 7.3, 0.4], [2.6 * l, 21.8, 7.8, 0.4]], 1, 0.05), 6, 6);
      t.superficie(bulto([2.6 * l, 21.4, 7.9], [0.62, 0.62, 0.62]), 8, 5);
    }
    moldearBrazos(t, "lisa", TINTA.ropa2);
  },
  "campera deportiva": (t) => deportiva(t),
  "remera estampa": (t) => {
    polera(t);
    estampa(t);
    moldearBrazos(t, "corta");
  },
  "buzo stellar": (t) => {
    const donde = SITIOS["buzo stellar"]!;
    lisa(t, 10.4, 29.6, 0.25);
    cinta(t, TINTA.ropa2);
    vuelta(t, TINTA.vivo, 11.9, 12.5, 0.3);
    pega(t, TINTA.ropaSombra, parche(TRONCO, [[-5.6, 12.9], [5.6, 12.9]], [[-3.9, 18.4], [3.9, 18.4]], 0.45));
    pega(t, TINTA.ropa, parche(TRONCO, [[-5.1, 13.1], [5.1, 13.1]], [[-3.6, 17.9], [3.6, 17.9]], 0.8));
    capucha(t, TINTA.vivo);
    t.tinta = TINTA.ropa;
    placa(t, donde);
    moldearBrazos(t, "lisa", TINTA.ropa2);
    if (t.fino) anilloEnLasMangas(t, TINTA.vivo, 15.1, 2.92);
  },
  "remera stellar": (t) => {
    polera(t);
    t.tinta = TINTA.ropa;
    placa(t, SITIOS["remera stellar"]!);
    moldearBrazos(t, "corta");
    anilloEnLasMangas(t, TINTA.vivo, 21.9, 3.95);
  },
  "campera stellar": (t) => deportiva(t, SITIOS["campera stellar"]),
};

/* ---------------------------------------------------------------- lo que lleva */

/** Una mochila lisa de todos los días. Las tiras van bien a los costados: el pecho queda libre. */
function mochila(t: Taller, donde?: Sitio): void {
  t.huesos = HUESO.torso;
  t.tinta = TINTA.cosa;
  // De muy lejos es un solo bulto pegado a la espalda, con sus esquinas: con menos cortes era un rombo suelto.
  const minima = t.nivel > 1;
  t.superficie(bulto([0, 20, minima ? -9.2 : -9.8], [7, 7.9, 3.8], 0.5, 0.5), t.fino ? 30 : minima ? parejo(8) : 18, t.fino ? 16 : minima ? parejo(4) : 9);
  // El bolsillo de adelante, con su cierre, y los dos de los costados.
  const bajo = donde ? 15.8 : 16.6, alto = donde ? 3 : 3.7;
  if (!minima) t.superficie(bulto([0, bajo, -13.1], [5.2, alto, 1.7], 0.45, 0.45), t.fino ? 22 : 12, t.fino ? 10 : 6);
  if (!minima) for (const l of LADOS) t.superficie(bulto([6.7 * l, 15.6, -9.8], [1.2, 3, 2.5], 0.55, 0.6), 12, 7);
  t.tinta = TINTA.cosa2;
  const marco = (y: number, sale: number, w: number): Forma => tubo([[-w, y - 1.7, sale + 0.5, 0.26], [-w * 0.92, y - 0.2, sale + 0.1, 0.26], [0, y, sale, 0.26], [w * 0.92, y - 0.2, sale + 0.1, 0.26], [w, y - 1.7, sale + 0.5, 0.26]], 1, 0.04);
  if (t.fino) {
    t.superficie(marco(bajo + alto - 0.9, -14.7, 4.2), 6, 18);
    t.superficie(bulto([3, bajo + alto - 1.8, -14.9], [0.3, 0.9, 0.22], 0.6, 0.6), 7, 4);
    if (!donde) t.superficie(marco(25.2, -13.45, 5.6), 6, 18);
  }
  t.superficie(tubo([[-1.9, 27, -9.6, 0.6], [-1.6, 29, -9.6, 0.6], [1.6, 29, -9.6, 0.6], [1.9, 27, -9.6, 0.6]], 1, 0.03), 7, 9);
  for (const l of LADOS) {
    t.tinta = TINTA.cosa;
    t.superficie(tubo([[6.2 * l, 12.4, 6, 1.1], [6.6 * l, 17, 7.1, 1.2], [6.45 * l, 22, 6.7, 1.25], [5.8 * l, 26.4, 5, 1.3], [5.2 * l, 29.4, 0.6, 1.3], [4.9 * l, 27.4, -5, 1.3]], 0.5, 0.03), 9, t.fino ? [0, 0.006, 0.02, ...parejo(14).slice(1)] : 9);
    t.tinta = TINTA.cosa2;
    t.superficie(bulto([6.6 * l, 18.6, 7.35], [1.45, 0.7, 0.75], 0.4, 0.4), 9, 5);
  }
  t.tinta = TINTA.cosa;
  if (donde) placa(t, donde);
}
export const detalles: Readonly<Record<string, (t: Taller) => void>> = { "mochila urbana": (t) => mochila(t), "mochila stellar": (t) => mochila(t, SITIOS["mochila stellar"]) };

/* ---------------------------------------------------------------- las piernas */

/** Las piernas con las medias altas, que van con pantalón corto, o con zapatillas. `pies` dice qué lleva. */
export function piernas(t: Taller, pies: string, vestido: boolean): void {
  const altas = pies.includes("altas"), raya = pies.includes("stellar") ? 0.17 : 0.28, zapatillas = pies.includes("zapatillas"), desnuda = altas || vestido;
  t.huesos = HUESO.cadera;
  t.tinta = vestido ? TINTA.ropaSombra : TINTA.pantalon;
  t.superficie(tramo(bulto([0, 11.6, 0], [7.3, 3.4, 6], 0.7, 0.82), 0, 1, 0, 0.6), 16, 3);
  aLosCostados(t, INGLE[0], (l) => {
    const h = l > 0 ? 0 : 2, dobla = (p: P3) => [HUESO.pierna + h, HUESO.pie + h, suave(9.4, 5.6, p[1])] as const, tubito = (anillos: readonly (readonly [number, number])[], filas: number): void => t.superficie(cano(anillos), t.fino ? 14 : 12, filas);
    t.huesos = dobla;
    t.tinta = desnuda ? TINTA.piel : TINTA.pantalon;
    tubito(desnuda ? [[3.2, 2.5], [3.9, 2.75], [6.4, 3], [8.4, 3], [11, 3.4], [13.6, 3.1]] : [[4.3, 3], [4.2, 3.7], [4.8, 3.95], [7.6, 3.65], [11, 3.8], [13.6, 3.2]], 6);
    if (altas) {
      t.tinta = TINTA.media;
      tubito([[3, 2.8], [4, 3.2], [5, 3.32], [6, 3.4], [6.6, 3.42], [6.7, 2.9]], t.fino ? 9 : 5);
      t.tinta = TINTA.media2;
      for (const y of t.nivel < 2 ? [6.2, 5.3] : [6]) tubito([[y - raya - 0.06, 3.3], [y - raya, 3.56], [y + raya, 3.6], [y + raya + 0.06, 3.3]], 3);
      // El pantalón corto asoma bien por debajo de cualquier ropa, termina arriba de la rodilla y no se dobla con ella.
      t.tinta = TINTA.pantalon;
      t.huesos = HUESO.pierna + h;
      if (!vestido) tubito([[8, 3], [7.7, 4.3], [8.1, 4.5], [10.6, 4.1], [13.6, 3.2]], t.fino ? 8 : 4);
      t.huesos = dobla;
    } else if (vestido && t.fino) {
      t.tinta = TINTA.blanco;
      tubito([[3, 3], [3.2, 3.35], [4.3, 3.3], [4.6, 2.7]], 3);
    }
    if (zapatillas) zapatilla(t);
    else zapato(t);
    if (!t.fino || desnuda) return;
    t.tinta = TINTA.ropa2;
    tubito([[4, 3.5], [4.1, 4.1], [5.2, 4.05], [5.4, 3.6]], 3);
  });
}
/** Baja la punta de un zapato y le aplana la planta. */
const horma = (f: Forma, desde: number): Forma => (u, v) => { const [x, y, z] = f(u, v); return [x, Math.max(0.6, y - 0.09 * Math.max(0, z - desde) * suave(1.5, 4, y)), z]; };
const cordones = (t: Taller, en: readonly (readonly [z: number, y: number])[], ancho: number): void => { for (const [z, y] of en) t.superficie(tubo([[-ancho, y - 1.05, z, 0.4], [0, y, z, 0.44], [ancho, y - 1.05, z, 0.4]], 1, 0.1), 6, 6); };
/** El zapato de siempre. */
function zapato(t: Taller): void {
  const f = horma(bulto([0, 2.5, 1.6], [3.5, 2.7, 5.1], 0.72, 0.82), 1.4);
  t.tinta = TINTA.zapato;
  t.superficie(f, 14, 5);
  t.tinta = TINTA.suela;
  t.superficie(torno([[0, 0, 0, 1.6], [0, 3.4, 5, 1.6], [0.5, 3.85, 5.5, 1.6], [1.4, 3.8, 5.45, 1.6], [1.8, 3.3, 4.8, 1.6]], 0.82), 14, 4);
  if (!t.fino) return;
  t.superficie(tramo((u, v) => { const [x, y, z] = f(u, v); return [x * 1.03, y + 0.03, 1.6 + (z - 1.6) * 1.025]; }, -0.16, 0.16, 0.3, 0.66), 6, 3);
  cordones(t, [[1.7, 5.25], [3.1, 4.75]], 1.9);
}
/** Una zapatilla: suela blanca y gorda con su raya, la puntera de goma, la lengüeta, los cordones y el talón del otro color. */
function zapatilla(t: Taller): void {
  const f = horma(bulto([0, 2.75, 1.5], [3.65, 2.95, 5.15], 0.7, 0.78), 1.2), cerca = (k: number, sube: number): Forma => (u, v) => { const [x, y, z] = f(u, v); return [x * k, y + sube, 1.5 + (z - 1.5) * k]; };
  t.tinta = TINTA.zapato;
  t.superficie(f, t.fino ? 22 : 14, t.fino ? 9 : 5);
  // El cuello acolchado, alrededor del tobillo.
  t.superficie((u, v) => { const g = TAU * v, s = Math.sin(TAU * u), c = Math.cos(TAU * u); return [(2.95 + 0.75 * Math.cos(g)) * s, 4.9 + 0.7 * Math.sin(g) + 0.35 * c, -0.1 + (3 + 0.75 * Math.cos(g)) * c]; }, t.fino ? 20 : 9, t.fino ? 7 : 4);
  t.tinta = TINTA.suela;
  t.superficie(torno([[0, 0, 0, 1.6], [0, 3.5, 5, 1.6], [0.6, 4.05, 5.6, 1.6], [1.7, 4, 5.5, 1.6], [2.2, 3.4, 4.8, 1.6]], 0.8), t.fino ? 24 : 14, t.fino ? 7 : 4);
  if (!t.fino) return;
  t.tinta = TINTA.ropa;
  t.superficie(torno([[1, 3.9, 5.45, 1.6], [1.02, 4.13, 5.68, 1.6], [1.4, 4.12, 5.67, 1.6], [1.42, 3.9, 5.4, 1.6]], 0.8), 24, 3);
  t.superficie(tramo(cerca(1.035, 0.02), 0.4, 0.6, 0.34, 0.86), 8, 5);
  for (const l of LADOS) for (const k of [0, 1]) t.superficie(delLado(l, tramo(cerca(1.03, 0.02), 0.215 + 0.07 * k, 0.25 + 0.07 * k, 0.3, 0.74)), 3, 5);
  t.tinta = TINTA.suela;
  t.superficie(tramo(cerca(1.035, 0.03), -0.17, 0.17, 0.28, 0.6), 10, 4);
  t.tinta = TINTA.blanco;
  cordones(t, [[1.5, 5.75], [2.6, 5.4], [3.7, 4.85]], 1.75);
}
