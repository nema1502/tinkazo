/** Las formas que solo llevan los personajes hechos a medida (`a-medida.ts`). Bajan aparte, recién cuando uno de ellos está en la lista. */
import type { PiezasAMedida } from "./a-medida";
import { CENTRO, cuelga, type Craneo } from "./cabeza";
import { gota } from "./cara";
import { HUESO, TINTA } from "./cosas";
import { aLosCostados, BRAZO, cano, delBrazo, HOMBRO, mano, moldearBrazos, RUEDO, TRONCO } from "./cuerpo";
import { alFrente, bulto, cruz, enAltura, faja, girada, LADOS, menos, parejo, silueta, suave, TAU, tubo, tope, unidad, type Forma, type P3, type Reparto, type Taller } from "./malla";

/** Lleva algo moldeado en el cero hasta un lugar de la cabeza, mirando hacia afuera. */
const lugar = (x: number, y: number, z: number, lado: number, sube: number) => (f: Forma): Forma => {
  const g = girada(girada(f, 0, -sube), 1, lado);
  return (u, v) => { const p = g(u, v); return [p[0] + x, p[1] + y, p[2] + z]; };
};
/** Una flor: un centro y sus pétalos en ronda. Con `funde`, cada pétalo pasa de un color a otro, del centro a la punta. */
function flor(t: Taller, en: (f: Forma) => Forma, o: { petalos: number; radio: number; ancho: number; largo: number; centro: number; tinta: number; tintaCentro: number; funde?: readonly number[] }): void {
  t.tinta = o.tinta;
  for (let i = 0; i < o.petalos; i++) t.superficie(en(girada(bulto([0, o.radio, 0], [o.ancho, o.largo, 0.75]), 2, (360 * i) / o.petalos)), t.fino ? (o.funde ? 12 : 8) : 6, o.funde ? parejo(o.funde.length - 1) : t.fino ? 5 : 3, undefined, o.funde);
  t.tinta = o.tintaCentro;
  t.superficie(en(bulto([0, 0, 0.55], [o.centro, o.centro, 1.15])), t.fino ? 14 : 8, t.fino ? 6 : 4);
}

