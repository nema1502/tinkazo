/**
 * El cuerpo de cada uno: la ropa, los brazos con sus manos, las piernas, los zapatos y lo que lleva encima. Las ocho ropas de la
 * lista con volumen, y sobre cada una su dibujo: la llamita de la polera, los cuadros de la camisa, las rayas del poncho.
 */
import { T } from "./colores";
import { H, M } from "./huesos";
import type { Anillo, Molde, Tela, Tono } from "./molde";
import { altoDeFranjas, deLaLista, franjas, type Franja, type Pintor, type Telar } from "./telar";

const BISEL = 0.36;
/** Lo que da la vuelta el cuerpo, y lo que mide la espalda, en celdas. */
const VUELTA = 62, ESPALDA = 12;

/** Cómo es una manga: sus anillos de arriba y de abajo, y de qué va cada parte. */
interface Manga {
  readonly brazo: Tono;
  readonly antebrazo: Tono;
  readonly puno?: Tono;
  readonly arriba?: readonly Anillo[];
  readonly abajo?: readonly Anillo[];
}
const BRAZO: readonly Anillo[] = [[-M.brazo - 0.45, 3.2, 3.2], [-3, 3.7, 3.8], [0.8, 3.7, 3.8], [2.5, 2, 2.2]];
const ANTEBRAZO: readonly Anillo[] = [[-M.antebrazo + 0.3, 3, 3], [0.5, 3.2, 3.2]];
const PIEL: readonly Anillo[] = [[-M.antebrazo - 0.3, 2.1, 2.3], [0.6, 2.7, 2.8]];

const tronco = (abre: number): readonly Anillo[] => [[-2.8, 9.4 + abre, 7.4 + abre * 0.8], [2, 9.1 + abre * 0.3, 7.2], [8.4, 9.5, 7.2], [13, 9.5, 6.7], [16, 5.8, 4.9]];
const manga = (t: Telar, nombre: string, alto: number, pinta: Pintor): Tela => t.vuelta(nombre, 22, alto, 4, pinta);
const acanalado = (tono: number, raya: number): Pintor => (x) => (((x % 2) + 2) % 2 ? raya : tono);

