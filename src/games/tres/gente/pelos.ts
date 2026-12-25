/**
 * El pelo: los doce de la lista y el que asoma debajo de un gorro, moldeados para dar la vuelta a la cabeza. Las medidas van en celdas
 * y el cero está en el centro del cráneo, así que se pueden comparar con el dibujo: la fila `f` cae a la altura `18,7 - f`.
 */
import { nuevas, suyaNueva, suyas } from "./a-medida";
import { cuelga, type Craneo } from "./cabeza";
import { HUESO, TINTA } from "./cosas";
import { GORROS } from "./gorros";
import { bulto, enAltura, LADOS, parejo, raiz, suave, TAU, tubo, tramo, type Forma, type P3, type Taller } from "./malla";

export type Bola = readonly [x: number, y: number, z: number, r: number];
interface Corte {
  /** A qué altura termina el pelo, cada 30 grados: empieza en el frente y da la vuelta por +x. */
  readonly linea: readonly number[];
  readonly grosor?: number;
  /** Volúmenes que se funden con el casco: un jopo, los rulos. */
  readonly bolas?: readonly Bola[];
  /** Lo que se levanta o se hunde en cada punto: las vetas y la raya. */
  readonly peina?: (x: number, y: number, z: number, u: number) => number;
}

/** El valor de una rueda de números en `u`, siguiendo una curva que da la vuelta. */
function enRueda(l: readonly number[], u: number): number {
  const n = l.length, x = (((u % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => l[(i + k + n) % n]) as [number, number, number, number];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}

/** El casco de pelo: sigue el cráneo desde la coronilla hasta su línea, y ahí termina en un labio redondo, como en un juguete. */
export const casco = (s: Craneo, { linea, grosor = 1.9, bolas = [], peina }: Corte): Forma => (u, v) => {
  const desde = s.giro(enRueda(linea, u)), p = enAltura(s, u, s.altura(desde + (Math.PI / 2 - desde) * v)), R = Math.hypot(...p);
  const n = p.map((x) => x / R) as P3;
  let lleno = R + grosor + 1.1 * suave(1, 12, p[1]) + (peina?.(...p, u) ?? 0);
  for (const [x, y, z, r] of bolas) {
    const b = n[0] * x + n[1] * y + n[2] * z, d = r * r - (x * x + y * y + z * z - b * b);
    if (d <= 0) continue;
    const l = b + Math.sqrt(d);
    lleno = Math.max(lleno, l) + Math.max(0, 1.2 - Math.abs(lleno - l)) ** 2 / 4.8;
  }
  const labio = Math.sqrt(1 - (1 - Math.min(1, v / 0.1)) ** 2), q = R - 0.4 + (lleno - R + 0.4) * labio;
  return [n[0] * q, n[1] * q, n[2] * q];
};
/** Las filas del casco, más juntas donde el labio se dobla: de cerca y de lejos. */
export const FILAS = [0, 0.025, 0.07, 0.14, 0.25, 0.37, 0.5, 0.62, 0.74, 0.87, 1];
const LEJOS = [[], [0, 0.05, 0.14, 0.36, 0.6, 0.82, 1], [0, 0.12, 0.5, 1]] as const;

/** El pelo que cae por atrás y por los costados: una cortina gruesa, abierta adelante, peinada en mechas que terminan en punta. `hombros` es cuánto se acorta a los costados, para no meterse en unas mangas anchas, y `nuca`, cuánto baja más atrás: si no, se le veía el corte de abajo. */
const melena = (abajo: number, o: { arriba?: number; abre?: number; grueso?: number; vuelo?: number; onda?: number; hombros?: number; nuca?: number } = {}): Forma => {
  const { arriba = 5, abre = 60, grueso = 1.9, vuelo = 0, onda = 0, hombros = 0, nuca = 0 } = o;
  return (u, v) => {
    const ida = u < 0.5, t = ida ? 2 * u : 2 - 2 * u, giro = ((abre + (360 - 2 * abre) * t) * Math.PI) / 180, mecha = Math.abs(Math.sin(giro * 4.5 + 0.5 * Math.sin(v * 5)));
    const g = grueso * raiz(1 - Math.abs(2 * t - 1) ** 10) * raiz(1 - (1 - Math.min(1, v / 0.16)) ** 2);
    const y = abajo + (arriba - abajo) * v + (1 - v) * (hombros * suave(-0.7, -0.3, Math.cos(giro)) - nuca * suave(-0.1, -0.8, Math.cos(giro))) - (1 - v) ** 3 * 1.7 * (mecha - 0.5) + (1 - v) * 1.4 * Math.abs(Math.cos(giro)) ** 3;
    // Baja pegado a la cabeza, se mete hacia el cuello y en las puntas vuelve a salir.
    const sale = vuelo * (1 - v) ** 2 * 2 + onda * Math.sin(y * 0.95) * suave(1, 0.8, v) - 0.6 * suave(0.6, 1, v) - 1.5 * suave(-3, -14, y) + 0.8 * suave(-14, -18, y), r = ida ? g * (1 + 0.4 * (mecha - 0.7) * suave(1, 0.75, v)) : -g;
    return [(12.9 + sale + r) * Math.sin(giro), y, (12.2 + sale + r) * Math.cos(giro) - 0.3];
  };
};

/** Cómo termina cada pelo corto: la frente, la patilla, atrás de la oreja y la nuca. */
export const CORTO = [6.9, 6.4, 3.4, 2.4, -7.6, -9.6, -10.2, -9.6, -7.6, 2.4, 3.4, 6.4];
const RULOS: readonly Bola[] = Array.from({ length: 46 }, (_, i): Bola => {
  // Repartidos parejo sobre la cabeza, en espiral.
  const y = 1 - (i + 0.5) / 30, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996;
  return [r * Math.sin(a) * 13.6, y * 13 + 1.6, r * Math.cos(a) * 12.4 - 0.6, 3.9 + 0.5 * Math.sin(i * 7)];
}).filter(([, y, z]) => y > (z > 5 ? 7 : -6));
const vetas = (k: number, alto = 0.3): Corte["peina"] => (_x, y, _z, u) => alto * Math.cos(TAU * k * u) * suave(13, 7, y);

/** Un surco finito en `x0`, del frente a la coronilla: la raya del peinado. */
const surco = (x: number, z: number, x0: number, desde = -5): number => 1.6 * Math.exp(-(((x - x0) / 0.75) ** 2)) * suave(desde, desde + 5, z);
const PEINADO_DE_LADO = (x: number, y: number, z: number): number => (y > 2 ? 0.34 * Math.cos(z * 1.15 + x * 0.25) * suave(-7, -4, x) + 0.8 * suave(-6, -1, x) * suave(4, 9, y) - surco(x, z, -6.6) : 0);

const CORTES: Readonly<Record<string, Corte>> = {
  raya: { linea: CORTO, grosor: 2.1, peina: PEINADO_DE_LADO },
  jopo: { linea: [7.6, 7, 3.6, 2.4, -7.6, -9.6, -10.2, -9.6, -7.6, 2.4, 3.6, 7], bolas: [[-9.5, 11.6, 5, 5], [-4.5, 13, 6, 5.6], [1.5, 12.6, 6, 5.6], [7, 11, 4.6, 5.2]], peina: (x, y) => 0.3 * Math.cos(x * 1.5) * suave(3, 7, y) },
  puntas: { linea: [6.6, 5.2, 3.2, 2.4, -7.6, -9.6, -10.2, -9.6, -7.6, 2.4, 3.2, 5.2], peina: vetas(12) },
  mechon: { linea: [6.4, 6.6, 3.4, 2.4, -7.6, -9.6, -10.2, -9.6, -7.6, 2.4, 2.6, 5], grosor: 2.2, peina: (x, y, z) => (y > 1 ? 0.45 * Math.cos(x * 0.95 + z * 0.75) : 0) },
  cortina: { linea: [7.8, 4.4, -5.4, -7.2, -8, -8.6, -8.6, -7.6, -5, -1.6, 0.4, 5], grosor: 2.3, peina: (x, y, z, u) => 0.3 * Math.cos(TAU * 13 * u) * suave(13, 8, y) - surco(x, z, -4.6) * suave(2, 6, y) },
  melena: { linea: [8.4, 5.8, 2, 0, -3, -6, -6, -6, -3, 0, 2, 5.8], grosor: 2.3, peina: (x, y, z, u) => 0.28 * Math.cos(TAU * 13 * u) * suave(13, 8, y) - surco(x, z, -3.4) },
  flequillo: { linea: [5.6, 5.4, 3.6, 2, -7.6, -9.6, -10.2, -9.6, -7.6, 2, 3.6, 5.4], grosor: 2.3, peina: vetas(15, 0.42) },
  rulos: { linea: [7.4, 6.6, 2.6, 1.6, -7.6, -9.6, -10.2, -9.6, -7.6, 1.6, 2.6, 6.6], grosor: 1.4, bolas: RULOS },
  ondas: { linea: [8.4, 6, 2, 0, -3, -6, -6, -6, -3, 0, 2, 6], grosor: 2.3, peina: (x, y, z, u) => 0.45 * Math.cos(TAU * 9 * u + y * 0.8) * suave(13, 8, y) - surco(x, z, -1.4) },
  alto: { linea: [6.8, 6.6, 4, 2.8, -6.6, -8.8, -9.4, -8.8, -6.6, 2.8, 4, 6.6], grosor: 1.1 },
  revuelto: { linea: [6.4, 5.6, 2.8, 2, -7.6, -9.6, -10.2, -9.6, -7.6, 2, 2.8, 5.6], grosor: 2.1, peina: vetas(9, 0.6) },
  trenzas: { linea: [8, 5.6, 2.8, 1.4, -6.6, -8.8, -9.4, -8.8, -6.6, 1.4, 2.8, 5.6], grosor: 2, peina: (x, y, z, u) => 0.26 * Math.cos(TAU * 15 * u) * suave(13, 8, y) - surco(x, z, 0, -9) },
  // Tirante hacia dos rodetes, con la frente despejada y la raya al medio. Es de un personaje a medida (`a-medida-piezas.ts`).
  "trenzas rodetes": { linea: [10.7, 9, 4.4, 1, -6.6, -8.8, -9.4, -8.8, -6.6, 1, 4.4, 9], grosor: 0.95, peina: (x, y, z) => 0.17 * Math.cos(15 * Math.atan2(y - 11, z + 0.6)) * suave(1.5, 5, Math.abs(x)) - surco(x, z, 0, -7) * 0.5 },
  // La raya al medio y la frente despejada ahí, donde se abre su flequillo. También es de un personaje a medida.
  "ondas flequillo": { linea: [10.8, 7.8, 2, 0, -3, -6, -6, -6, -3, 0, 2, 7.8], grosor: 2.2, peina: (x, _y, z) => -0.4 * surco(x, z, 0) },
  // Con la vincha y con los auriculares el pelo se ve entero.
  vincha: { linea: CORTO, grosor: 1.7, peina: (x, y, z, u) => 0.25 * Math.cos(TAU * 13 * u) * suave(13, 7, y) + 1.6 * suave(6, 12, y) },
  auriculares: { linea: CORTO, grosor: 1.7, peina: PEINADO_DE_LADO },
};
/** El que asoma debajo de un gorro. */
const BAJO_GORRO: Corte = { linea: [5.8, 5.2, 2.4, 1.8, -7.8, -9.8, -10.4, -9.8, -7.8, 1.8, 2.4, 5.2], grosor: 1.3, peina: vetas(14, 0.22) };

/** Un mechón apoyado en el casco: por dónde pasa (`u`, `v`), qué tan grueso es y cuánto se levanta en cada punto. */
const mechon = (f: Forma, paso: readonly (readonly [u: number, v: number, r: number, sale: number])[]): Forma => tubo(paso.map(([u, v, r, sale]) => {
  const p = f(u, v), l = Math.hypot(...p);
  return [...p.map((x) => x * (1 + sale / l)), r] as unknown as [number, number, number, number];
}), 0.75, 0.2);

/** Puntas de pelo: de dónde sale cada una, hacia dónde va y qué tan gruesa es. */
function puntas(t: Taller, lista: readonly (readonly [number, number, number, number, number, number, number])[]): void {
  t.tinta = TINTA.pelo;
  for (const [x, y, z, dx, dy, dz, r] of lista) t.superficie(tubo([[x, y, z, r], [x + dx * 0.36, y + dy * 0.45, z + dz * 0.36, r * 0.74], [x + dx * 0.74, y + dy * 0.8, z + dz * 0.72, r * 0.42], [x + dx, y + dy, z + dz, 0.1]], 1, 0.06), t.fino ? 8 : 5, t.fino ? [0, 0.12, 0.34, 0.58, 0.8, 1] : [0, 0.3, 1]);
}

/** Lo que algunos suman al casco. */
const SUMAN: Readonly<Record<string, (t: Taller, s: Craneo) => void>> = {
  puntas: (t) => {
    // Tres filas de picos peinados hacia un lado, y el flequillo también en picos.
    puntas(t, [-9.2, -3.2, 2.8, 8.4].flatMap((x, i) => [[x - 1.4, 9 - Math.abs(x) * 0.16, 6.4, 5.4, 9 - (i % 2), 3, 4.5], [x, 10 - Math.abs(x) * 0.18, -0.4, 5.4, 9.4 + (i % 2), -0.6, 4.7], [x - 1, 8 - Math.abs(x) * 0.18, -6.6, 4.6, 8.4, -4, 4.4]] as const));
    puntas(t, [-10.4, -5.8, -0.8, 4.2, 8.8].map((x) => [x, 9.6 - Math.abs(x) * 0.1, 11.2 - Math.abs(x) * 0.42, 1.8, -5.6 + Math.abs(x) * 0.12, 1.9, 3.1] as const));
  },
  mechon: (t, s) => {
    // Las mechas claras siguen el peinado, casi al ras.
    const f = casco(s, CORTES.mechon!);
    t.tinta = TINTA.peloClaro;
    for (const u of [-0.21, -0.12, -0.03, 0.06, 0.15]) t.superficie(mechon(f, [[u - 0.1, 0.96, 0.5, -0.1], [u - 0.06, 0.7, 0.95, 0], [u + 0.01, 0.4, 1, 0], [u + 0.06, 0.12, 0.6, 0.1]]), 6, 7);
  },
  flequillo: (t) => puntas(t, [[0.8, 13.6, 0, 3.4, 4.4, 0.6, 1.25], [0.4, 13.6, 0, -2.2, 2.8, 0.4, 1]]),
  alto: (t) => t.superficie((u, v) => {
    const p = bulto([0.4, 10.4, -0.4], [13.7, 7.6, 12.7], 0.55, 0.78)(u, v), raya = 0.32 * Math.cos(p[0] * 1.35 + p[1] * 0.75);
    return [p[0] * (1 + raya / 14), p[1] + (p[1] > 14 ? raya * 0.6 : 0), p[2] * (1 + raya / 13)];
  }, 44, t.fino ? [0.22, 0.3, 0.4, 0.5, 0.6, 0.68, 0.75, 0.82, 0.9, 1] : [0.25, 0.5, 0.7, 0.84, 1]),
  revuelto: (t) => puntas(t, Array.from({ length: 27 }, (_, i) => {
    // Mechones gruesos que salen de costado, cada uno para donde quiere.
    const y = 1 - (i + 0.4) / 18, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + 0.5, x = r * Math.sin(a), z = r * Math.cos(a), k = 6.4 + 1.2 * Math.sin(i * 5.3), g = 5 * Math.sign(Math.sin(i * 2.1 + 0.4));
    return [x * 10.6, y * 9.4 + 2, z * 9.6 - 0.6, x * k + z * g, Math.max(0.3, y) * k + 2, z * k - x * g, 5] as const;
  }).filter(([, y, z]) => y > (z > 4 ? 6.4 : -4))),
  trenzas: (t) => {
    for (const l of LADOS) {
      t.huesos = cuelga;
      t.superficie((u, v) => {
        const k = v * 5.5 * Math.PI, p = tubo([[12.8 * l, -14.4, 8.2, 2.1], [14.4 * l, -8, 6.4, 2.6], [14.8 * l, -2, 3, 2.7], [12.6 * l, 3.4, -0.4, 2.6]], 1, 0.08)(u, v), c = [14 * l, 0, 8.4 - 8.8 * v ** 1.3] as const;
        const g = 0.74 + 0.3 * Math.abs(Math.sin(k));
        return [c[0] + (p[0] - c[0]) * g + 0.55 * Math.sin(k + 0.8) * l, p[1], c[2] + (p[2] - c[2]) * g];
      }, 8, 20);
      t.tinta = TINTA.gorro2;
      t.superficie(bulto([12.8 * l, -14.4, 8.2], [1.7, 1, 1.7], 0.6), 9, 5);
      t.tinta = TINTA.pelo;
      t.superficie(tubo([[12.8 * l, -14.6, 8.2, 1], [12.6 * l, -16.4, 8.6, 1.9], [12.6 * l, -18.6, 8.6, 0.2]], 1, 0.12), 7, 4);
      t.huesos = HUESO.cabeza;
    }
  },
};

/** Sus columnas: muchas por afuera, donde están las mechas, y pocas por adentro, donde no se ve. */
const DEL_LARGO = [...parejo(28).map((x) => x / 2), ...parejo(9).slice(1).map((x) => 0.5 + x / 2)];

/** El pelo que cae, si lleva: el de un corte largo o el que asoma debajo de un gorro (`suelto`). El de quien tiene un nombre que pueden llevar los dos llega a la oreja, que le queda a cualquiera. */
function largo(pelo: string, suelto: string): Forma | null {
  if (pelo === "melena") return melena(-9.6, { grueso: 2.3, vuelo: 1 });
  if (pelo === "ondas") return melena(-8.4, { grueso: 2.2, vuelo: 1.5, onda: 0.75 });
  if (pelo === "ondas flequillo") return melena(-17.5, { hombros: 5 });
  if (suelto === "ondulado") return melena(-15.5, { abre: 64, grueso: 1.9, vuelo: 0.6, onda: 0.5 });
  return suelto === "largo" ? melena(-17.5) : suelto === "suelto" ? melena(-6.2, { nuca: 5.4 }) : null;
}

/**
 * El pelo largo con ondas: mechas gruesas que se encajan una con otra, cada una con su vaivén, y se afinan en la punta. Las del costado son
 * más cortas, para que los brazos suban sin tocarlas. Las dos primeras de cada lado son más finas y enmarcan la cara. Sin gorro (`f` es
 * el casco) nacen de la raya, o de la coronilla las de atrás, y bajan de una sola pieza. [grados desde el frente, dónde termina, grosor, vaivén]
 */
const MECHAS = [
  [45, -8.5, 1.9, 0.4], [57, -11.4, 2.5, 2.4], [70, -12.6, 3.1, 1.2], [84, -13, 3.4, 3.4], [99, -14, 3.5, 5.4], [115, -18.6, 3.6, 1.4], [132, -20, 3.6, 3.9], [149, -20.6, 3.6, 0.2], [167, -19.8, 3.7, 2.7],
] as const;
/** Por dónde pasa una mecha sobre el casco: qué parte de su giro lleva, a qué altura va y qué tan gruesa es. */
const DESDE_LA_RAYA = [[0.02, 0.95, 0.08], [0.3, 0.8, 0.75], [0.62, 0.6, 1], [0.88, 0.38, 1.05], [1, 0.18, 1]] as const;
/** Los mismos puntos, repartidos a la misma distancia uno de otro: así un tubo que los sigue no se pliega. */
function parejos(puntos: readonly [number, number, number, number][], n: number): [number, number, number, number][] {
  const largos = [0];
  for (let i = 1; i < puntos.length; i++) largos.push(largos[i - 1]! + Math.hypot(...[0, 1, 2].map((k) => puntos[i]![k]! - puntos[i - 1]![k]!)));
  return Array.from({ length: n }, (_, m) => {
    const d = (largos[largos.length - 1]! * m) / (n - 1), i = Math.max(1, largos.findIndex((x) => x >= d - 1e-6)), a = puntos[i - 1]!, b = puntos[i]!, k = (d - largos[i - 1]!) / (largos[i]! - largos[i - 1]! || 1);
    return a.map((x, e) => x + (b[e]! - x) * k) as [number, number, number, number];
  });
}
function ondular(t: Taller, f?: Forma): void {
  for (const l of LADOS) for (const [grados, abajo, r, va] of MECHAS) {
    if (r < 2 && !t.fino) continue;
    const a = (grados * Math.PI) / 180, giro = va + (l > 0 ? 0 : 0.8), atras = suave(95, 135, grados);
    // Baja en ondas cada vez más anchas y se afina en la punta, que mira para afuera.
    const cae = (k: number): [number, number, number, number] => {
      const onda = (0.1 + 1.3 * k) * Math.sin(k * 8.4 + giro), lejos = 12.2 + 0.9 * suave(0, 0.25, k) + 1.3 * k + 0.9 * k * Math.cos(k * 8.4 + giro) + 0.9 * suave(0.8, 1, k);
      return [l * (lejos * Math.sin(a) + onda * Math.cos(a)), 9.4 + (abajo - 9.4) * k, lejos * 0.96 * Math.cos(a) - onda * Math.sin(a), r * (0.82 + 0.26 * Math.sin(Math.PI * k)) * (1 - 0.62 * suave(0.66, 1, k))];
    };
    const arriba = f ? DESDE_LA_RAYA.map(([parte, v, g]): [number, number, number, number] => { const p = f((l * (parte + (1 - parte) * atras) * grados) / 360, v), q = 1 - (0.35 * r * g) / Math.hypot(...p); return [p[0] * q, p[1] * q, p[2] * q, r * 0.95 * g]; }) : [];
    const desde = f ? 0.42 : 0, puntos = parejos([...arriba, ...Array.from({ length: 9 }, (_, i) => cae(desde + ((1 - desde) * i) / 8))], f ? 13 : 12);
    t.superficie(tubo(puntos, 0.66, 0.05), t.fino ? 9 : 6, t.fino ? (f ? 30 : 24) : 10);
  }
}

/** Los gorros que trae la ropa de un juego (`abrigo.ts`). Los pone ella al bajar: a quien no la usa no le pesan. */
export const DE_LA_ROPA: Record<string, (t: Taller, s: Craneo) => void> = {};

/** Todo lo que va de la frente para arriba, y lo que cuelga. */
export function moldearPelo(t: Taller, s: Craneo, pelo: string, suelto: string): void {
  const parecido = pelo.split(" ")[0]!, corte = CORTES[pelo] ?? CORTES[parecido], cae = largo(pelo, suelto), aparte = nuevas();
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.pelo;
  if (aparte?.pelo[pelo]) return aparte.pelo[pelo](t, s);
  if (corte) t.superficie(casco(s, corte), pelo === "rulos" ? 44 : 36, !t.fino ? LEJOS[t.nivel] : pelo === "rulos" ? 17 : FILAS);
  // Debajo de un gorro se moldea solo el borde. De lejos va más gordo, porque con pocos cortes asomaría la piel.
  else t.superficie(tramo(casco(s, { ...BAJO_GORRO, grosor: 1.3 + 0.15 * t.nivel }), 0, 1, 0, 0.55), t.fino ? 40 : 32, t.fino ? [0, 0.03, 0.1, 0.35, 1] : [0, 0.12, 0.5, 1]);
  if (cae) {
    t.huesos = cuelga;
    t.superficie(cae, t.fino ? DEL_LARGO : 40, t.fino ? [0, 0.03, 0.1, 0.22, 0.42, 0.68, 1] : [0, 0.1, 0.5, 1]);
    if (suelto === "ondulado") ondular(t, corte && casco(s, corte));
    t.huesos = HUESO.cabeza;
  }
  if (suelto === "atado") aparte?.cola(t);
  (SUMAN[pelo] ?? GORROS[pelo] ?? DE_LA_ROPA[pelo] ?? suyas()?.pelo[pelo] ?? suyaNueva("gorros", pelo) ?? (corte ? undefined : GORROS[parecido]))?.(t, s);
}