/** Lo que va sobre el pelo. */
export const pelo: PiezasAMedida["pelo"] = {
  /** Dos rodetes, cada uno adentro de un colet arrugado. */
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
      t.superficie(en(tela(1.6, 3.9, 1.9, 0.4 + l)), t.fino ? 60 : parejo(9), t.fino ? 11 : parejo(4));
      t.tinta = TINTA.gorro2;
      if (t.fino) t.superficie(en(tela(3.2, 2.7, 1.4, 2.2 + l)), 48, 9);
      // El rodete, que asoma apenas del colet, con el pelo enroscado.
      t.tinta = TINTA.pelo;
      const bola = bulto([0, 3.9, 0], [3, 2.7, 3]);
      t.superficie(en((u, v) => { const [x, y, z] = bola(u, v), k = 1 + 0.06 * Math.cos(TAU * (3 * v + u) * 2) * Math.sin(Math.PI * v); return [x * k, y, z * k]; }), t.fino ? 24 : parejo(8), t.fino ? 12 : parejo(4));
    }
    // El mechón finito que se escapa delante de la oreja.
    if (t.fino) for (const l of LADOS) t.superficie(tubo([[11.2 * l, 7, 6.4, 0.45], [12.5 * l, 4.2, 5.6, 0.5], [13.1 * l, 1.4, 4.9, 0.36], [12.9 * l, -1.6, 5.2, 0.24], [13.2 * l, -4, 5.4, 0.1]], 0.7, 0.05), 6, 12);
  },
  /** Una hebilla de flores arriba de la oreja. */
  "ondas hebilla": (t) => {
    flor(t, lugar(12.4, 7.4, 10.4, 48, 14), { petalos: 6, radio: 1.75, ancho: 1.15, largo: 1.45, centro: 1, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
    flor(t, lugar(14.3, 4, 8.4, 58, 2), { petalos: 6, radio: 1.25, ancho: 0.85, largo: 1.05, centro: 0.75, tinta: TINTA.blanco, tintaCentro: TINTA.cosa });
    t.tinta = TINTA.blanco;
    for (const [x, y, z] of [[10.3, 9.9, 11.4], [15.3, 1.4, 7.4]] as const) t.superficie(bulto([x, y, z], [0.7, 0.7, 0.7]), 8, 5);
  },
  /** Ondas anchas y sueltas, un flequillo finito abierto al medio, una flor grande arriba de la oreja y los aros. */
  "ondas flequillo": (t, s) => {
    t.huesos = cuelga;
    t.tinta = TINTA.pelo;
    // De lejos es una sola caída ondulada, con las puntas en pico.
    if (!t.fino) t.superficie((u, v) => {
      const w = 48 + 264 * u, l = w < 180 ? 1 : -1, grados = l > 0 ? w : 360 - w;
      return caida(s, l, grados, -18.5 + 6 * suave(72, 90, grados) - 7 * suave(100, 145, grados) + 0.6 * Math.cos(grados * 0.3), grados * 0.012, 0, (1.2 + 2 * suave(48, 66, grados)) * suave(1.5, 0.75, v), 0, 1 - v);
    }, parejo(t.nivel < 2 ? 22 : 15), parejo(t.nivel < 2 ? 8 : 6));
    else for (const l of LADOS) for (const [grados, abajo, r, encima, va, corre, clara] of ONDAS) {
      const eje = (k: number): P3 => caida(s, l, grados, abajo, va + (l > 0 ? 0 : 0.35), 1.5, encima, corre, k);
      // Cada onda es una cinta gruesa de un solo color, apoyada de plano en la cabeza, que se afina en la punta.
      t.tinta = clara === l ? TINTA.pantalon : TINTA.pelo;
      t.superficie((u, v) => {
        const c = eje(v), sigue = unidad(menos(eje(v + 0.01), eje(v - 0.01))), lado = unidad(cruz(sigue, [c[0], Math.max(0, c[1]), c[2]])), sale = cruz(lado, sigue);
        const g = r * (0.08 + 0.92 * suave(0, 0.32, v)) * (1 - 0.8 * suave(0.76, 1, v)) * Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(2 * v - 1) * 10 - 9) ** 2)), x = Math.sin(TAU * u) * g, y = Math.cos(TAU * u) * g * 0.5;
        return [c[0] + lado[0] * x + sale[0] * y, c[1] + lado[1] * x + sale[1] * y, c[2] + lado[2] * x + sale[2] * y];
      }, 8, 21);
    }
    // El flequillo: mechones finos que salen de la raya y se abren hacia las sienes, con la frente a la vista entre uno y otro.
    for (const l of LADOS) {
      t.tinta = TINTA.pelo;
      const mechones = FLEQUILLO.map((pasos) => tubo(pasos.map(([x, y, r, sale]) => [x * l, y, alFrente(s, x, tope(y, -5, 11.4)) + sale, t.fino ? r : r * 1.5] as const), 0.6, 0.05));
      mechones.forEach((f, i) => t.superficie(f, t.fino ? 7 : DE_FRENTE, t.fino ? 14 : parejo(FLEQUILLO[i]!.length - 2)));
      if (t.nivel < 2) aro(t, mechones[mechones.length - 1]!);
      t.huesos = cuelga;
    }
    t.huesos = HUESO.cabeza;
    const en = lugar(-14.6, 7.4, 8.2, -44, 12);
    t.tinta = TINTA.ropa3;
    if (t.fino) for (const g of [70, 195]) t.superficie(en(girada(bulto([0, 5.2, -0.7], [1.3, 2.7, 0.4]), 2, g)), 8, 5);
    flor(t, en, { petalos: 5, radio: 2.8, ancho: 2.3, largo: 2.8, centro: 1.15, tinta: TINTA.gorro, tintaCentro: TINTA.cosa, funde: t.fino ? [TINTA.cosa, TINTA.gorro, TINTA.gorro, TINTA.gorro, TINTA.gorro2, TINTA.gorro2] : [TINTA.gorro, TINTA.gorro, TINTA.gorro2] });
  },
};

