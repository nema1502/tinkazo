/**
 * El pelo y los gorros, los veinte de la lista, con volumen. Un pelo es un casco tallado que da la vuelta a la cabeza, más unos
 * mechones; un gorro es una copa con su ala o su doblez, y debajo asoma el pelo. De frente se leen como su dibujo: la raya, el
 * jopo para un lado, los rulos, el pompón.
 */
import { T } from "./colores";
import { H } from "./huesos";
import type { Anillo, Molde, Tela, Tono, V3 } from "./molde";
import { deLaLista, franjas, type Franja, type Telar } from "./telar";

/** El contorno de un casco visto de arriba: cuatro puntas adelante, tres de cada costado y seis atrás. */
const CONTORNO: readonly (readonly [number, number])[] = [[-0.74, 0.96], [-0.27, 1.05], [0.27, 1.05], [0.74, 0.96], [1, 0.56], [1.06, 0.08], [1.01, -0.42], [0.84, -0.82], [0.5, -1.01], [0.17, -1.07], [-0.17, -1.07], [-0.5, -1.01], [-0.84, -0.82], [-1.01, -0.42], [-1.06, 0.08], [-1, 0.56]];
/** De lejos alcanza con ocho. */
const DE_LEJOS = [0, 1, 2, 3, 5, 8, 11, 14];

interface Casco {
  /** Hasta dónde baja: las cuatro puntas del frente, de izquierda a derecha, y las tres de cada costado, de adelante para atrás. */
  readonly frente: readonly [number, number, number, number];
  readonly der: readonly [number, number, number];
  readonly izq?: readonly [number, number, number];
  readonly atras: number;
  /** Cuánto se abre abajo, a los costados y atrás. */
  readonly vuelo?: number;
  readonly gordo?: number;
  readonly alto?: number;
  /** Para dónde se corre la parte de arriba. */
  readonly corre?: readonly [number, number];
  /** Cuánto sube de más hacia un lado y hacia adelante. */
  readonly sube?: readonly [number, number];
  /** Debajo sigue pelo largo: los costados y la espalda bajan más, para que no se vea la piel entre los gajos. */
  readonly cae?: boolean;
}

/** Las hebras del pelo, en cuadritos: una raya oscura en cada pliegue y un brillo arriba en cada lomo, como en la lista. */
const hebras = (t: Telar): Tela => t.pano("hebras", 96, 32, (x, y) => {
  const k = (x / 6) | 0, corte = 13 + ((k * 5) % 7);
  if (x % 12 === 0 && y > 7 + (k % 5) && y < 27 && y !== corte && y !== corte + 1) return T.peloOsc;
  return x % 12 > 4 && x % 12 < 8 && y === 6 + (k % 3) ? T.peloLuz : T.pelo;
});

/**
 * Un casco tallado alrededor de la cabeza. Los costados y la espalda van en gajos: un lomo que sale, un pliegue que entra, y cada
 * gajo termina en punta.
 */
