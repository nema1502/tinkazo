/**
 * Personajes hechos a medida: a unos pocos nombres les toca un muñeco elegido a mano, y no el que sale solo. Se arma con las mismas
 * piezas que los demás y con las que están acá, que no le tocan a nadie por sorteo.
 *
 * El nombre no está escrito en ningún lado: se guarda su marca, el número que da `semilla("a medida " + nombre)`.
 */
import { SEPARADOR, type Clave } from "../../../personajes/clave";
import { elegir, type Eleccion } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import type { Craneo } from "./cabeza";
import { gota } from "./cara";
import { HUESO, TINTA } from "./cosas";
import { aLosCostados, cano, HOMBRO, mano, moldearBrazos, TRONCO } from "./cuerpo";
import { anillo, copa } from "./gorros";
import { alFrente, bulto, enAltura, faja, girada, LADOS, parejo, silueta, suave, TAU, tubo, type Forma, type P3, type Reparto, type Taller } from "./malla";

/** Las piezas de un muñeco: las de la lista, y lo que su cara y su cuello llevan de más. */
export interface Muneco extends Omit<Eleccion, "suelto"> {
  readonly suelto: string;
  readonly suma: string;
}
export interface AMedida {
  readonly piezas: Partial<Muneco>;
  /** Los colores que cambian, por su lugar en la paleta. Quien gana va en dorado igual que todos. */
  readonly colores: Readonly<Partial<Record<keyof typeof TINTA, string>>>;
}

export const HECHOS: Readonly<Record<number, AMedida>> = {
  // Pelo negro largo con ondas y una hebilla de flores blancas, y vestido rojo de mangas abullonadas.
  2327803981: {
    piezas: { cabeza: "redonda", pelo: "ondas hebilla", suelto: "ondulado", tonoPelo: "oscuro", cara: "alegre", cuerpo: "remera vestido", tonoCuerpo: "claro", detalle: "nada", pose: "ladeada", suma: "serena labios pestañas aro cadenita" },
    colores: {
      piel: "#eab08c", pielSombra: "#c08063", rubor: "#ee8674", gorro: "#4a3430", gorro2: "#382522", pelo: "#1d1518", peloSombra: "#0d080a", peloClaro: "#453536", lengua: "#c2484c", destello: "#b0683c",
      ropa: "#d3222f", ropaSombra: "#8e1022", ropa2: "#b3142a", ropa3: "#ffb23e", cosa: "#ffc04a", cosa2: "#7b4a26",
      pantalon: "#8e1022", zapato: "#2a1d24", suela: "#fff3e2",
    },
  },
  // Dos rodetes con colet de terciopelo, polera verde con perlitas, lentes en el escote y pecas.
  4029414295: {
    piezas: { cabeza: "redonda", pelo: "trenzas rodetes", suelto: "nada", tonoPelo: "oscuro", cara: "radiante", cuerpo: "remera perlitas", tonoCuerpo: "claro", detalle: "nada", pose: "atenta", suma: "labios pestañas pecas aritos" },
    colores: {
      piel: "#e9a47e", pielSombra: "#bd7655", rubor: "#ee8674", gorro: "#12806c", gorro2: "#0d6455", pelo: "#2c1f1d", peloSombra: "#150d0c", peloClaro: "#4b3129", lengua: "#b5344f", destello: "#8a5433",
      ropa: "#0aa583", ropaSombra: "#06604c", ropa2: "#078a6d", ropa3: "#86b545", cosa: "#f0b83c", cosa2: "#7d4630",
      pantalon: "#07907a", zapato: "#ffffff", suela: "#fff3e2",
    },
  },
};

export const aMedida = (clave: Clave): AMedida | undefined => HECHOS[semilla(`a medida ${clave.split(SEPARADOR)[0]}`)];