type Viste = (m: Molde, t: Telar) => Manga;
const ROPAS: Readonly<Record<string, Viste>> = {
  remera(m, t) {
    const A = tronco(0.5), llama = deLaLista("cuerpos", "remera", 21, 36, { 3: T.ropaDet }, () => T.ropa), guarda: readonly Franja[] = [[1, T.dos], ["triangulos", T.ropa, T.dos], [1, T.dos]];
    m.vuelta(A, t.vuelta("remera", VUELTA, 20, ESPALDA, (x, y) => (y > 14 ? franjas(guarda, 15)(x, y) : y > 5 && x > -6 && x < 6 ? llama(x, y) : T.ropa)), { bisel: BISEL, abajo: T.adentro, arriba: T.piel });
    m.vuelta([[14.3, 7.2, 5.9], [16.3, 5.9, 5.1]], T.dos, { bisel: BISEL });
    return { brazo: manga(t, "remera manga", 8, (x, y) => (y > 5 ? T.dos : y === 5 ? (x % 2 ? T.dos : T.ropa) : T.ropa)), antebrazo: T.piel, arriba: [[-M.brazo + 0.6, 4.3, 4.4], [-2.6, 4, 4.1], [0.8, 3.8, 3.9], [2.5, 2, 2.2]], abajo: PIEL };
  },
  campera(m) {
    const A: readonly Anillo[] = [[-2.8, 9.2, 7.2], [-1.4, 10.7, 8.5], [1.4, 10.8, 8.6], [2.5, 9.7, 7.6], [3.7, 10.9, 8.6], [6.5, 10.9, 8.5], [7.6, 9.8, 7.5], [8.8, 10.8, 8.3], [11.8, 10.4, 7.8], [14.4, 7.2, 6.2]];
    m.vuelta(A, (f) => (f > 6 ? T.dos : f === 2 || f === 5 ? T.ropaOsc : T.ropa), { bisel: BISEL, abajo: T.adentro });
    m.vuelta([[13, 8, 7], [15.4, 8.9, 7.9], [17.4, 8.3, 7.4]], T.dos, { bisel: BISEL, arriba: T.adentro });
    m.frente(A, BISEL, T.ropaOsc, 0.2, () => 0.7);
    m.placa([[-1, 9.4], [1, 9.4], [1, 12], [-1, 12]], 8, 9.2, T.crema, T.crema);
    const P = (y: number, r: number): Anillo => [y, r, r + 0.1];
    return { brazo: T.ropa, antebrazo: T.ropa, puno: T.dos, arriba: [P(-6.8, 3.2), P(-5.4, 4.4), P(-3.4, 4.5), P(-2.6, 3.8), P(-1.4, 4.6), P(1, 4.4), P(2.7, 2.2)], abajo: [P(-5, 3), P(-4.2, 4), P(-1.6, 4.2), P(0.4, 3.4)] };
  },
  buzo(m, t) {
    m.vuelta([[-3, 9, 7.1], [-0.8, 9.2, 7.3]], t.vuelta("buzo elastico", VUELTA, 3, ESPALDA, acanalado(T.ropa, T.ropaOsc)), { bisel: BISEL, abajo: T.adentro });
    m.vuelta([[-0.8, 9.6, 7.6], [0.4, 10.3, 8.2], [8, 9.9, 7.6], [13, 9.6, 6.9], [15.8, 6, 5.2]], T.ropa, { bisel: BISEL, abajo: T.ropaOsc, arriba: T.piel });
    // La capucha caída atrás, con su forro, y los cordones.
    m.vuelta([[12.2, 8, 6.6, 0.2], [14.6, 10.3, 9, -1.2], [17, 9.8, 8.8, -1.8], [17.4, 7.4, 6.2, -0.6]], (f) => (f === 2 ? T.dos : T.ropa), { bisel: 0.42, arriba: T.adentro });
    m.vuelta([[6.8, 3.4, 1.4, -8.4], [9.6, 7, 3, -9], [14, 8.2, 3.8, -8.6], [16.4, 6.4, 2.6, -7.8]], T.ropa, { bisel: 0.45, abajo: T.ropaOsc, arriba: T.dos });
    for (const s of [-1, 1]) m.tira([[s * 2.5, 14, 8], [s * 3, 10.5, 8.5], [s * 2.5, 7 + s * 0.5, 9]], [[1.1, 1.1]], [1, 0, 0], T.crema, false);
    const bolsillo = t.pano("buzo bolsillo", 13, 7, (x, y) => (y < 1 || (y === 2 && x % 2) || y === 3 ? T.dos : y > 3 && Math.abs(x - 6) > 5 ? T.ropaOsc : T.ropa));
    m.placa([[-6.6, -0.4], [6.6, -0.4], [6.2, 2.8], [4.4, 6], [-4.4, 6], [-6.2, 2.8]], 7.4, 9.1, bolsillo, T.ropaOsc);
    return { brazo: T.ropa, antebrazo: manga(t, "buzo manga", 7, (x, y) => (y > 4 ? acanalado(T.ropa, T.ropaOsc)(x, y) : y === 3 || y === 1 ? T.dos : T.ropa)), arriba: [[-M.brazo - 0.45, 3.6, 3.7], [-3, 4.1, 4.2], [0.8, 4, 4.1], [2.6, 2.1, 2.3]], abajo: [[-M.antebrazo + 0.2, 2.9, 2.9], [-3.6, 3.7, 3.7], [0.5, 3.6, 3.7]] };
  },
  camisa(m, t) {
    const cuadros = (corre: number): Pintor => (x, y) => {
      const a = (((x + corre) % 6) + 6) % 6, b = y % 6;
      return a === 0 || b === 2 ? T.ropaDet : a === 3 || b === 5 ? T.dos : T.ropa;
    };
    const A = tronco(0.7);
    m.vuelta(A, t.vuelta("camisa", VUELTA, 20, ESPALDA, cuadros(3)), { bisel: BISEL, abajo: T.adentro, arriba: T.piel });
    m.frente(A, BISEL, t.pano("camisa botones", 3, 20, (x, y) => (x === 1 && y % 4 === 1 ? T.crema : T.ropaOsc)), 0.16, () => 1.3);
    for (const s of [-1, 1]) m.en([0, 14.4, 5.2], [-0.42, s * 0.22, 0], () => {
      const p = ([[0.3, 1.9], [0.7, -1], [3.4, -3.2], [6.4, -0.6], [6, 2.3]] as const).map(([x, y]): [number, number] => [x * s, y]);
      m.placa(s > 0 ? p : p.reverse(), -0.6, 1, T.ropa, T.ropaOsc);
    });
    const C = manga(t, "camisa manga", 9, cuadros(2));
    return { brazo: C, antebrazo: T.piel, puno: T.ropaOsc, abajo: PIEL };
  },
  saco(m, t) {
    const A = tronco(0.9);
    m.vuelta(A, t.vuelta("saco", VUELTA, 20, ESPALDA, (x, y) => (y === 16 || y === 18 ? T.dos : y === 17 ? (x % 2 ? T.crema : T.dos) : Math.abs(x) === 30 && y > 3 ? T.ropaOsc : T.ropa)), { bisel: BISEL, abajo: T.adentro, arriba: T.piel });
    // La camisa a rayas que se ve entre las solapas.
    m.frente(A.slice(1), BISEL, t.pano("saco camisa", 10, 20, (_, y) => (y % 3 === 1 ? T.dos : T.crema)), 0.18, (y) => (y > 12 ? 4.9 : y > 6 ? 3.1 : 0.4));
    for (const s of [-1, 1]) {
      m.tira([[s * 5, 16, 5], [s * 5.5, 12, 7.5], [s * 3.5, 7.5, 8], [s * 0.4, 2, 8]], [[2.5, 1.2], [4, 1.3], [3, 1.3], [0.8, 0.8]], [1, 0, 0], T.ropaOsc, false);
      m.placa([[s * 5.6 - 2, 0.2], [s * 5.6 + 2, 0.2], [s * 5.6 + 2, 1.8], [s * 5.6 - 2, 1.8]], 6.6, 8.2, T.ropaOsc, T.ropaOsc);
    }
    m.placa([[4.6, 9.6], [7.2, 9.6], [6.8, 11.4], [5, 11.4]], 6.4, 7.9, T.dos, T.dos);
    m.placa([[-0.8, 0.8], [0.8, 0.8], [0.8, 2.4], [-0.8, 2.4]], 7.6, 8.4, T.tinta, T.tinta);
    return { brazo: T.ropa, antebrazo: T.ropa, puno: T.crema };
  },
  poncho(m, t) {
    const rayas: readonly Franja[] = [[4, T.ropa], [1, T.crema], [1, T.dos], ["zigzag", T.ropaOsc, T.crema], [1, T.dos], [1, T.crema], [1, T.ropa], [2, T.tres], [1, T.ropaOsc], [1, T.ropa], [1, T.dos], [1, T.crema], ["flecos", T.ropa, T.crema]];
    const alto = altoDeFranjas(rayas), tela = t.vuelta("poncho", 92, alto, 14, franjas(rayas));
    m.vuelta([[-3.4, 14.4, 10.6], [3, 13.4, 9.8], [9.6, 12, 8.6], [13.6, 9.8, 7.4], [16.2, 5.8, 5]], tela, { bisel: 0.44, abajo: T.adentro, arriba: T.piel });
    m.vuelta([[14.6, 7, 6.2], [16.6, 6.2, 5.6]], T.tres, { bisel: 0.44 });
    const falda = t.vuelta("poncho manga", 34, 11, 6, franjas(rayas, -4));
    return { brazo: falda, antebrazo: T.ropaOsc, puno: T.crema, arriba: [[-M.brazo - 1.6, 6.4, 6.6], [-2, 5, 5.2], [1.2, 4, 4.2], [2.6, 2, 2.2]] };
  },
  tejido(m, t) {
    const lana: readonly Franja[] = [[4, T.ropa], ["bloques", T.ropa, T.ropaDet], [1, T.dos], ["rombos", T.ropa, T.ropaDet, T.dos], [1, T.dos], [1, T.ropa], ["puntos", T.ropa, T.ropaDet], [1, T.ropa]];
    m.vuelta([[-0.6, 9.8, 7.7], [2, 9.8, 7.6], [8.4, 9.8, 7.5], [13, 9.6, 6.9], [16, 6, 5.1]], t.vuelta("tejido", 64, 19, ESPALDA, franjas(lana)), { bisel: BISEL, abajo: T.ropaOsc, arriba: T.piel });
    m.vuelta([[-3, 9.2, 7.2], [-0.6, 9.3, 7.3]], t.vuelta("tejido elastico", VUELTA, 3, ESPALDA, acanalado(T.dos, T.dosOsc)), { bisel: BISEL, abajo: T.adentro });
    m.vuelta([[14.2, 7.6, 6.6], [17.6, 7.4, 6.6]], t.vuelta("tejido cuello", 48, 4, 10, acanalado(T.dos, T.dosOsc)), { bisel: BISEL, arriba: T.adentro });
    return { brazo: manga(t, "tejido brazo", 8, franjas([[4, T.ropa], ["bloques", T.ropa, T.ropaDet]])), antebrazo: manga(t, "tejido antebrazo", 7, (x, y) => (y > 3 ? acanalado(T.dos, T.dosOsc)(x, y) : T.ropa)), arriba: [[-M.brazo - 0.45, 3.5, 3.6], [-3, 4, 4.1], [0.8, 3.9, 4], [2.6, 2.1, 2.3]], abajo: [[-M.antebrazo + 0.2, 3.3, 3.3], [-3, 3.5, 3.5], [0.5, 3.5, 3.5]] };
  },
  chalina(m, t) {
    const A: readonly Anillo[] = [[-4.6, 10.8, 8.8], [1.4, 9.7, 7.6], [8.4, 9.7, 7.3], [13, 9.6, 6.8], [16, 6, 5]];
    m.vuelta(A, t.vuelta("chalina abrigo", VUELTA, 22, ESPALDA, (x, y) => (y > 6 && y < 19 && (x === 3 || x === -4) && y % 4 === 1 ? T.crema : x === 0 && y > 3 ? T.ropaOsc : y > 20 ? T.ropaOsc : T.ropa)), { bisel: BISEL, abajo: T.adentro, arriba: T.piel });
    for (const s of [-1, 1]) m.placa([[s * 6.6 - 2.2, 0], [s * 6.6 + 2.2, 0], [s * 6.6 + 2.2, 1.6], [s * 6.6 - 2.2, 1.6]], 6.6, 8.6, T.ropaOsc, T.ropaOsc);
    // La trabilla de la espalda, con sus dos botones.
    m.en([0, 5.4, -7.5], [0, Math.PI, 0], () => m.placa([[-5, -1.1], [5, -1.1], [5, 1.1], [-5, 1.1]], -0.6, 0.9, t.pano("trabilla", 11, 3, (x, y) => (y === 1 && (x === 1 || x === 9) ? T.crema : T.ropaOsc)), T.ropaOsc));
    const rayas: Pintor = (_, y) => ([T.dos, T.dos, T.crema, T.dos, T.tres][y % 5] as number);
    m.vuelta([[12, 8, 6.8], [13.6, 10.4, 9.4], [16.2, 10.4, 9.6], [17.8, 8, 7]], t.vuelta("chalina", 66, 7, 14, (x) => ([T.dos, T.dos, T.dos, T.crema, T.dos, T.tres, T.dos, T.crema][((x % 8) + 8) % 8] as number)), { bisel: 0.42, arriba: T.dosOsc, abajo: T.dosOsc });
    m.tira([[-4, 14, 8.5], [-5, 9, 10], [-6, 2.5, 9.5]], [[5, 2.5], [5.5, 2], [6, 1.8]], [1, 0, 0], t.pano("chalina punta", 5, 12, rayas), false);
    for (const x of [-8, -6, -4]) m.tira([[x, 2.5, 9.5], [x - 0.2, 0.2, 9.5]], [[1.3, 1.1], [1, 0.8]], [1, 0, 0], T.crema, false);
    return { brazo: T.ropa, antebrazo: T.ropa, puno: T.ropaOsc, arriba: [[-M.brazo - 0.45, 3.5, 3.6], [-3, 4, 4.1], [0.8, 3.9, 4], [2.6, 2.1, 2.3]], abajo: [[-M.antebrazo + 0.3, 3.4, 3.4], [0.5, 3.5, 3.5]] };
  },
};