function casco(m: Molde, t: Telar, { frente, der, izq = der, atras, vuelo = 0, gordo = 2, alto = 28.4, corre = [0, 0], sube = [0, 0], cae = false }: Casco): void {
  const lomo = (i: number): number => (i < 4 || !m.fino ? 0 : i % 2 ? 1 : -1), detras = (i: number): boolean => i > 6 && i < 13, van = m.fino ? CONTORNO.map((_, i) => i) : DE_LEJOS;
  const lado = (i: number): number => Math.min((i < 7 ? der[i - 4] : izq[15 - i]) as number, cae ? ([14, 6, 3][i < 7 ? i - 4 : 15 - i] as number) : 99);
  const baja = (i: number): number => (i < 4 ? (frente[i] as number) : (detras(i) ? Math.min(atras, cae ? 1 : 99) : lado(i)) - lomo(i) * 0.9);
  const anillo = (y: (i: number) => number, rx: number, rz: number, k: number, ancho: (i: number) => number = () => 0): V3[] =>
    van.map((i): V3 => {
      const [x, z] = CONTORNO[i] as readonly [number, number];
      return [x * (rx + ancho(i)) + corre[0] * k, y(i), z * (rz + ancho(i)) + corre[1] * k];
    });
  const S = (i: number): number => (CONTORNO[i]?.[0] ?? 0) * sube[0] + (CONTORNO[i]?.[1] ?? 0) * sube[1], V = (i: number): number => (i < 4 ? 0 : vuelo) + lomo(i) * 0.6;
  const filas = [
    ...(m.fino ? [anillo((i) => baja(i) + 0.4, 12.6, 11.4, 0)] : []),
    anillo(baja, 13.2 + gordo * 0.7, 12 + gordo * 0.7, 0, V),
    ...(m.fino ? [anillo((i) => Math.max(17.5, baja(i) + 2.6), 13.4 + gordo, 12.2 + gordo, 0.35, (i) => (i < 4 ? 0 : vuelo * 0.25) + lomo(i) * 0.75)] : []),
    anillo((i) => alto - 4.2 + S(i), 12.1 + gordo * 0.8, 11 + gordo * 0.8, 0.8, (i) => lomo(i) * 0.4),
    anillo((i) => alto - 0.7 + S(i) * 1.2, 7.4, 6.8, 1),
  ], arriba = filas[filas.length - 1] as V3[], tela = hebras(t);
  m.piel(filas, (f) => (f === 0 && m.fino ? T.peloOsc : tela), true, (f, i) => [(van[i] ?? CONTORNO.length) * 6, Math.max(0, Math.min(31, alto - ((filas[f] as V3[])[i % van.length] as V3)[1] + (f === filas.length - 1 ? 0 : 1.4)))]);
  const punta: V3 = [corre[0], alto + 0.3 + (sube[0] ** 2 + sube[1] ** 2) ** 0.5 * 0.5, corre[1]];
  arriba.forEach((q, i) => m.tri(q, arriba[(i + 1) % van.length] as V3, punta, i % 4 === 1 ? T.peloLuz : T.pelo));
}

/** Las patillas, delante de cada oreja. */
function patillas(m: Molde, hasta = 10.4): void {
  for (const s of [-1, 1]) m.tira([[s * 13.5, 18.5, 4.5], [s * 14, 14.5, 4], [s * 13.5, hasta, 3.5]], [[4.5, 2], [3.5, 1.8], [1.4, 0.8]], [0, 0, s], T.pelo);
}

/** Un mechón con lomo. `ancho` y `grueso` son los del medio: en la punta termina en filo. */
function mechon(m: Molde, puntos: readonly V3[], ancho: number, grueso: number, lado: V3, tono: number = T.pelo, raiz = 0.75): void {
  const n = puntos.length - 1;
  m.tira(puntos, puntos.map((_, i) => (i === n ? [0.3, 0.3] : i === 0 ? [ancho * raiz, grueso * raiz] : [ancho, grueso])), lado, tono);
}

/** El pelo que cae: hasta la mandíbula si es suelto y hasta los hombros si es largo. Va atrás y a los costados, y deja la cara libre. */
function melena(m: Molde, largo: boolean): void {
  const y = largo ? -5 : 1.8;
  // Cae derecho y pegado a la cabeza, y recién en la punta se abre un poco. Los gajos se pisan, así no se ve la piel entre medio.
  for (const [x, z, ancho, baja, tono] of [[0, -11.6, 12.6, -0.8, T.peloLuz], [-8.6, -9.6, 11.4, 0.4, T.pelo], [8.6, -9.6, 11.4, 0.4, T.pelo]] as const) {
    m.tira([[x * 0.9, 18.5, z * 0.86], [x * 1.08, 12, z * 1.1], [x * 1.1, y + 6, z * 1.12], [x * 1.1, y + baja, z * 1.16]], [[ancho, 4.5], [ancho, 5], [ancho * 0.94, 4.5], [ancho * 0.46, 2]], [1, 0, x === 0 ? 0 : -Math.sign(x) * 0.7], tono);
  }
  for (const s of [-1, 1]) {
    m.tira([[s * 12.5, 18.5, -2.5], [s * 14, 12, -3], [s * 14.5, y + 6, -2.5], [s * 15, y + 0.6, -2]], [[11, 3.5], [11.5, 4], [10.5, 4], [5, 1.6]], [0, 0, s], T.pelo);
    m.tira([[s * 12, 19, 5], [s * 14, 13.5, 5], [s * 14, y + 8, 4.5], [s * 13.5, y + 2.5, 5]], [[5.5, 2.5], [6, 3.5], [5, 3], [1.4, 0.9]], [s * 0.35, 0, s], T.peloLuz);
  }
}