/** Las piezas de alguien. Las pestañas largas van solo cuando el nombre se lee de mujer sin dudas, igual que el pelo largo. */
export function elegirMuneco(clave: Clave): Muneco {
  const p = elegir(clave);
  return { ...p, suma: p.suelto === "largo" || p.pelo === "trenzas" ? "pestañas" : "", ...aMedida(clave)?.piezas };
}

/** Lleva algo moldeado en el cero hasta un lugar de la cabeza, mirando hacia afuera. */
const lugar = (x: number, y: number, z: number, lado: number, sube: number) => (f: Forma): Forma => {
  const g = girada(girada(f, 0, -sube), 1, lado);
  return (u, v) => { const p = g(u, v); return [p[0] + x, p[1] + y, p[2] + z]; };
};
/** Una flor tejida: un centro y sus pétalos en ronda. */
function flor(t: Taller, en: (f: Forma) => Forma, o: { petalos: number; radio: number; ancho: number; largo: number; centro: number; tinta: number; tintaCentro: number }): void {
  t.tinta = o.tinta;
  for (let i = 0; i < o.petalos; i++) t.superficie(en(girada(bulto([0, o.radio, 0], [o.ancho, o.largo, 0.75]), 2, (360 * i) / o.petalos)), t.fino ? 8 : 6, t.fino ? 5 : 3);
  t.tinta = o.tintaCentro;
  t.superficie(en(bulto([0, 0, 0.55], [o.centro, o.centro, 1.15])), t.fino ? 14 : 8, t.fino ? 6 : 4);
}