/** Un aro de piedritas, colgado del mechón de la sien. Cada piedra se apoya en el pelo y se mueve con él, sin deformarse. */
function aro(t: Taller, mechon: Forma): void {
  // De lejos el mechón es chato y va un poco más atrás.
  const enElMechon = (v: number): P3 => { const [a, b] = (t.fino ? [0, 0] : DE_FRENTE).map((u) => mechon(u, v)) as [P3, P3]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; };
  const cuenta = (v: number, dx: number, r: number, tinta: number): void => {
    const [x, y, z] = enElMechon(v), c: P3 = [x + dx * Math.sign(x), y, z + (t.fino ? 0.45 : 0.3) * r], suyo = cuelga([c[0], c[1] + CENTRO, c[2]]);
    t.huesos = () => suyo;
    t.tinta = tinta;
    t.superficie(bulto(c, [r, r * 1.1, r * 0.9]), 10, 6);
  };
  if (!t.fino) return cuenta(0.6, 0.2, 1.15, TINTA.rubor);
  cuenta(0.585, 0, 0.55, TINTA.cosa);
  cuenta(0.625, 0, 0.95, TINTA.rubor);
  cuenta(0.675, -0.65, 0.65, TINTA.rubor);
  cuenta(0.675, 0.65, 0.65, TINTA.rubor);
  cuenta(0.71, 0, 0.65, TINTA.rubor);
}

/**
 * Por dónde baja el pelo suelto, de 0 a 1: sale de la raya, o de la coronilla el de atrás, rodea la cabeza y cae en ondas, con la punta hacia
 * afuera. `grados` va desde el frente hacia el lado `l`, `vaiven` es cuánto se mece a los costados, `encima`, cuánto se despega del cráneo, y
 * `corre`, cuántos grados se va al caer, para pasar por delante o por detrás del hombro. Nace un poco hundido, así la coronilla queda lisa, y
 * el de adelante se arrima a la cabeza a la altura del ojo y de la mejilla, para que de costado se le vea la cara. De lejos, menos: es de una pieza.
 */
function caida(s: Craneo, l: number, grados: number, abajo: number, giro: number, vaiven: number, encima: number, corre: number, k: number): P3 {
  const cae = Math.max(0, (k - 0.34) / 0.66), atras = suave(85, 130, grados), a = (l * (grados * (atras + (1 - atras) * suave(-0.12, 0.34, k)) + corre * suave(0, 0.75, cae))) / 360, g = TAU * a, onda = vaiven * suave(0, 0.3, cae) * Math.sin(cae * ONDA + giro);
  const sale = encima * (0.8 + 0.2 * suave(0, 0.2, k)) - (vaiven ? 2.6 : 1) * suave(82, 60, grados) * suave(0.22, 0.42, k) * suave(0.9, 0.7, k);
  const p = enAltura(s, a, k < 0.34 ? 12.6 * Math.cos((k / 0.34) * 1.45) : 1.5), q = 1 + sale / Math.hypot(...p), lejos = q * (1 + 0.06 * suave(0, 0.3, cae) * Math.cos(cae * ONDA + giro) - 0.1 * suave(0.3, 0.75, cae) * atras + (vaiven ? 0.13 : 0.03) * suave(0.82, 1, cae));
  return [p[0] * lejos + onda * Math.cos(g), p[1] * q + (abajo - p[1] * q) * cae, p[2] * lejos - onda * Math.sin(g)];
}
/** De lejos, un mechón es solo su cara de afuera: los cortes no llegan al canto, que brilla y lo haría gris. */
const DE_FRENTE = [-0.13, 0.13];
/** Qué tan larga es la onda: menos de una vuelta entera, de la oreja a la punta. */
const ONDA = 5.8;
/**
 * Las ondas del pelo suelto, casi parejas entre vecinas para que caigan juntas, y una sí y una no más levantada para que se encimen sin
 * morderse: [grados desde el frente, dónde termina, grosor, cuánto se despega, vaivén, cuánto se corre, de qué lado es una luz].
 */