/** El pelo que asoma de un gorro: las patillas y la nuca, o más abajo si es de los que caen. */
function asoma(m: Molde, cae: boolean): void {
  const lomo = (i: number): number => (i < 4 ? 0 : i % 2 ? 1 : -1), lados = cae ? [14, 6, 3] : [15.4, 12.4, 9.4], baja = (i: number): number => (i < 4 ? 19.2 : i > 6 && i < 13 ? (cae ? 1 : 5) : (lados[i < 7 ? i - 4 : 15 - i] as number)) - lomo(i) * 0.9;
  const fila = (y: (i: number) => number, rx: number, rz: number, k: number): V3[] => (m.fino ? CONTORNO.map((_, i) => i) : DE_LEJOS).map((i): V3 => {
    const [x, z] = CONTORNO[i] as readonly [number, number];
    return [x * (rx + lomo(i) * k), y(i), z * (rz + lomo(i) * k)];
  });
  m.piel([...(m.fino ? [fila(baja, 12.4, 11.2, 0)] : []), fila(baja, 14, 12.8, 0.5), fila(() => 20.4, 13, 12, 0)], (f, i) => (f === 0 && m.fino ? T.peloOsc : i % 4 === 2 ? T.peloLuz : T.pelo));
}

/* ------------------------------------------------------------------------------------------------ los gorros */

/** La copa de un gorro: varios anillos y su tapa. */
function copa(m: Molde, anillos: readonly Anillo[], tono: Tono | ((f: number, c: number) => Tono), tapa: Tono): void {
  m.vuelta(anillos, tono, { bisel: 0.42, arriba: tapa, abajo: T.gorroOsc });
}

/** El ala de una gorra: sale para adelante, un poco curva. `giro` es para dónde apunta. */
function visera(m: Molde, giro: number, largo = 11.5): void {
  m.sinSombra = true;
  m.en([0, 20.6, 0], [0, giro, 0], () => {
    const n = m.fino ? 5 : 3, fila = (k: number, y: number): V3[] => Array.from({ length: n }, (_, i): V3 => {
      const a = (i / (n - 1) - 0.5) * 2, x = a * (11.6 - k * 1.8), base = 13.6 - a * a * 4.6;
      return [x, y - a * a * 1.9 - k * 1.1, base + k * largo * (1 - a * a * 0.42)];
    });
    const [a, b, c, d] = [fila(0, 1), fila(1, 1), fila(1, 0), fila(0, 0)];
    m.piel([a, b].reverse(), T.gorroDet, false);
    m.piel([b, c].reverse(), T.gorroOsc, false);
    m.piel([c, d].reverse(), T.gorroOsc, false);
  });
  m.sinSombra = false;
}

type Hace = (m: Molde, t: Telar, cae: boolean) => void;
const llamita = (t: Telar): ReturnType<Telar["pano"]> => t.pano("gorra llama", 16, 10, deLaLista("pelos", "gorra", 11, 0, { 2: T.gorroDet }, () => T.gorro));

const copaDeGorra: readonly Anillo[] = [[19.2, 14.9, 14.3], [24, 15, 14.4], [28.8, 12.7, 12.1], [31.8, 7.4, 7]];