/** Lo que alguien lleva encima, con sus correas. */
const LLEVA: Readonly<Record<string, Viste | ((m: Molde, t: Telar) => void)>> = {
  mochila(m, t) {
    const guarda = t.pano("mochila guarda", 15, 7, franjas([[1, T.crema], ["rombos", T.dos, T.crema, T.tres], [1, T.crema]]));
    m.vuelta([[-1.6, 7.4, 3.6, -11.4], [0, 8.2, 4.2, -11.6], [11.4, 8, 4, -11.4], [14, 6.6, 3, -10.6]], T.dos, { bisel: 0.4, abajo: T.dosOsc, arriba: T.dosOsc });
    m.en([0, 0, -15.2], [0, Math.PI, 0], () => {
      m.placa([[-6, 0.6], [6, 0.6], [6, 6.4], [5, 7.6], [-5, 7.6], [-6, 6.4]], -1, 1.6, guarda, T.dosOsc);
      m.placa([[-6.8, 9.4], [6.8, 9.4], [6.4, 13], [-6.4, 13]], -2, 0.9, T.tres, T.dosOsc);
    });
    for (const s of [-1, 1]) m.tira([[s * 6, 15, -4], [s * 6.5, 16, 1.6], [s * 7, 13, 7.5], [s * 7, 5, 9], [s * 9, 0.6, 5.5]], [[3, 1.2]], [1, 0, 0], T.correa, false);
  },
  credencial(m, t) {
    const tarjeta = t.pano("credencial", 11, 9, deLaLista("detalles", "credencial", 18, 45, { 1: T.blanco, 2: T.tinta, 3: T.dos, 4: T.blanco }, () => T.blanco));
    for (const s of [-1, 1]) m.tira([[s * 5, 16, 5.5], [s * 3.5, 11.5, 9], [s * 0.7, 6.5, 10]], [[1.3, 0.7]], [1, 0, 0], T.tres, false);
    m.placa([[-4, -0.6], [4, -0.6], [4, 6], [-4, 6]], 9.2, 10.1, tarjeta, T.tinta, true);
  },
  camara(m, t) {
    for (const s of [-1, 1]) m.tira([[s * 5, 16, 5], [s * 6, 12, 8.5], [s * 6, 8, 10]], [[1.5, 0.8]], [1, 0, 0], T.correa, false);
    const frente = t.pano("camara", 17, 10, deLaLista("detalles", "camara", 15, 43, { 1: T.vidrio, 2: T.metalOsc, 3: T.metal, 4: T.vidrio }, () => T.metal));
    m.placa([[-6.6, 1.4], [6.6, 1.4], [6.6, 8.6], [-6.6, 8.6]], 8.4, 11.8, frente, T.metal, true);
    m.placa([[-2.4, 8.6], [2.4, 8.6], [1.8, 10], [-1.8, 10]], 9, 11.4, T.metalOsc, T.metal);
    m.en([0, 4.9, 11.8], [Math.PI / 2, 0, 0], () => m.vuelta([[0, 3.2, 3.2], [2.2, 3.2, 3.2], [2.2, 2.4, 2.4], [1.4, 2.2, 2.2]], (f) => (f === 0 ? T.metalOsc : T.metal), { bisel: 0.5, arriba: T.vidrio }));
    m.placa([[3.6, 8.6], [5.6, 8.6], [5.6, 9.5], [3.6, 9.5]], 9.1, 10.9, T.tres, T.tres);
  },
};