const ONDAS = [
  [56, -19, 2.5, 2.5, 0.3, -4, 0], [68, -19.8, 2.9, 3.6, 0.5, -10, 1], [81, -19.4, 3.2, 3.1, 0.75, -16, 0], [97, -16.5, 3.5, 3.6, 1, 9, 0],
  [116, -19, 3.8, 3.1, 1.2, 8, -1], [137, -21.6, 3.9, 3.6, 1.35, 4, 0], [158, -22.4, 3.9, 3.1, 1.5, 2, 1], [177, -21.6, 3.6, 3.6, 1.6, 0, 0],
] as const;
/** Los mechones del flequillo, del medio hacia la sien: por dónde pasa cada uno [x, y, grosor, cuánto sale]. Nacen hundidos, así la raya queda lisa. */
const FLEQUILLO: readonly (readonly (readonly [x: number, y: number, r: number, sale: number])[])[] = [
  [[0.9, 12, 0.4, 1.1], [1.6, 11.2, 0.95, 2.1], [2.4, 9, 0.8, 1.7], [2.3, 7.2, 0.5, 1.2], [1.7, 5.4, 0.08, 0.8]],
  [[1.2, 12, 0.4, 1.1], [3.4, 11, 1.2, 2.4], [5, 8.8, 0.95, 1.9], [5.5, 6.8, 0.6, 1.4], [5.1, 4.6, 0.08, 0.9]],
  [[1.6, 12, 0.4, 1.1], [5.4, 10.8, 1.45, 2.7], [8, 8.2, 1.1, 2.2], [9.2, 5.6, 0.7, 1.7], [9.5, 2.9, 0.08, 1.2]],
  [[2.4, 12, 0.4, 1.2], [7, 10.8, 1.7, 2.9], [10.6, 7.4, 1.5, 2.8], [12.3, 2.6, 1.2, 3.6], [12.6, -2.4, 1.15, 4.3], [12.3, -7.4, 1.15, 4], [11.6, -12.6, 0.95, 3.9], [11.8, -18, 0.1, 6.4]],
];

/** Un trazo de pincel apoyado en la cara. */
const pincel = (s: Craneo, puntos: readonly (readonly [x: number, y: number, r: number])[], sale: number, chato = 0.7): Forma => tubo(puntos.map(([x, y, r]) => [x, y, alFrente(s, x, y) + sale, r] as const), chato, 0.06);