/** Lo que va sobre el pelo. */
export const EN_EL_PELO: Readonly<Record<string, (t: Taller, s: Craneo) => void>> = {
  /** Una boina de paño: lisa, grande y caída hacia un costado, con su rabito. */
  "boina caída": (t) => {
    t.tinta = TINTA.gorro2;
    t.superficie(anillo(copa(4.4, 14, 14.9, 14.1), 4.6, 13.4, 0.7), 34, [0, 0.02, 0.06, 0.2, 0.5, 0.8, 1]);
    t.tinta = TINTA.gorro;
    // El paño se hunde apenas en unos pliegues suaves que salen del rabito.
    const pano = bulto([-3.4, 12.6, -0.6], [18.8, 7, 17.2], 0.88);
    t.superficie(girada((u, v) => { const [x, y, z] = pano(u, v), k = 1 - 0.028 * suave(0.52, 0.72, v) * suave(1, 0.86, v) * (1 + Math.cos(TAU * 5 * u + 1)); return [-3.4 + (x + 3.4) * k, y, z * k]; }, 2, 11, [0, 10, 0]), 40, 14);
    t.tinta = TINTA.gorro2;
    t.superficie(tubo([[-7.4, 16.8, 0, 1.05], [-8.2, 18.9, 0.2, 0.95], [-9.7, 20.6, 0.4, 0.8]], 1, 0.2), 7, 4);
  },
  /** Dos rodetes chicos, cada uno adentro de un colet de terciopelo arrugado como una rosa. */
  "trenzas rodetes": (t) => {
    // La raya al medio, que deja ver la piel.
    t.tinta = TINTA.piel;
    t.superficie(tubo([[0, 10.6, 9.6, 0.2], [0, 12.3, 6.8, 0.34], [0, 13.5, 2.6, 0.34], [0, 13.9, -2, 0.2]], 0.5, 0.06), 6, 10);
    for (const l of LADOS) {
      const c: P3 = [9.4 * l, 11.2, -0.6], en = (f: Forma): Forma => { const g = girada(girada(f, 0, 16), 2, -40 * l); return (u, v) => { const p = g(u, v); return [p[0] + c[0], p[1] + c[1], p[2] + c[2]]; }; };
      t.tinta = TINTA.gorro;
      // La tela: dos vueltas de pliegues, la de abajo más abierta.
      const tela = (alto: number, radio: number, gordo: number, fase: number): Forma => (u, v) => {
        const a = TAU * u, g = TAU * v, pliegue = t.fino ? Math.cos(5 * a + fase) + 0.4 * Math.sin(8 * a + 2 * fase) : 0, r = radio + 0.4 * Math.sin(3 * a + fase), k = gordo * (1 + 0.17 * pliegue);
        return [(r + k * Math.cos(g)) * Math.sin(a), alto + 0.55 * pliegue + k * Math.sin(g), (r + k * Math.cos(g)) * Math.cos(a)];
      };
      t.superficie(en(tela(1.6, 3.9, 1.9, 0.4 + l)), t.fino ? 80 : parejo(9), t.fino ? 13 : parejo(4));
      t.tinta = TINTA.gorro2;
      if (t.fino) t.superficie(en(tela(3.2, 2.7, 1.4, 2.2 + l)), 70, 11);
      // El rodete, que asoma apenas del colet, con el pelo enroscado.
      t.tinta = TINTA.pelo;
      const bola = bulto([0, 3.9, 0], [3, 2.7, 3]);
      t.superficie(en((u, v) => { const [x, y, z] = bola(u, v), k = 1 + 0.06 * Math.cos(TAU * (3 * v + u) * 2) * Math.sin(Math.PI * v); return [x * k, y, z * k]; }), t.fino ? 24 : parejo(8), t.fino ? 12 : parejo(4));
    }
    // El mechón finito que se escapa delante de la oreja.
    if (t.fino) for (const l of LADOS) t.superficie(tubo([[11.2 * l, 7, 6.4, 0.45], [12.5 * l, 4.2, 5.6, 0.5], [13.1 * l, 1.4, 4.9, 0.36], [12.9 * l, -1.6, 5.2, 0.24], [13.2 * l, -4, 5.4, 0.1]], 0.7, 0.05), 6, 12);
  },
  /** El pelo suelto, con una hebilla de flores blancas arriba de la oreja. */
  "ondas hebilla": (t) => {
    flor(t, lugar(12.4, 7.4, 10.4, 48, 14), { petalos: 6, radio: 1.75, ancho: 1.15, largo: 1.45, centro: 1, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
    flor(t, lugar(14.3, 4, 8.4, 58, 2), { petalos: 6, radio: 1.25, ancho: 0.85, largo: 1.05, centro: 0.75, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
    t.tinta = TINTA.blanco;
    for (const [x, y, z] of [[10.3, 9.9, 11.4], [15.3, 1.4, 7.4]] as const) t.superficie(bulto([x, y, z], [0.7, 0.7, 0.7]), 8, 5);
  },
};

/** Lo chiquito y dorado de la cabeza: el aro de la nariz y los aritos. */
export function adornarCabeza(t: Taller, s: Craneo, suma: string): void {
  t.huesos = HUESO.cabeza;
  t.tinta = TINTA.cosa;
  if (suma.includes("aro") && t.fino) {
    const z = alFrente(s, 0, -4.2) + 0.7;
    t.superficie(tubo([[-0.75, -3.85, z, 0.19], [-0.8, -4.55, z + 0.15, 0.2], [0, -5.05, z + 0.25, 0.21], [0.8, -4.55, z + 0.15, 0.2], [0.75, -3.85, z, 0.19]], 1, 0.05), 6, 12);
  }
  if (suma.includes("pecas") && t.fino) {
    t.tinta = TINTA.cosa2;
    for (const [x, y, r] of PECAS) t.superficie(gota(s, x, y, r, r, 0.05, 0.17), 8, 2);
  }
  // Un arito colgante: el ganchito, una cuenta amarilla y el racimo verde.
  if (suma.includes("aritos")) for (const l of LADOS) {
    t.tinta = TINTA.blanco;
    if (t.fino) t.superficie(tubo([[13.9 * l, -3.6, 0.6, 0.2], [14.3 * l, -4.6, 0.8, 0.2], [14.3 * l, -5.8, 0.8, 0.2]], 1, 0.08), 6, 6);
    t.tinta = TINTA.cosa;
    t.superficie(bulto([14.3 * l, -6.3, 0.8], [0.62, 0.72, 0.62], 0.8), 10, 6);
    t.tinta = TINTA.ropa3;
    for (const [dx, y, z] of [[0.45, -7.4, 0.5], [-0.45, -7.7, 1.2], [0.1, -8.5, 0.6], [-0.2, -9.2, 1]] as const) t.superficie(bulto([(14.3 + dx) * l, y, z], [0.58, 0.55, 0.58]), 9, 6);
  }
}

/** Las pecas, debajo de los ojos y sobre la nariz, y tres lunares: [x, y, tamaño]. Siempre en el mismo lugar. */
const PECAS = [
  [-7.4, -3.2, 0.2], [-6.5, -3.8, 0.25], [-5.6, -3.1, 0.18], [-4.9, -3.9, 0.22], [-4, -3.3, 0.2], [-3.2, -2.7, 0.17], [-6, -4.7, 0.18], [-4.3, -4.7, 0.16],
  [3.3, -2.7, 0.18], [4.1, -3.4, 0.21], [5, -3.9, 0.24], [5.8, -3.1, 0.18], [6.6, -3.8, 0.24], [7.5, -3.2, 0.19], [5.4, -4.8, 0.17], [-0.7, -1.2, 0.15], [0.6, -1, 0.15],
  [-10.6, -2.8, 0.28], [-10.7, 3.3, 0.22], [8.8, -2.9, 0.26],
] as const;

/** Una cadenita con su dije, apoyada en el escote. */
export function cadenita(t: Taller): void {
  t.huesos = HUESO.torso;
  t.tinta = TINTA.cosa;
  const baja = (u: number): number => 28.9 - 1.9 * (0.5 + 0.5 * Math.cos(TAU * u)) ** 2;
  t.superficie((u, v) => { const g = TAU * v, y = baja(u), p = enAltura(TRONCO, u, y, 0.3 + 0.27 * Math.cos(g)); return [p[0], y + 0.27 * Math.sin(g), p[2]]; }, t.fino ? 40 : 18, 4);
  if (t.fino) t.superficie(bulto([0, 26.3, alFrente(TRONCO, 0, 26.3) + 0.45], [0.55, 0.7, 0.4]), 9, 5);
}

/** La caída de la pollera, de la cintura al ruedo. */
const RUEDO = 6.9, CAIDA = silueta([[RUEDO, 12.7, 11.5], [8.6, 11.9, 10.6], [10.6, 10.9, 9.5], [12.8, 9.7, 8.2], [15.4, 8.95, 7.45, 0.3], [17, 8.8, 7.3, 0.3]], 0.88);
/** Los pliegues: más hondos abajo y ninguno en la cintura. */
const pliegues = (u: number, y: number): number => 0.62 * suave(15.4, RUEDO + 1, y) * Math.cos(TAU * 11 * u);
/** La pollera sigue a la cadera, y los costados acompañan a cada pierna. */
const deLaPollera = (p: P3): Reparto => [HUESO.cadera, HUESO.pierna + (p[0] > 0 ? 0 : 2), 0.52 * suave(12.5, 5, p[1]) * suave(0.4, 5, Math.abs(p[0]))];

/** Dónde van las perlitas de la polera: salteadas, las de adelante y las de atrás. */
const PERLITAS = [
  [-5.4, 27.6], [5.3, 27], [-5, 23.7], [4.6, 23.2], [-7.6, 20.4], [-1.6, 19.4], [6.9, 20.2], [-4.2, 16.4], [3.6, 16.2], [-7.7, 13.2], [-0.4, 12.7], [6, 13.1],
] as const;
/** Las letras del pecho, de tres por cinco, apenas inclinadas. */
const LETRAS: Readonly<Record<string, string>> = { B: "110101110101110", a: "000110011101111", b: "100100110101110", y: "000101101011110", g: "000011101011110", i: "010000010010010", r: "000101110100100", l: "110010010010011" };

export const ROPAS_A_MEDIDA: Readonly<Record<string, (t: Taller) => void>> = {
  /** Una polera de escote en V con perlitas y letras, los lentes de sol colgados y una pulsera en cada muñeca. */
  "remera perlitas": (t) => {
    t.tinta = TINTA.ropa;
    t.superficie(faja(TRONCO, 9.4, 29.2, (_u, v) => 0.75 * suave(0.45, 0, v)), 28, 10);
    t.tinta = TINTA.ropa2;
    t.superficie(faja(TRONCO, 9.3, 10.3, (_u, v) => 0.75 + 0.28 * (1 - (2 * v - 1) ** 4)), 28, 3);
    // El escote en V: la piel y los dos bordes que bajan hasta juntarse.
    const hondo = 23.9, borde = (l: number): Forma => tubo([[0, hondo, 0.5], [1.5, 25.5, 0.52], [3.1, 27.2, 0.55], [4.5, 28.6, 0.55], [5, 29.4, 0.5]].map(([x = 0, y = 0, r = 0]) => [x * l, y, alFrente(TRONCO, x, Math.min(y, 28.4)) + (y > 28.8 ? -1.2 : 0.18), r] as const), 0.7, 0.06);
    t.tinta = TINTA.piel;
    t.superficie((u, v) => { const y = hondo + (29.3 - hondo) * v, x = (2 * u - 1) * (0.06 + 4.75 * v); return [x, y, alFrente(TRONCO, x, y) + 0.16]; }, 8, 7);
    t.tinta = TINTA.ropa2;
    for (const l of LADOS) t.superficie(borde(l), 7, 12);
    t.superficie((u, v) => { const g = TAU * v, a = 0.17 + 0.66 * u, r = 0.55 * Math.min(1, 14 * u, 14 * (1 - u)), p = enAltura(TRONCO, a, 28.9, 0.2 + r * Math.cos(g)); return [p[0], p[1] + r * Math.sin(g), p[2]]; }, t.fino ? 24 : 12, t.nivel < 2 ? 6 : parejo(3));
    t.tinta = TINTA.blanco;
    if (t.nivel < 2) for (const [x, y] of PERLITAS) for (const l of LADOS) t.superficie(bulto([x, y, l * (alFrente(TRONCO, x, y) + 0.15)], [0.46, 0.46, 0.46]), t.fino ? 9 : 5, t.fino ? 6 : 3);
    if (t.fino) {
      const letras = new Map<number, number>();
      [..."Babygirl"].forEach((c, n) => [...(LETRAS[c] ?? "")].forEach((p, k) => { if (p === "1") letras.set(((k / 3) | 0) * 48 + n * 4 + (k % 3), TINTA.blanco); }));
      t.relieve(letras, (x, y) => { const X = -5.7 + x * 0.33 - (y - 2) * 0.07, Y = 22.4 - y * 0.36; return [X, Y, alFrente(TRONCO, X, Y)]; }, 0.14);
    }
    // Los lentes de aviador, colgados de una patilla: un vidrio debajo del otro.
    const lente = (x: number, y: number, ancho: number, alto: number, giro: number): void => {
      const z = alFrente(TRONCO, x, y) + 0.75, en = (f: Forma): Forma => girada(f, 2, giro, [x, y, z]);
      const vidrio = (k: number, sale: number): Forma => { const b = bulto([x, y, z + sale], [ancho * k, alto * k, 0.42], 0.9, 0.95); return en((u, v) => { const [px, py, pz] = b(u, v); return [px * 1 + (py - y) * 0.1, py - 0.16 * Math.abs(px - x) ** 1.4 * Math.sign(1), pz]; }); };
      t.tinta = TINTA.cosa;
      t.superficie(vidrio(1, 0), t.fino ? 24 : 10, t.fino ? 7 : 4);
      t.tinta = TINTA.tinta;
      t.superficie(vidrio(0.9, 0.16), t.fino ? 24 : 10, t.fino ? 7 : 4);
      if (!t.fino) return;
      t.tinta = TINTA.blanco;
      t.superficie(en(bulto([x - ancho * 0.36, y + alto * 0.3, z + 0.56], [0.42, 0.2, 0.08])), 9, 4);
    };
    lente(1.05, 24.2, 1.75, 1.35, 8);
    lente(1.5, 20.6, 1.95, 1.75, 4);
    t.tinta = TINTA.cosa;
    const alambre = (puntos: readonly (readonly [number, number])[]): void => t.superficie(tubo(puntos.map(([x, y]) => [x, y, alFrente(TRONCO, x, Math.min(y, 28)) + 0.85, 0.17] as const), 1, 0.05), 5, 8);
    if (t.fino) { alambre([[0.7, 22.9], [0.9, 22.4], [1, 21.9]]); alambre([[1.9, 22.8], [2, 22.4], [2, 22]]); alambre([[2.7, 24.6], [3.4, 23], [3.5, 21], [3.2, 19.4]]); alambre([[-0.6, 24.2], [-0.8, 26], [-0.7, 27.8]]); }
    moldearBrazos(t, "corta");
    aLosCostados(t, HOMBRO[0], (l) => {
      t.huesos = HUESO.codo + (l > 0 ? 0 : 3);
      const vuelta = (y: number, r: number, tinta: number): void => { t.tinta = tinta; t.superficie((u, v) => { const a = TAU * u, g = TAU * v, R = 2.25 + r * Math.cos(g); return [R * Math.sin(a), y + r * Math.sin(g) + 0.18 * Math.sin(a), R * 1.05 * Math.cos(a)]; }, t.fino ? 24 : 10, t.fino ? 6 : 3); };
      if (l > 0) { vuelta(13.5, 0.24, TINTA.lengua); vuelta(14.1, 0.26, TINTA.blanco); return; }
      vuelta(13.7, 0.14, TINTA.cosa);
      t.tinta = TINTA.gorro;
      if (t.fino) for (let i = 0; i < 7; i++) { const a = (TAU * (i - 1.2)) / 12; t.superficie(bulto([-2.35 * Math.cos(a), 13.7, 2.45 * Math.sin(a)], [0.6, 0.6, 0.6]), 8, 6); }
    });
  },
  /** Un vestido con vuelo, mangas abullonadas hasta el codo y un lazo al costado. */
  "remera vestido": (t) => {
    const delTronco = t.huesos;
    // Los hombros y el escote son de piel.
    t.tinta = TINTA.piel;
    t.superficie(faja(TRONCO, 22.8, 29.8), 24, 5);
    t.tinta = TINTA.ropa;
    t.superficie(faja(TRONCO, 14.6, 25, (u, v) => 0.42 + 0.12 * Math.cos(TAU * 16 * u) * suave(0.35, 0, v)), 32, 8);
    // El volado del escote, recto y fruncido.
    t.tinta = TINTA.ropa2;
    t.superficie((u, v) => {
      const g = TAU * v, y = 25.1 + 0.3 * Math.cos(TAU * 2 * u), p = enAltura(TRONCO, u, y, 0.62 + 0.5 * Math.cos(g) + 0.26 * Math.cos(TAU * 26 * u));
      return [p[0], y + 0.72 * Math.sin(g), p[2]];
    }, t.fino ? 78 : 26, t.nivel < 2 ? 6 : parejo(3));
    // La pollera, con su revés y el ruedo.
    t.huesos = deLaPollera;
    t.tinta = TINTA.ropa;
    const alto = 16.5 - RUEDO, tela = (dentro: number): Forma => (u, v) => { const y = RUEDO + alto * v; return enAltura(CAIDA, u, y + (1 - v) * 0.3 * Math.cos(TAU * 11 * u), pliegues(u, y) - dentro); };
    t.superficie(tela(0), t.fino ? 66 : 33, t.fino ? 9 : 4);
    t.tinta = TINTA.ropaSombra;
    if (t.nivel < 2) t.superficie((u, v) => tela(0.5)(1 - u, v), t.fino ? 44 : 22, 3);
    t.tinta = TINTA.ropa2;
    t.superficie((u, v) => { const g = TAU * v, p = enAltura(CAIDA, u, RUEDO + 0.2, pliegues(u, RUEDO) + 0.16 + 0.42 * Math.cos(g)); return [p[0], p[1] + 0.5 * Math.sin(g) + 0.3 * Math.cos(TAU * 11 * u), p[2]]; }, t.fino ? 66 : 33, t.nivel < 2 ? 5 : parejo(3));
    // La faja de la cintura y el lazo, con sus dos cintas.
    t.huesos = delTronco;
    t.superficie(faja(TRONCO, 14.9, 16.5, (_u, v) => 0.55 + 0.35 * Math.sin(Math.PI * v)), 28, 3);
    const mx = 6.1, mz = alFrente(TRONCO, mx, 15.7) + 0.9;
    for (const l of LADOS) t.superficie(girada(bulto([mx + 1.75 * l, 16.1, mz], [1.75, 0.95, 0.7], 0.8), 2, 20 * l, [mx, 15.7, mz]), 10, 6);
    t.superficie(bulto([mx, 15.7, mz + 0.35], [0.75, 0.8, 0.7]), 8, 5);
    t.huesos = deLaPollera;
    for (const [dx, largo] of [[-0.7, 6.4], [0.9, 7.6]] as const) t.superficie(tubo([[mx, 15.4, mz, 0.4], [mx + dx * 0.7, 13, mz + 1.4, 0.42], [mx + dx, 11, mz + 2.1, 0.42], [mx + dx * 1.3, 16 - largo, mz + 2.9, 0.5]], 0.7, 0.05), 6, 7);
    // Las mangas: un globo hasta el codo, fruncido en el hombro y en el puño, y el brazo que asoma.
    aLosCostados(t, HOMBRO[0], (l) => {
      const h = l > 0 ? 0 : 3;
      t.huesos = (p) => [HUESO.brazo + h, HUESO.codo + h, suave(21.8, 16.8, p[1])];
      t.tinta = TINTA.piel;
      t.superficie(cano([[12.3, 0.05], [12.5, 1.7], [13.2, 2], [16, 2.2], [19.4, 2.35], [23, 2.3]]), 11, 6);
      t.huesos = (p) => [HUESO.brazo + h, HUESO.codo + h, 0.55 * suave(20.4, 16.8, p[1])];
      t.tinta = TINTA.ropa;
      const globo = cano([[18.7, 2.2], [18.5, 2.75], [19.2, 4.1], [21, 5.15], [23.4, 5.25], [25.8, 4.75], [28, 3.7], [29.6, 2.2], [30, 0.05]]);
      t.superficie((u, v) => { const [x, y, z] = globo(u, v), k = 1 + 0.055 * Math.cos(TAU * 13 * u) * (suave(0.34, 0.08, v) + suave(0.62, 0.9, v)); return [x * k, y, z * k]; }, t.fino ? 52 : 14, t.fino ? 14 : 8);
      t.tinta = TINTA.ropa2;
      t.superficie(cano([[17.7, 2.3], [17.8, 2.8], [18.9, 2.95], [19.2, 2.5]]), 14, 3);
      mano(t, l, false);
      if (l > 0) mano(t, l, true);
    });
    t.huesos = delTronco;
  },
};