function mano(m: Molde, s: number, hueso: number, dedos: number, indice: number): void {
  m.hueso = hueso;
  if (!m.fino) {
    // De lejos la mano es una manopla con su pulgar.
    m.vuelta([[-M.nudillos - 2.8, 1.5, 2.4], [-1.8, 1.9, 3.1], [0.9, 1.6, 2.2]], T.piel, { lados: 6 });
    m.tira([[-s * 0.4, -0.2, 1.8], [-s, -4, 4]], [[2.5, 2.5], [1.8, 1.8]], [s, 0, 0], T.piel);
    return;
  }
  m.vuelta([[-M.nudillos - 0.2, 1.6, 2.9], [-1.6, 1.9, 3.1], [0.9, 1.6, 2.2]], T.piel, { bisel: 0.42, abajo: T.piel, arriba: T.piel });
  m.tira([[-s * 0.4, -0.2, 1.8], [-s * 0.8, -2, 4], [-s * 1, -4, 4]], [[2.5, 2], [2.5, 2], [1.8, 1.6]], [s, 0, 0], T.piel);
  for (let k = 0; k < 3; k++) {
    m.hueso = k === 0 ? indice : dedos;
    const z = 1.9 - k * 1.9;
    m.tira([[0, 0.5, z], [0, -1.8, z * 1.06], [0, -3.5 + (k === 2 ? 0.6 : 0), z * 1.04]], [[1.9, 2.5], [1.9, 2.5], [1.5, 1.7]], [0, 0, 1], T.piel, false);
  }
}