/** Lo que va encima de la cara de siempre: las cejas, los labios, el delineado, las pecas y lo chiquito y dorado. */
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
  // Cejas rectas y llenas, encima de las de siempre.
  if (suma.includes("cejas")) for (const l of LADOS) {
    t.tinta = TINTA.peloClaro;
    t.superficie(pincel(s, [[2 * l, 5.6, 0.45], [3.4 * l, 5.75, 0.8], [5.6 * l, 5.95, 0.84], [7.8 * l, 5.8, 0.6], [9.8 * l, 4.9, 0.1]], t.fino ? 0.2 : 0.5, 0.5), t.fino ? 6 : DE_FRENTE, t.fino ? 10 : parejo(4));
  }
  // La boca cerrada, con los labios llenos y juntos y el de arriba en forma de corazón. Va en lugar de la de siempre, en todos sus gestos.
  if (suma.includes("llenos")) {
    const gordo = t.nivel < 2 ? 1 : 1.25, vuelta = t.fino ? 7 : [-0.2, 0.2], pasos = t.fino ? 14 : parejo(t.nivel < 2 ? 6 : 4);
    let quedan = 0;
    t.idx.forEach((v) => { if (!(t.dat[4 * v]! in CERRADAS)) t.idx[quedan++] = v; });
    t.idx.length = quedan;
    for (const [hueso, [ancho, y0, sube]] of Object.entries(CERRADAS)) {
      // De lejos la sonrisa amplia es la de siempre.
      if (!t.fino && +hueso === HUESO.bocaAmplia) continue;
      const labio = (corre: number, gruesos: readonly number[], sale: number): Forma => pincel(s, gruesos.map((r, i) => { const k = (2 * i) / (gruesos.length - 1) - 1; return [k * ancho * gordo, y0 + sube * Math.abs(k) ** 1.7 + corre * (1 - k * k), r * gordo] as const; }), sale, 0.85);
      t.huesos = +hueso;
      t.tinta = TINTA.lengua;
      t.superficie(labio(0.42, [0.1, 0.44, 0.74, 0.58, 0.74, 0.44, 0.1], 0.3), vuelta, pasos);
      t.superficie(labio(-0.54, [0.1, 0.54, 0.88, 1, 0.88, 0.54, 0.1], 0.3), vuelta, pasos);
      if (!t.fino) continue;
      // La comisura: una línea fina, de un rojo más oscuro, hundida entre los dos.
      t.tinta = TINTA.peloSombra;
      t.superficie(labio(0, [0.05, 0.1, 0.11, 0.12, 0.11, 0.1, 0.05], 0.9), 4, 14);
    }
  }
  // El delineado, que termina en punta hacia afuera y arriba, y las pestañas. Van con los ojos abiertos: si los cierra, se guardan.
  if (suma.includes("delineado") && t.nivel < 2) for (const hueso of [HUESO.ojos, HUESO.ojosFiesta]) for (const l of LADOS) {
    const x = 5.4 * l, y = 0.7, raya = (sale: number, ...p: [number, number, number][]): void => t.superficie(pincel(s, p.map(([a, b, r]) => [x + a * l, y + b, r] as const), sale), t.fino ? 5 : DE_FRENTE, t.fino ? 10 : parejo(4));
    t.huesos = hueso;
    t.tinta = TINTA.tinta;
    raya(0.4, [-2.3, 0.4, 0.14], [-1.4, 1.95, 0.42], [0.3, 2.6, 0.55], [1.9, 1.8, 0.6], [3, 1.5, 0.46], [4.9, 3, 0.06]);
    if (!t.fino) continue;
    raya(0.35, [2, 1.3, 0.3], [2, -0.2, 0.2], [1.4, -1.6, 0.08]);
    for (const [a, b, c, d] of [[0.9, 2.6, 1.5, 3.9], [2.6, 1.8, 4, 3.6]] as const) raya(0.35, [a, b, 0.24], [(a + c) / 2 + 0.15, (b + d) / 2 - 0.1, 0.17], [c, d, 0.04]);
  }
  t.huesos = HUESO.cabeza;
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

/** Las bocas cerradas, cada una con su hueso: medio ancho, altura y cuánto suben las puntas. */
const CERRADAS: Readonly<Record<number, readonly [ancho: number, y: number, sube: number]>> = {
  [HUESO.boca]: [2.6, -7.3, 0.62], [HUESO.bocaAmplia]: [3.2, -7.4, 1], [HUESO.bocaTriste]: [2.4, -7, -0.5], [HUESO.bocaChica]: [2.2, -7.3, 0.4],
};

/** Las pecas, debajo de los ojos y sobre la nariz: [x, y, tamaño]. Siempre en el mismo lugar. */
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
const [BAJO] = RUEDO, CAIDA = silueta([[...RUEDO], [8.6, 11.9, 10.6], [10.6, 10.9, 9.5], [12.8, 9.7, 8.2], [15.4, 8.95, 7.45, 0.3], [17, 8.8, 7.3, 0.3]], 0.88);
/** Los pliegues: más hondos abajo y ninguno en la cintura. */
const pliegues = (u: number, y: number): number => 0.62 * suave(15.4, BAJO + 1, y) * Math.cos(TAU * 11 * u);
/** La pollera sigue a la cadera, y su ruedo sube cuando las piernas lo piden (`vuelo`, en `poses.ts`). */
const deLaPollera = (p: P3): Reparto => [HUESO.cadera, HUESO.cuelga, suave(14.6, BAJO + 1, p[1])];