export const PELOS: Readonly<Record<string, Hace>> = {
  raya(m, t, cae) {
    casco(m, t, { frente: [19.6, 21.4, 21.2, 20], der: [16.4, 12.4, 9], atras: 4.2, corre: [0.6, 0], cae });
    if (!cae) patillas(m);
    mechon(m, [[-6.5, 27, 9.5], [0.5, 26.5, 13], [8.5, 24, 13], [14.5, 18, 8.5]], 6.5, 4, [0, 1, 0.2], T.peloLuz);
    mechon(m, [[-7, 27, 10], [-11.5, 24.5, 12], [-15, 17.5, 8]], 5, 3.5, [0, 1, 0.2]);
  },
  jopo(m, t, cae) {
    casco(m, t, { frente: [20.6, 21.2, 21, 20], der: [16.6, 12.4, 9], atras: 4.2, corre: [-1.2, 0.5], alto: 28.6, sube: [-1, 0.8], cae });
    if (!cae) patillas(m);
    // El jopo sale de la derecha, sube y se va para la izquierda, en tres mechones que se pisan.
    mechon(m, [[13.5, 20.5, 8], [8.5, 25, 13], [-1, 27.5, 15.5], [-10, 28, 14], [-17.5, 26, 10.5]], 7.5, 6, [0.1, 1, 0.35], T.peloLuz, 0.5);
    mechon(m, [[13, 23.5, 4.5], [5.5, 28.5, 9.5], [-4.5, 31, 10.5], [-13, 31, 8.5], [-18.5, 28.5, 5]], 8, 6.5, [0, 0.8, 0.6], T.pelo, 0.5);
    mechon(m, [[11, 26, -1], [1, 30.5, 2.5], [-9, 31.5, 1.6], [-16, 28.5, -1.6]], 8.5, 5.5, [0, 0.3, 1], T.peloLuz, 0.5);
  },
  puntas(m, t, cae) {
    casco(m, t, { frente: [19.4, 21, 21, 19.8], der: [16.4, 12.4, 9], atras: 4.2, alto: 27.8, cae });
    if (!cae) patillas(m);
    // Cinco gajos que nacen adelante y terminan en punta para arriba, y otra hilera atrás.
    for (const [x, z, dx, alto, luz] of [[-9.4, 7, -3, 33, 1], [-4.6, 9.2, -1.6, 35, 0], [0.6, 9.6, 0.4, 36, 1], [5.8, 8.8, 2, 35, 0], [10, 6.4, 4, 32.6, 1], [-7, -1, -2.4, 33.4, 0], [0, 0, 0, 34.6, 0], [7, -1, 2.8, 33.2, 1], [0, -8, 0, 31, 1]] as const) {
      mechon(m, [[x * 0.94, 22.5, z + 1.6], [x + dx * 0.3, 28, z + 1.8], [x + dx + 1.4, alto, z - 2.5]], 7, 6, [1, 0, 0], luz ? T.peloLuz : T.pelo, 0.85);
    }
    for (const x of [-9, -3, 3, 8.5]) mechon(m, [[x, 24.5, 12.5], [x + 0.3, 21.5, 14], [x - 0.6, 18, 13]], 6, 3, [1, 0, 0]);
  },
  mechon(m, t, cae) {
    casco(m, t, { frente: [20, 21.4, 21, 19.4], der: [16.4, 12.4, 9], atras: 4.2, corre: [0.4, 0.3], alto: 28.8, cae });
    if (!cae) patillas(m);
    mechon(m, [[-8, 28.5, 6], [0, 29, 12.5], [8.5, 25.5, 14], [15, 19, 9]], 6, 4.5, [0, 1, 0.3], T.peloLuz);
    mechon(m, [[-11, 27.5, 7.5], [-4, 26.5, 13.5], [3.5, 23, 15], [7.5, 18.5, 13.5]], 5.5, 4, [0, 1, 0.3]);
    mechon(m, [[-12, 26, 7], [-10.5, 23, 13], [-7.5, 18.5, 14]], 4.5, 3, [1, 0.4, 0], T.peloLuz);
  },
  cortina(m, t, cae) {
    casco(m, t, { frente: [15.6, 22.4, 22, 17.4], der: [3.4, 1.8, 1.4], izq: [10, 8, 6], atras: 2.4, vuelo: 1, gordo: 2.2, cae });
    mechon(m, [[-3.5, 28, 10.5], [3.5, 27, 14.5], [11.5, 20.5, 13], [15, 9.5, 8], [14.5, 3, 7.5]], 6.5, 4, [0.6, 1, 0], T.peloLuz);
    mechon(m, [[-4, 28, 10.5], [-10, 24.5, 13], [-14.5, 15.5, 8.5]], 6, 4, [0.3, 1, 0]);
  },
  melena(m, t, cae) {
    casco(m, t, { frente: [16, 22.6, 22.6, 16], der: [2.8, 1.8, 1], atras: 0.4, vuelo: 1.5, gordo: 2.2, cae });
    mechon(m, [[1.2, 28.5, 10], [7.5, 25.5, 14], [13.5, 16.5, 10.5], [15.5, 5.5, 7.5], [13.5, 1, 7]], 6, 4, [0.6, 1, 0], T.peloLuz);
    mechon(m, [[0.8, 28.5, 10], [-6.5, 26, 14], [-13.5, 17.5, 11], [-15.5, 6.5, 7.5], [-13.5, 1.4, 7]], 6.5, 4, [-0.6, 1, 0]);
  },
  flequillo(m, t, cae) {
    casco(m, t, { frente: [19.2, 19, 19, 19.2], der: [13, 11.4, 9], atras: 4.6, gordo: 2.4, alto: 28.8, cae });
    for (const [x, l] of [[-10, 18.5], [-5, 17.5], [0.2, 18], [5.5, 17.5], [10.5, 19]] as const) mechon(m, [[x * 0.86, 26.5, 10.5], [x, 23, 14.5], [x * 1.02, l, 13.5]], 6, 3, [1, 0, 0], x % 2 ? T.pelo : T.peloLuz, 0.8);
    mechon(m, [[0.6, 27.5, 1], [1.4, 31, 0.6], [5, 32.5, 0]], 2.5, 2, [0, 0, 1]);
  },
  rulos(m, t, cae) {
    casco(m, t, { frente: [20.4, 21.6, 21.6, 20.4], der: [15, 12.4, 10], atras: 7.4, gordo: 1.4, alto: 27.6, cae });
    const R: readonly (readonly [number, number, number, number, number?])[] = [
      [-11.6, 23, 8.4, 5.6], [-4.4, 25.2, 11.6, 5.4, 1], [3.6, 25, 11.8, 5.6], [10.8, 23.4, 8.8, 5.6, 1], [-15.4, 17.4, 2, 5.2, 1], [15.4, 17.4, 2, 5.2], [-9.6, 28.6, 3.6, 6], [0.4, 30.4, 4.6, 6.2, 1], [9.4, 28.4, 3.4, 6],
      ...(m.fino ? [[-13.4, 22, -6, 6.2], [13.4, 22, -6, 6.2, 1], [-5.6, 28.4, -6, 6.4, 1], [5.8, 28.2, -6, 6.4], [0, 22, -12, 6.6, 1], [-9.4, 14, -10.6, 5.8, 1], [9.4, 14, -10.6, 5.8], [0, 11, -13, 5.8]] as const : [[0, 22, -8, 11]] as const),
    ];
    for (const [i, [x, y, z, r, luz]] of R.entries()) m.bola([x, y, z], r, r * 0.94, r, luz ? T.peloLuz : T.pelo, i * 1.7);
  },
  ondas(m, t, cae) {
    casco(m, t, { frente: [16.6, 22, 22.4, 16.6], der: [4.4, 3, 2.4], atras: 1.6, vuelo: 3, gordo: 2.2, cae });
    for (const s of [-1, 1]) {
      mechon(m, [[s * 1.4 - 0.6, 28, 10], [s * 8, 25.5, 14], [s * 14.5, 17.5, 10], [s * 14.5, 10.5, 8.5], [s * 18.5, 4.5, 6.5]], 6, 4, [s * 0.7, 1, 0], s < 0 ? T.peloLuz : T.pelo);
      mechon(m, [[s * 14, 24.5, 1.6], [s * 18, 16, 0.6], [s * 18.5, 9, 0], [s * 22, 3, -1]], 7.5, 4.5, [0, 0, 1], s < 0 ? T.pelo : T.peloLuz);
    }
  },
  alto(m, t, cae) {
    casco(m, t, { frente: [20.6, 21, 21, 20.6], der: [16.6, 13, 10], atras: 5, gordo: 1.2, alto: 30.4, corre: [-0.4, 1], sube: [0, 2.4], cae });
    if (!cae) patillas(m);
    for (const [i, x] of [-9.5, -4.5, 0.4, 5.5, 10].entries()) mechon(m, [[x * 0.96, 22, 12.5], [x * 1.05 - 0.6, 27.5, 15], [x * 0.98 - 1.4, 32.5, 13], [x * 0.8 - 1, 33.5, 5]], 7.5, 4, [1, 0, 0], i % 2 ? T.pelo : T.peloLuz, 0.8);
  },
  revuelto(m, t, cae) {
    casco(m, t, { frente: [19.4, 21, 20.6, 19.4], der: [16, 12.4, 9], atras: 4.6, alto: 27.8, cae });
    if (!cae) patillas(m);
    // Mechones para todos lados, desde el medio de la cabeza: cada uno con su rumbo, su altura y su largo.
    for (const [giro, alza, largo] of [[-0.75, 0.98, 23], [-0.2, 1.08, 24], [0.45, 1.05, 25], [0.95, 0.85, 22], [-1.2, 0.62, 22], [1.3, 0.5, 21], [-1.45, 0.2, 21], [1.55, 0.1, 20], [-2.3, 0.75, 22], [2.2, 0.8, 23], [3.1, 0.5, 22], [-2.4, 0.05, 21], [2.4, 0, 20]] as const) {
      const en = (k: number, sube: number): V3 => [Math.sin(giro) * Math.cos(alza) * largo * k, 15 + Math.sin(alza + sube) * largo * k * 0.92, Math.cos(giro) * Math.cos(alza) * largo * k * 0.94];
      mechon(m, [en(0.55, 0), en(0.8, 0.1), en(1.05, 0)], 7.5, 6, [Math.cos(giro), 0.2, -Math.sin(giro)], largo % 2 ? T.peloLuz : T.pelo);
    }
    for (const [x, d] of [[-9.5, -1.4], [-4, 0.8], [1.6, -1], [6.5, 1], [10.5, 0.4]] as const) mechon(m, [[x, 24.5, 11.5], [x + d * 0.4, 21.5, 14.5], [x + d, 18, 13.5]], 5, 3, [1, 0, 0]);
  },
  gorra(m, t, cae) {
    asoma(m, cae);
    copa(m, copaDeGorra, T.gorro, T.gorro);
    m.frente(copaDeGorra.slice(0, 3), 0.42, llamita(t));
    m.bola([0, 32, 0], 1.7, 1, 1.7, T.gorroDet);
    visera(m, -0.22);
  },
  reves(m, t, cae) {
    asoma(m, cae);
    const frente = t.pano("gorra reves", 16, 10, (x, y) => {
      const k = (x - 7.5) ** 2 / 32 + (y - 9.5) ** 2 / 34;
      return k > 1.25 ? T.gorro : k > 0.8 ? T.gorroOsc : y > 7 ? (x % 2 ? T.gorroOsc : T.gorroDet) : T.pelo;
    });
    copa(m, copaDeGorra, T.gorro, T.gorro);
    m.frente(copaDeGorra.slice(0, 3), 0.42, frente);
    m.bola([0, 32, 0], 1.7, 1, 1.7, T.gorroDet);
    visera(m, 2.5, 12);
  },
  sombrero(m, t, cae) {
    asoma(m, cae);
    const cinta = t.pano("sombrero cinta", 88, 4, franjas([[1, T.tres], [2, T.gorroDet], [1, T.tres]]));
    m.vuelta([[20.6, 14, 13.4], [24.2, 13.8, 13.2], [28.6, 12.2, 11.2], [31.4, 9.8, 8.8]], (f) => (f === 0 ? cinta : T.gorro), { bisel: 0.42 });
    // La copa hundida al medio, como en un sombrero de verdad.
    const c = [[-6.4, -8.8], [-9.8, -5], [-9.8, 5], [-6.4, 8.8], [6.4, 8.8], [9.8, 5], [9.8, -5], [6.4, -8.8]].map(([x, z]): V3 => [(x as number) * 0.92, 31.4, (z as number) * 0.92]);
    c.forEach((a, i) => m.tri(a, c[(i + 1) % 8] as V3, [0, 28.8, 0], T.gorroOsc));
    const n = m.fino ? 12 : 8, ala = (r: number, y: number, cae: number): V3[] => Array.from({ length: n }, (_, i): V3 => {
      const a = (i / n) * Math.PI * 2, x = -Math.sin(a), z = -Math.cos(a);
      return [x * r, y + (x * x - 0.55) * cae, z * r * 0.94];
    });
    m.sinSombra = true;
    m.piel([ala(13.2, 19.8, 0), ala(23, 19.6, 3.4), ala(23.2, 20.8, 3.4), ala(13.2, 21.4, 0)], (f) => (f === 0 ? T.gorroOsc : T.gorro));
    m.sinSombra = false;
  },
  boina(m, _t, cae) {
    asoma(m, cae);
    m.en([0, 0, 0], [0, 0, -0.1], () => {
      m.vuelta([[18.6, 14.2, 13.6], [20.6, 14.5, 13.9]], T.gorroDet, { bisel: 0.42, abajo: T.gorroOsc });
      m.vuelta([[20.6, 14.7, 14.1], [23.4, 18.6, 17, 0, 1.6], [27, 17, 15.6, 0, 2.2], [29.4, 9, 8.4, 0, 2]], T.gorro, { bisel: 0.5, arriba: T.gorro, abajo: T.gorroOsc });
      m.tira([[2, 29, 0], [2.5, 31, 0], [3.5, 32.5, 0]], [[2, 2], [1.7, 1.7], [1.3, 1.3]], [1, 0, 0], T.gorroDet, false);
    });
  },
  chulo(m, t, cae) {
    asoma(m, cae);
    const guarda: readonly Franja[] = [[1, T.tres], ["zigzag", T.gorro, T.gorroDet], [1, T.gorroDet], [1, T.tres]];
    const banda = t.pano("chulo banda", 88, 7, franjas(guarda)), alto = t.pano("chulo alto", 80, 12, franjas([[4, T.gorro], [1, T.gorroDet], [1, T.tres], [1, T.gorro], ["triangulos", T.gorro, T.gorroDet], [2, T.gorroDet]]));
    m.vuelta([[18.4, 15, 14.4], [24.6, 14.8, 14.2]], banda, { bisel: 0.42, abajo: T.gorroOsc });
    m.vuelta([[24.6, 14.6, 14], [28.4, 12, 11.4], [32, 7.2, 6.8], [34.4, 3, 3]], alto, { bisel: 0.42, arriba: T.gorro });
    m.hueso = H.cuelga;
    m.bola([0, 37, 0], 4.5, 4, 4.5, T.gorroDet, 0.4);
    m.hueso = H.cabeza;
    const oreja = t.pano("chulo oreja", 10, 11, franjas([[5, T.gorro], ["cuadros", T.gorro, T.gorroDet], [1, T.tres], [3, T.gorro]]));
    for (const s of [-1, 1]) {
      m.tira([[s * 14.5, 20.5, 0.6], [s * 15.5, 14, 0.6], [s * 15, 8.5, 0.8]], [[11.5, 1.8], [10.5, 1.9], [5, 1.6]], [0, 0, s], oreja, false);
      m.tira([[s * 15, 9, 0.8], [s * 15.5, 4, 1.4], [s * 15, 0.4, 2]], [[1.3, 1.3], [1.2, 1.2], [1.2, 1.2]], [0, 0, 1], T.tres, false);
      m.bola([s * 15, -0.6, 2], 1.6, 2, 1.6, T.gorroDet);
    }
  },
  lana(m, t, cae) {
    asoma(m, cae);
    const doblez = t.pano("lana doblez", 92, 6, (x, y) => (y === 0 || y === 5 ? T.gorroDet : x % 4 === 0 ? T.gorroOsc : T.gorroDet));
    const punto = t.pano("lana punto", 84, 10, (x) => (x % 7 === 0 ? T.gorroOsc : T.gorro));
    m.vuelta([[18.6, 14.9, 14.3], [19.6, 15.8, 15.2], [23.4, 15.8, 15.2], [24.4, 14.6, 14]], doblez, { bisel: 0.42, abajo: T.gorroOsc });
    m.vuelta([[23.6, 14.6, 14], [28, 12.6, 12], [31.2, 7.4, 7]], punto, { bisel: 0.42, arriba: T.gorro });
  },
  vincha(m, t, cae) {
    PELOS.raya?.(m, t, cae);
    const faja = t.pano("vincha", 92, 5, franjas([[1, T.gorroDet], ["triangulos", T.gorro, T.gorroDet], [1, T.tres]]));
    m.vuelta([[18.6, 16.2, 15.4], [23, 16, 15.2]], faja, { bisel: 0.44, arriba: T.gorroOsc, abajo: T.gorroOsc });
    m.bola([14, 20.5, -8.5], 2, 2, 2, T.gorro);
    mechon(m, [[14.5, 20.5, -8.5], [17.5, 15.5, -10.5], [17, 9, -11]], 3.5, 1.4, [0.6, 0, 0.8], T.gorro);
    mechon(m, [[14, 20.5, -9], [14.5, 15, -13], [12.5, 10.5, -14.5]], 3, 1.4, [0.8, 0, -0.6], T.gorroDet);
  },
  auriculares(m, t, cae) {
    casco(m, t, { frente: [19.8, 20.8, 20.8, 19.8], der: [16, 12.4, 9], atras: 4.2, alto: 28.2, cae });
    if (!cae) patillas(m);
    for (const x of [-7.5, -1.6, 4.5, 9.5]) mechon(m, [[x + 2.5, 27, 9.5], [x + 1, 24, 14], [x - 1.6, 19.5, 13.5]], 6, 3, [1, 0.3, 0], x > 0 ? T.pelo : T.peloLuz);
    const taza = t.pano("auricular", 9, 11, (x, y) => (x < 2 || x > 6 || y < 2 || y > 8 ? T.gorroDet : x === 2 || x === 6 || y === 2 || y === 8 ? T.tinta : T.gorro));
    const arco: V3[] = Array.from({ length: m.fino ? 7 : 5 }, (_, i, { length } = { length: m.fino ? 7 : 5 }): V3 => {
      const a = (i / (length - 1)) * Math.PI;
      return [-Math.cos(a) * 17, 15 + Math.sin(a) * 16, 0.6];
    });
    m.tira(arco, [[3.5, 1.8]], [0, 0, -1], T.gorro, false);
    const taza8: readonly (readonly [number, number])[] = [[-2.8, -5.6], [2.8, -5.6], [4.8, -3.2], [4.8, 3.2], [2.8, 5.6], [-2.8, 5.6], [-4.8, 3.2], [-4.8, -3.2]];
    for (const s of [-1, 1]) m.en([s * 14.4, 12.8, 0.4], [0, (s * Math.PI) / 2, 0], () => {
      m.placa(taza8.map(([x, y]) => [x * 0.86, y * 0.86]), -1, 1.4, T.gorroOsc, T.gorroOsc);
      m.placa(taza8, 1.4, 4, taza, T.gorroDet, true);
    });
  },
  trenzas(m, t) {
    casco(m, t, { frente: [18, 22.6, 22.6, 18], der: [11, 9.4, 7.6], atras: 4, alto: 28.2 });
    for (const s of [-1, 1]) {
      mechon(m, [[s * 0.6, 28, 10], [s * 7, 26, 14], [s * 13.5, 17.5, 10], [s * 15, 11, 5]], 6.5, 3.5, [s * 0.7, 1, 0], s < 0 ? T.peloLuz : T.pelo);
      m.hueso = H.cuelga;
      for (const [i, y] of [9.5, 5, 1, -3].entries()) m.bola([s * (15.5 + i * 0.35), y, 3.5 + i * 0.7], 3.5 - i * 0.22, 3, 3 - i * 0.2, i % 2 ? T.pelo : T.peloLuz, i * 0.52);
      m.vuelta([[-7, 1.9, 1.9, 6.4, s * 16.8], [-5.2, 2.1, 2.1, 6.2, s * 16.8]], T.dos, { lados: 6, abajo: T.dos, arriba: T.dos });
      m.bola([s * 17, -8.5, 6.5], 2, 2, 2, T.pelo);
      m.hueso = H.cabeza;
    }
  },
};

/** El pelo de alguien, con lo que le cae si es suelto o largo. */
export function pelo(m: Molde, t: Telar, cual: string, suelto: string): void {
  m.hueso = H.cabeza;
  if (suelto !== "nada") melena(m, suelto === "largo");
  PELOS[cual]?.(m, t, suelto !== "nada");
}