/** El calzado, con su puntera y sus cordones, y la pierna. `cual` son los tres pantalones: liso, con raya y con el ruedo doblado. */
export function piernas(m: Molde, t: Telar, cual: number): void {
  m.hueso = H.pelvis;
  m.vuelta([[-1.8, 7.8, 6.2], [2, 8.4, 6.6]], T.pantalon, { bisel: BISEL, abajo: T.pantalonOsc });
  const raya: Pintor = (x) => (Math.abs(Math.abs(x) - 6) < 1 ? (cual === 1 ? T.dos : T.pantalonOsc) : T.pantalon);
  const cordones = t.pano("cordones", 7, 6, (x, y) => (y % 2 && x > 0 && x < 6 ? T.crema : T.zapato));
  for (const [muslo, rodilla, pie] of [[H.musloI, H.piernaI, H.pieI], [H.musloD, H.piernaD, H.pieD]] as const) {
    m.hueso = muslo;
    m.vuelta([[-M.muslo - 1, 4.1, 4.2], [1.6, 4.2, 4.8]], t.vuelta(`pantalon ${cual}`, 24, 7, 4, raya), { lados: 6, bisel: 0.5, abajo: T.pantalon, arriba: T.pantalon });
    m.hueso = rodilla;
    if (cual === 2) {
      m.vuelta([[-M.pierna + 2.4, 3.8, 3.9], [0.4, 3.4, 3.5]], T.pantalon, { lados: 6, bisel: 0.5, arriba: T.pantalon });
      m.vuelta([[-M.pierna + 0.6, 4.4, 4.6], [-M.pierna + 2.6, 4.3, 4.5]], t.vuelta("ruedo", 28, 2, 4, (x, y) => (y ? T.crema : x % 2 ? T.crema : T.dos)), { lados: 6, bisel: 0.5, abajo: T.pantalonOsc, arriba: T.crema });
    } else m.vuelta([[-M.pierna + 0.5, 4.3, 4.5], [0.4, 3.4, 3.5]], t.vuelta(`pierna ${cual}`, 26, 6, 4, raya), { lados: 6, bisel: 0.5, abajo: T.pantalonOsc, arriba: T.pantalon });
    m.hueso = pie;
    const Z: readonly Anillo[] = [[-2.2, 4, 6.4, 1.8], [-0.3, 3.9, 5.5, 1.2], [1.8, 3.4, 3.7, -0.5]];
    m.vuelta([[-3.6, 4, 6.4, 1.8], [-2.2, 4.3, 6.8, 1.8]], T.suela, { bisel: 0.42, abajo: T.suela, arriba: T.suela });
    m.vuelta(Z, (f, c) => (f === 0 && c === 3 ? T.crema : f === 0 && (c === 1 || c === 5) ? T.tres : T.zapato), { bisel: 0.42, arriba: T.zapato });
    m.frente(Z.slice(1), 0.5, cordones, 0.12);
  }
}