/** Dónde van las perlitas de la polera: salteadas, las de adelante y las de atrás. */
const PERLITAS = [
  [-5.4, 27.6], [5.3, 27], [-5, 23.7], [4.6, 23.2], [-7.6, 20.4], [-1.6, 19.4], [6.9, 20.2], [-6, 16.6], [6.4, 16.2], [-7.7, 13.2], [-0.4, 12.7], [6, 13.1],
] as const;
/** Las letras del pecho, de tres por cinco, apenas inclinadas. */
const LETRAS: Readonly<Record<string, string>> = { T: "111010010010010", i: "010000010010010", n: "000110101101101", k: "100101110110101", a: "000110011101111", z: "000111001010111", o: "000111101101111" };

/** Las flores de la tela: a qué giro y altura va cada una, qué tan grande es y de qué color. Las del pecho, las de la pollera y las de una manga. */
type Motivo = readonly [u: number, y: number, r: number, tinta: number];
const ROSA = TINTA.lengua, AZUL = TINTA.cosa2;
const EN_EL_PECHO: readonly Motivo[] = [[-0.09, 25.4, 1.35, ROSA], [0.07, 22.4, 1.5, ROSA], [-0.1, 19.2, 1.2, AZUL], [0.13, 18.2, 1.1, ROSA], [0.4, 24, 1.5, ROSA], [0.58, 20.4, 1.5, ROSA], [0.44, 18.4, 1.1, AZUL]];
const EN_LA_POLLERA: readonly Motivo[] = Array.from({ length: 13 }, (_, i): Motivo => [(i + 0.5) / 13, i % 2 ? 12.8 : 9.9, i % 2 ? 1.25 : 1.6, i % 4 === 1 ? AZUL : ROSA]);
const EN_LA_MANGA: readonly Motivo[] = [[0.03, 23.4, 1.45, ROSA], [0.22, 26, 1.1, AZUL], [0.33, 22, 1.4, ROSA], [0.6, 24, 1.4, ROSA]];
const MANGA_DE_GLOBO = silueta([[19.2, 4.1, 4.1], [21, 5.15, 5.15], [23.4, 5.25, 5.25], [25.8, 4.75, 4.75], [28, 3.7, 3.7]]);

/** Una flor chata sobre la tela, con dos hojitas. `en` dice dónde está la tela a un giro, una altura y una distancia, y `ancho`, su radio. De lejos es una manchita. */
function motivo(t: Taller, en: (u: number, y: number, sale: number) => P3, u0: number, y0: number, r: number, tinta: number, ancho: number): void {
  const disco = (du: number, dy: number, rx: number, ry: number, giro: number, alto: number): Forma => (u, v) => {
    const k = 1 - v, a = rx * k * Math.sin(TAU * u), b = -ry * k * Math.cos(TAU * u), c = Math.cos(giro), d = Math.sin(giro);
    return en(u0 + (du + a * c - b * d) / (TAU * ancho), y0 + dy + a * d + b * c, 0.06 + alto * Math.sqrt(1 - k * k));
  };
  const pone = (color: number, f: Forma, lados: number): void => { t.tinta = color; t.superficie(f, t.fino ? lados : parejo(5), t.fino ? 2 : 1); };
  if (t.fino) for (const g of [0.5, 2.5]) pone(TINTA.ropa3, disco(1.25 * r * Math.cos(g), -1.1 * r * Math.sin(g) + 0.2, 0.75 * r, 0.32 * r, -g, 0.12), 7);
  pone(tinta, disco(0, 0, r, r * 0.92, 0, 0.3), 9);
  // Los pétalos de adentro, corridos, y el centro.
  if (!t.fino) return;
  pone(tinta === ROSA ? TINTA.gorro2 : TINTA.ropa, disco(-0.1 * r, 0.12 * r, 0.62 * r, 0.52 * r, 0.5, 0.42), 7);
  pone(tinta, disco(0.05 * r, 0.1 * r, 0.33 * r, 0.27 * r, 0.5, 0.52), 6);
}