/** El tronco con su ropa, y los brazos. */
export function cuerpo(m: Molde, t: Telar, cual: string): void {
  m.hueso = H.pecho;
  m.vuelta([[14, 4.5, 4.3], [18, 4.5, 4.3]], T.piel, { lados: 6 });
  const M_ = (ROPAS[cual] ?? ROPAS.remera as Viste)(m, t);
  for (const [s, brazo, codo, muneca, dedos, indice] of [[-1, H.brazoI, H.antebrazoI, H.manoI, H.dedosI, H.dedosI], [1, H.brazoD, H.antebrazoD, H.manoD, H.dedosD, H.indiceD]] as const) {
    m.hueso = brazo;
    m.vuelta(M_.arriba ?? BRAZO, M_.brazo, { lados: 6, bisel: 0.5, arriba: T.ropa, abajo: M_.antebrazo === T.piel ? T.ropaOsc : T.ropa });
    m.hueso = codo;
    const abajo = M_.abajo ?? ANTEBRAZO, piel = M_.antebrazo === T.piel;
    m.vuelta(abajo, M_.antebrazo, { lados: 6, bisel: 0.5, abajo: piel ? T.piel : T.adentro, arriba: M_.antebrazo === T.piel ? T.piel : T.ropa });
    if (M_.puno !== undefined) {
      const y = piel ? -0.6 : -M.antebrazo + 0.2, r = piel ? 3.9 : (abajo[0]?.[1] ?? 3) + 0.5;
      m.vuelta([[y - 0.5, r, r + 0.1], [y + 1.3, r, r + 0.1]], M_.puno, { lados: 6, bisel: 0.5, abajo: T.adentro, arriba: M_.puno });
    }
    mano(m, s, muneca, dedos, indice);
  }
}

export function lleva(m: Molde, t: Telar, cual: string): void {
  m.hueso = H.pecho;
  LLEVA[cual]?.(m, t);
}