/** Las flores del pecho, de la espalda y de la pollera. */
function estampar(t: Taller): void {
  // Muy de lejos quedan solo las más grandes.
  const seVe = ([, , r]: Motivo): boolean => t.nivel < 2 || r > 1.4;
  for (const [u, y, r, tinta] of EN_EL_PECHO.filter(seVe)) motivo(t, (w, h, sale) => enAltura(TRONCO, w, h, 0.5 + sale), u, y, r, tinta, 7.6);
  t.huesos = deLaPollera;
  for (const [u, y, r, tinta] of EN_LA_POLLERA.filter(seVe)) motivo(t, (w, h, sale) => enAltura(CAIDA, w, h, pliegues(w, h) + sale), u, y, r, tinta, 10.5);
}

/** El lazo de la cintura, con sus dos cintas. */
function lazo(t: Taller): void {
  const mx = 6.1, mz = alFrente(TRONCO, mx, 15.7) + 0.9;
  for (const l of LADOS) t.superficie(girada(bulto([mx + 1.75 * l, 16.1, mz], [1.75, 0.95, 0.7], 0.8), 2, 20 * l, [mx, 15.7, mz]), 10, 6);
  t.superficie(bulto([mx, 15.7, mz + 0.35], [0.75, 0.8, 0.7]), 8, 5);
  t.huesos = deLaPollera;
  for (const [dx, largo] of [[-0.7, 6.4], [0.9, 7.6]] as const) t.superficie(tubo([[mx, 15.4, mz, 0.4], [mx + dx * 0.7, 13, mz + 1.4, 0.42], [mx + dx, 11, mz + 2.1, 0.42], [mx + dx * 1.3, 16 - largo, mz + 2.9, 0.5]], 0.7, 0.05), 6, 7);
}

/** Un vestido con vuelo y mangas abullonadas: con escote y un lazo o, con `flores`, cerrado y estampado. */
function vestido(t: Taller, flores: boolean): void {
  const delTronco = t.huesos, vueltas = t.fino ? (flores ? 44 : 66) : flores ? 22 : 33;
  // Los hombros y el escote son de piel. Con flores, la tela los tapa y termina en un cuello redondo.
  t.tinta = flores ? TINTA.ropa : TINTA.piel;
  t.superficie(faja(TRONCO, 22.8, 29.8, flores ? 0.42 : 0), 24, 5);
  t.tinta = TINTA.ropa;
  t.superficie(faja(TRONCO, 14.6, 25, (u, v) => 0.42 + 0.12 * Math.cos(TAU * 16 * u) * suave(0.35, 0, v)), 32, 8);
  // El volado del escote o del cuello, recto y fruncido.
  t.tinta = TINTA.ropa2;
  t.superficie((u, v) => {
    const g = TAU * v, y = (flores ? 29.2 : 25.1) + 0.3 * Math.cos(TAU * 2 * u), p = enAltura(TRONCO, u, y, 0.62 + 0.5 * Math.cos(g) + 0.26 * Math.cos(TAU * 26 * u));
    return [p[0], y + 0.72 * Math.sin(g), p[2]];
  }, t.fino ? (flores ? 52 : 78) : flores ? 18 : 26, t.nivel < 2 ? 6 : parejo(3));
  // La pollera, con su revés y el ruedo.
  t.huesos = deLaPollera;
  t.tinta = TINTA.ropa;
  const alto = 16.5 - BAJO, tela = (dentro: number): Forma => (u, v) => { const y = BAJO + alto * v; return enAltura(CAIDA, u, y + (1 - v) * 0.3 * Math.cos(TAU * 11 * u), pliegues(u, y) - dentro); };
  t.superficie(tela(0), vueltas, t.fino ? (flores ? 7 : 9) : 4);
  t.tinta = TINTA.ropaSombra;
  if (t.nivel < 2) t.superficie((u, v) => tela(0.5)(1 - u, v), t.fino ? 44 : 22, 3);
  t.tinta = TINTA.ropa2;
  t.superficie((u, v) => { const g = TAU * v, p = enAltura(CAIDA, u, BAJO + 0.2, pliegues(u, BAJO) + 0.16 + 0.42 * Math.cos(g)); return [p[0], p[1] + 0.5 * Math.sin(g) + 0.3 * Math.cos(TAU * 11 * u), p[2]]; }, vueltas, t.nivel < 2 && !(flores && !t.fino) ? 5 : parejo(3));
  // La faja de la cintura y el lazo, con sus dos cintas.
  t.huesos = delTronco;
  t.superficie(faja(TRONCO, 14.9, 16.5, (_u, v) => 0.55 + 0.35 * Math.sin(Math.PI * v)), 28, 3);
  if (flores) estampar(t);
  else lazo(t);
  // Las mangas: un globo hasta el codo, fruncido en el hombro y en el puño, y el brazo que asoma.
  aLosCostados(t, HOMBRO[0], (l) => {
    t.huesos = delBrazo(l);
    t.tinta = TINTA.piel;
    t.superficie(cano([[12.3, 0.05], [12.5, 1.7], [13.2, 2], [16, 2.2], [19.4, 2.35], [23, 2.3]]), 11, t.fino ? 6 : BRAZO);
    t.tinta = TINTA.ropa;
    const globo = cano([[18.7, 2.2], [18.5, 2.75], [19.2, 4.1], [21, 5.15], [23.4, 5.25], [25.8, 4.75], [28, 3.7], [29.6, 2.2], [30, 0.05]]);
    t.superficie((u, v) => { const [x, y, z] = globo(u, v), k = 1 + 0.055 * Math.cos(TAU * 13 * u) * (suave(0.34, 0.08, v) + suave(0.62, 0.9, v)); return [x * k, y, z * k]; }, t.fino ? (flores ? 32 : 52) : 14, t.fino ? (flores ? 10 : 14) : [0, 0.14, 0.32, 0.5, 0.64, 0.8, 1]);
    t.tinta = TINTA.ropa2;
    t.superficie(cano([[17.7, 2.3], [17.8, 2.8], [18.9, 2.95], [19.2, 2.5]]), 14, 3);
    if (flores) for (const [u, y, r, tinta] of EN_LA_MANGA) motivo(t, (w, h, sale) => { const [R] = MANGA_DE_GLOBO.en(h); return [(R + sale) * Math.sin(TAU * w), h, (R + sale) * 1.04 * Math.cos(TAU * w)]; }, u * l, y, r, tinta, 5);
    mano(t, l, false);
    if (l > 0) mano(t, l, true);
  });
  t.huesos = delTronco;
}

export const ropas: PiezasAMedida["ropas"] = {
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
      [..."Tinkazo"].forEach((c, n) => [...(LETRAS[c] ?? "")].forEach((p, k) => { if (p === "1") letras.set(((k / 3) | 0) * 48 + n * 4 + (k % 3), TINTA.blanco); }));
      t.relieve(letras, (x, y) => { const X = -4.35 + x * 0.33 - (y - 2) * 0.07, Y = 18.4 - y * 0.36; return [X, Y, alFrente(TRONCO, X, Y)]; }, 0.14);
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
  "remera vestido": (t) => vestido(t, false),
  /** El mismo vestido, cerrado hasta el cuello y con flores en la tela. */
  "remera flores vestido": (t) => vestido(t, true),
};
