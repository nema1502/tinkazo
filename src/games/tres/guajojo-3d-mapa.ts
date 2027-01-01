import { hash } from "./ids";
import type { EntradaBase } from "./tipos";

/**
 * El Guajojó en 3D, la cuenta pura: en qué hoja está cada persona, cómo salta a la que sigue y desde dónde mira la cámara. Sin
 * three.js ni DOM: se prueba en Node.
 *
 * Quién sigue en vela, a quién se le apaga, cuándo canta el ave y cuándo mira lo dice el plan del juego (`pixi/guajojo-plan.ts`), en
 * el segundo exacto. Acá se decide solo cómo se ve. El curichi tiene filas de hojas de victoria, de la orilla de la sala al tronco
 * donde está el ave. Cada verso del canto, quienes siguen en vela saltan a una hoja más cerca de ella. Quien se duerme se queda en la
 * suya hasta el amanecer, y nadie le cae encima.
 *
 * Las medidas van en metros de este mundo, y `K` dice cuántas unidades del 3D es uno. El tronco está en el cero, el agua en y = 0 y
 * la sala mira desde z positivo.
 */

/** Cuántas unidades del 3D es un metro del curichi. */
export const K = 4;
/** Lo que mide el palo entero con el ave, de la raíz a la coronilla, y cuánto de eso queda abajo del agua. */
export const ALTO_AVE = 8.6;
export const HUNDIDO = 1.3;
/** En una pantalla parada el ave es un poco más chica: arriba está el contador, y su cara tiene que quedar debajo. */
export const tamanoDelAve = (aspecto: number): number => (esParada(aspecto) ? 0.8 : 1);
/** El número con que `pantallaDe` contesta dónde está la cabeza del ave. */
export const ID_AVE = -1;
/**
 * Con `DE_PIE - i`, `pantallaDe` contesta dónde estaría la cabeza de la persona `i` parada en su hoja, aunque se esté desplomando: ahí
 * se ancla su nombre, que se lee mientras ella cae.
 */
export const DE_PIE = -2;
/** La coronilla del ave, en lo que mide el palo entero desde la raíz, y lo que mide su cara de ahí para abajo. */
export const CORONA_AVE = 0.9, CARA_AVE = 0.34;
/** El alto de la hoja sobre el agua: ahí pisa la gente. */
export const PISO = 0.05;

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
export const suave = (v: number): number => {
  const x = c01(v);
  return x * x * (3 - 2 * x);
};
const entre = (a: number, b: number, k: number): number => a + (b - a) * k;

/* ------------------------------------------------------------------ la cámara */

/** Desde dónde se mira: el lugar, a qué altura del tronco apunta y con qué ángulo (vertical, en radianes). */
export interface Plano {
  x: number;
  y: number;
  z: number;
  mira: number;
  fov: number;
}
/** Lo que el 2D dice del momento y la cámara usa. Nada de esto sabe quién gana. */
export interface Momento {
  /** La hora del juego. */
  t: number;
  /** De 0 a 1: cuánto entró la cámara (0 al ras del agua, entre las hojas). */
  entra: number;
  /** De 0 a 1: el ave canta. */
  canto: number;
  /** De 0 a 1: el ave calló y mira. */
  calla: number;
  /** De 0 a 1: quedan los últimos. */
  casi: number;
  /** De 0 a 1: cuánto va de la noche. */
  va: number;
  /** Segundos desde que amanece, o negativo si todavía es de noche. */
  alba: number;
  /** Segundos desde el golpe, o negativo si todavía no cayó. */
  tau: number;
}

const g = Math.PI / 180;
type Planos = Readonly<Record<"entrada" | "base" | "canto" | "calla" | "casi" | "alba" | "golpe", Plano>>;
/**
 * Los planos de una pantalla acostada, y los de una parada: ahí el contador ocupa arriba y el ave va más abajo. En todos, desde que
 * llegan hasta que amanece, entra la gente entera arriba de lo que dice el relator, también quien ya se durmió: nadie queda afuera.
 */
const ACOSTADA: Planos = {
  entrada: { x: 1.6, y: 1.1, z: 21.5, mira: 1.9, fov: 34 * g },
  base: { x: 0, y: 5.6, z: 20.2, mira: 1.2, fov: 36.5 * g },
  canto: { x: 0, y: 4.6, z: 20.2, mira: 1.6, fov: 36 * g },
  calla: { x: 0, y: 5.8, z: 20.7, mira: 1.1, fov: 36 * g },
  casi: { x: 0, y: 5.6, z: 19.8, mira: 1.15, fov: 36 * g },
  alba: { x: 0, y: 5.6, z: 20.0, mira: 1.4, fov: 36 * g },
  golpe: { x: 0, y: 5.4, z: 20.4, mira: 2.55, fov: 36 * g },
};
const PARADA: Planos = {
  entrada: { x: 0.8, y: 1.4, z: 21, mira: 3.4, fov: 46 * g },
  base: { x: 0, y: 7.4, z: 20, mira: 1.7, fov: 46 * g },
  canto: { x: 0, y: 5.6, z: 19.2, mira: 2.3, fov: 46 * g },
  calla: { x: 0, y: 7.3, z: 20.5, mira: 1.7, fov: 46 * g },
  casi: { x: 0, y: 6.2, z: 19, mira: 1.9, fov: 46 * g },
  alba: { x: 0, y: 5.4, z: 19.4, mira: 2.6, fov: 48 * g },
  golpe: { x: 0, y: 5.4, z: 19.6, mira: 3.45, fov: 47 * g },
};
export const esParada = (aspecto: number): boolean => aspecto < 0.92;
export const planosDe = (aspecto: number): Planos => (esParada(aspecto) ? PARADA : ACOSTADA);

function mezcla(a: Plano, b: Plano, k: number): Plano {
  return { x: entre(a.x, b.x, k), y: entre(a.y, b.y, k), z: entre(a.z, b.z, k), mira: entre(a.mira, b.mira, k), fov: entre(a.fov, b.fov, k) };
}

/** Hasta dónde bajan los pies de quien está más adelante cuando amanece en una pantalla parada, contra el alto. */
const PIES = 0.8;
/**
 * Con dos o tres personas todas terminan al pie del ave, y adelante de ellas quedaba un tercio de la pantalla de agua vacía. Con `frente`,
 * la profundidad de quien está más adelante, la cámara apunta más arriba hasta que esos pies llegan a `PIES`. Si ya llegan, es la misma.
 */
function hastaLosPies(p: Plano, frente: number): Plano {
  return { ...p, mira: Math.max(p.mira, p.y - p.z * Math.tan(Math.atan(p.y / (p.z - frente)) - Math.atan((2 * PIES - 1) * Math.tan(p.fov / 2)))) };
}
/** Qué tan adelante está la gente cuando amanece. Quien gana solo se va a la hoja del medio: cuentan los demás. */
export function frenteDe(e: EntradaGuajojo, noche: Noche, lugares?: readonly { readonly z: number }[]): number {
  const en: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }, solo = e.gente.filter((p) => p.hace < 0).length === 1;
  return e.gente.reduce((z, p, i) => (solo && p.hace < 0 ? z : Math.max(z, (lugares?.[i] ?? noche.donde(i, e.cantos, 0, en)).z)), noche.plaza.medio.z);
}

/** La cámara de este momento. Es función de la hora y de la fase: la misma ronda se ve igual en todas las pantallas. */
export function camaraDe(m: Momento, aspecto: number, frente = Infinity): Plano {
  const P = planosDe(aspecto);
  let p = mezcla(P.entrada, P.base, suave(m.entra));
  p = mezcla(p, P.canto, suave(m.canto) * suave(m.entra));
  p = mezcla(p, P.calla, suave(m.calla));
  // A cada canto, un poco más cerca del ave.
  p = { ...p, z: p.z - 1.1 * m.va };
  p = mezcla(p, P.casi, suave(m.casi));
  if (m.alba >= 0) p = mezcla(p, P.alba, suave(m.alba / 1.3));
  if (m.tau >= 0) p = mezcla(p, P.golpe, 1 - Math.pow(1 - c01(m.tau / 1.2), 3));
  if (m.alba >= 0 && frente < p.z && esParada(aspecto)) p = mezcla(p, hastaLosPies(p, frente), suave(m.alba / 1.3));
  // Respira, como si la cámara también flotara.
  return { ...p, x: p.x + 0.2 * Math.sin(m.t * 0.31), y: p.y + 0.07 * Math.sin(m.t * 0.53 + 1) };
}

/** Dónde cae en la pantalla un punto del curichi con esa cámara, en píxeles, o null si queda atrás de ella. La misma cuenta que hace three.js. */
export function enPantalla(p: Plano, w: number, h: number, x: number, y: number, z: number): { x: number; y: number } | null {
  const f = [-0.65 * p.x, p.mira - p.y, -p.z] as const, largo = Math.hypot(...f), llano = Math.hypot(f[0], f[2]), d = [x - p.x, y - p.y, z - p.z] as const;
  const lejos = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / largo;
  if (lejos <= 0.1) return null;
  const derecha = (d[2] * f[0] - d[0] * f[2]) / llano, arriba = (d[1] * llano * llano - f[1] * (d[0] * f[0] + d[2] * f[2])) / (llano * largo), k = h / (2 * Math.tan(p.fov / 2) * lejos);
  return { x: w / 2 + derecha * k, y: h / 2 - arriba * k };
}

/** Al revés: hacia dónde queda, desde esa cámara, un lugar de la pantalla (`x` e `y` de 0 a 1, desde arriba a la izquierda). */
export function haciaLaPantalla(p: Plano, aspecto: number, x: number, y: number): { x: number; y: number; z: number } {
  const f = [-0.65 * p.x, p.mira - p.y, -p.z] as const, largo = Math.hypot(...f), llano = Math.hypot(f[0], f[2]), k = Math.tan(p.fov / 2), a = (2 * x - 1) * k * aspecto, b = (1 - 2 * y) * k;
  const d = [f[0] / largo - (a * f[2]) / llano - (b * f[1] * f[0]) / (llano * largo), f[1] / largo + (b * llano) / largo, f[2] / largo + (a * f[0]) / llano - (b * f[1] * f[2]) / (llano * largo)] as const, l = Math.hypot(...d);
  return { x: d[0] / l, y: d[1] / l, z: d[2] / l };
}
/**
 * La luna de una pantalla parada: a la derecha, en el hueco que dejan los botones de arriba y el contador. `y` y `radio`, contra el alto de
 * la pantalla: dónde va el centro y cuánto mide.
 */
export const LUNA_PARADA = { x: 0.835, y: 0.13, radio: 0.044 } as const;
/** Si algo de ese tamaño, puesto en ese lugar del monte, taparía la luna de una pantalla parada en algún momento de la noche. En metros. */
export function tapaLaLuna(aspecto: number, x: number, y: number, z: number, mide: number): boolean {
  if (!esParada(aspecto)) return false;
  const P = planosDe(aspecto);
  return [P.base, P.canto, P.calla, P.casi].some((c) => {
    const q = enPantalla(c, aspecto, 1, x, y, z);
    return !!q && Math.hypot(q.x - LUNA_PARADA.x * aspecto, q.y - LUNA_PARADA.y) < 1.1 * LUNA_PARADA.radio + mide / (2 * Math.tan(c.fov / 2) * (c.z - z));
  });
}

/** La mitad de lo que se ve a lo ancho a esa profundidad, desde el plano de siempre. */
export function mitadALaVista(aspecto: number, z: number): number {
  const b = planosDe(aspecto).base;
  return Math.tan(b.fov / 2) * aspecto * Math.max(1, b.z - z);
}

/* ------------------------------------------------------------------ el curichi */

/** Hasta dónde llega el agua atrás, y desde dónde se abre. */
const ATRAS = -8.6, ABRE = 4;
/** Qué tan ancha es el agua a esa profundidad: de ahí para afuera es monte. */
export function orillaDe(aspecto: number, z: number): number {
  const ancho = Math.max(4.6, Math.tan(planosDe(aspecto).base.fov / 2) * aspecto * 19 * 1.12);
  if (z >= ABRE) return ancho;
  const k = c01((ABRE - z) / (ABRE - ATRAS));
  return ancho * Math.sqrt(Math.max(0, 1 - Math.pow(k, 5)));
}

/* ------------------------------------------------------------- dónde va cada uno */

export interface Lugar {
  x: number;
  z: number;
}
export interface Plaza {
  /** Cuánto mide una persona, de los pies a la coronilla. */
  readonly F: number;
  /** Lo que mide de radio su hoja. */
  readonly hoja: number;
  /** Todas las hojas del agua, y en qué fila va cada una: la 0 es la de adelante, la más cercana a la sala. */
  readonly hojas: readonly (Lugar & { readonly fila: number })[];
  readonly filas: number;
  /** Cuántas filas ocupa la gente al llegar. */
  readonly llenas: number;
  /** En qué hoja llega cada persona. */
  readonly largada: readonly number[];
  /** Las hojas de los últimos, al pie del ave, de izquierda a derecha, y la hoja grande del medio, donde amanece quien gana. */
  readonly pie: readonly Lugar[];
  readonly medio: Lugar;
}

/** Lo que está quieto en el agua y nadie puede atravesar: el tronco con sus raíces. */
export const TRONCO = { x: 0, z: 0, r: 1.5 } as const;
/** Cuánto lugar ocupa cada quien de lado a lado y de atrás para adelante, contra lo que mide. */
const ANCHO = 1.24, HONDO = 1.02;
/** Lo que mide de radio la hoja de alguien, contra lo que mide esa persona. */
const HOJA = 0.47;

/** Cuántas filas más de las que ocupa la gente hacen falta para que haya adónde saltar. */
const deSobra = (n: number, saltos: number): number => Math.min(3, Math.max(1, saltos - 1));

/**
 * Las hojas del curichi para `n` personas en esta pantalla. `xs` es dónde llega cada una de lado a lado, como la puso el plan: el
 * orden de izquierda a derecha es ese. Cuanta más gente, más chicas las hojas y más filas. `saltos` es cuántas veces canta el ave.
 */
export function plazaDe(xs: readonly number[], aspecto: number, saltos = 3): Plaza {
  const n = Math.max(1, xs.length), parada = esParada(aspecto);
  const frente = 8.65, fondo = parada ? 3.0 : 3.1, tope = parada ? 1.5 : 1.75;
  const armar = (F: number): { hojas: (Lugar & { fila: number })[]; filas: number; llenas: number } => {
    const hojas: (Lugar & { fila: number })[] = [], filas = Math.floor((frente - fondo) / (HONDO * F)) + 1;
    let llenas = 0;
    for (let f = 0; f < filas; f++) {
      const z = frente - f * HONDO * F, media = Math.min(0.86 * mitadALaVista(aspecto, z), orillaDe(aspecto, z) - F) - 0.42 * F, paso = ANCHO * F;
      // Las filas se saltean: quien está atrás asoma por el hueco de los de adelante.
      const impar = f % 2 === 1, entran = Math.max(1, Math.floor((2 * media) / paso) + 1), cuantas = entran % 2 === (impar ? 0 : 1) ? entran : Math.max(impar ? 2 : 1, entran - 1);
      if (hojas.length < n) llenas = f + 1;
      for (let k = 0; k < cuantas; k++) hojas.push({ x: (k - (cuantas - 1) / 2) * paso, z: z - 0.02 * Math.abs(k - (cuantas - 1) / 2) * F, fila: f });
    }
    return { hojas, filas, llenas };
  };
  let F = tope, a = armar(F);
  // Nadie se queda sin hoja, sean los que sean: para eso se achican todo lo que haga falta. Para tener adónde saltar, hasta ahí nomás.
  while (a.hojas.length < n || (F > 0.16 && a.filas - a.llenas < deSobra(n, saltos))) a = armar((F *= 0.97));
  // La gente llena las primeras filas, de izquierda a derecha como la puso el plan, y en la última quedan en el medio.
  const orden = xs.map((x, i) => ({ x, i })).sort((p, q) => p.x - q.x || p.i - q.i).map((o) => o.i);
  const suyas = a.hojas.map((h, j) => ({ ...h, j })).filter((h) => h.fila < a.llenas), sobran = suyas.length - n;
  const ultima = suyas.filter((h) => h.fila === a.llenas - 1).sort((p, q) => Math.abs(q.x) - Math.abs(p.x) || q.x - p.x).slice(0, sobran).map((h) => h.j);
  const elegidas = suyas.filter((h) => !ultima.includes(h.j)).sort((p, q) => p.x - q.x || p.z - q.z), largada = xs.map(() => 0);
  orden.forEach((i, k) => (largada[i] = (elegidas[k] as { j: number }).j));
  const w = parada ? Math.min(1.75, 0.5 * mitadALaVista(aspecto, 3)) : 2.7, junto = Math.max(1.25 * F, 0.86 * w);
  return {
    F, hoja: HOJA * F, hojas: a.hojas, filas: a.filas, llenas: a.llenas, largada,
    pie: [-w - junto, -w, w, w + junto].map((x) => ({ x, z: 1.9 + (Math.abs(x) > w ? -0.5 : 0) })), medio: { x: 0, z: fondo - 0.75 },
  };
}

/** La forma de la pantalla: la de la parte donde entra todo, y la de lo que se ve a lo ancho. */
export interface Forma {
  readonly aspecto: number;
  readonly ancho: number;
}
/**
 * Si con esta forma hay que armar el curichi de nuevo. Un cambio chico (la barra del navegador que se va, una ventana que se acomoda)
 * no mueve nada: las hojas entran igual. Dar vuelta el celular sí.
 */
export const esOtraForma = (a: Forma, b: Forma): boolean => esParada(a.aspecto) !== esParada(b.aspecto) || Math.abs(Math.log(a.aspecto / b.aspecto)) > 0.05 || Math.abs(Math.log(a.ancho / b.ancho)) > 0.05;

/** El orden de izquierda a derecha en que llegan: el del plan, corrido `corrida` lugares. Es lo que recibe `plazaDe`. */
export function ordenDeLlegada(xs: readonly number[], corrida: number): number[] {
  const n = xs.length, va = xs.map(() => 0);
  xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x || a.i - b.i).forEach(({ i }, k) => (va[i] = (k + corrida) % n));
  return va;
}

/** Un salto: de dónde a dónde, y cuándo, de 0 a 1 en el canto. */
export interface Salto {
  readonly de: Lugar;
  readonly a: Lugar;
  desde: number;
  hasta: number;
  /** Cuánto más alto de lo común va, para pasar por arriba de alguien. */
  alto: number;
  /** Cuántos metros se abre hacia la sala en el medio del salto, para pasar por delante de alguien. */
  panza?: number;
  /** Qué tan de golpe sube y baja: 1 es un arco redondo, y con menos sale y cae más derecho, para pasar por arriba de quien tiene pegado. */
  empina?: number;
  /** Lo menos que puede subir `alto`: con eso pasa por arriba de quienes duermen en el camino. */
  piso?: number;
}
/** Dónde está alguien ahora. */
export interface Donde extends Lugar {
  /** Cuánto subió del agua, en veces lo que mide. Agachándose para saltar es negativo. */
  sube: number;
  /** De 0 a 1 cuánto va en el aire, o -1 si pisa su hoja. */
  aire: number;
  /** Hace cuánto cayó, de 0 a 1 en el canto, o -1: ahí la hoja se hunde y hace ondas. */
  cayo: number;
}

/** Cuánto pesa, al elegir una hoja, que desde ahí se tape a alguien que duerme. */
const TAPA = 4;

/** Hasta cuánta gente se cuida esa cara: con más, son de unos pocos píxeles, y mirarlas a todas frena el cuadro. */
const CON_CARA_AL_SALTAR = 100;

/** Cuánto dura un salto, contra lo que dura el canto. */
const VUELO = 0.27;
/** De a cuántas personas, y de a cuántas formas de saltar, se va contando un canto por adelantado: cada pedazo son unos pocos milisegundos en un celular. */
const DE_A = 8, FORMAS_DE_A = 6;
/** Cada cuánto del canto se mira si dos se tocan, y a qué horas y alturas prueba saltar quien se toca con alguien. */
const PASO = 0.02, MIRADAS = Math.round(1 / PASO) + 1, HORAS = [0, 0.04, -0.04, 0.08, -0.08, 0.13, -0.13, 0.18, -0.18, 0.25, -0.25, 0.33, -0.33, 0.42, -0.42, 0.5, -0.5], ALTURAS = [0, 0.35, 0.7, 1.05];
/**
 * Las formas de saltar, de la que menos cambia a la que más: derecho, abriéndose para adelante o para atrás (en lo que mide la persona), y si
 * ni así alcanza, subiendo y bajando más de golpe.
 */
const FORMAS_DE_SALTAR = [[0, 1], [0.7, 1], [-0.7, 1], [1.2, 1], [-1.2, 1], [1.7, 1], [0, 0.4], [0.7, 0.4], [-0.7, 0.4]].map(([panza = 0, empina = 1]) => HORAS.flatMap((corre) => ALTURAS.map((mas) => ({ corre, mas, panza, empina }))));

/**
 * Los saltos de una punta a la otra de la noche. Cada canto se cuenta una sola vez, con lo que la sala ya vio cuando empieza: quién
 * se durmió hasta ahí. Por eso el lugar de nadie adelanta lo que viene.
 */
export class Noche {
  private readonly cantos: (Salto | null)[][] = [];
  /** En qué hoja está cada persona después de cada canto. Los números de más son las del pie del ave. */
  private readonly hojas: number[][];
  /** En qué número empieza cada fila de hojas. Van de izquierda a derecha y parejas, así que de un lugar salen las hojas que tiene cerca. */
  private readonly desde: number[] = [];
  /** `lados` dice hacia qué lado le quedan los pies a cada quien cuando se acuesta (1 o -1): la cara le queda para el otro. */
  constructor(readonly plaza: Plaza, private readonly saltos: number, readonly lados: readonly number[] = []) {
    this.hojas = [[...plaza.largada]];
    plaza.hojas.forEach((h, j) => { if (h.fila === this.desde.length) this.desde.push(j); });
    this.desde.push(plaza.hojas.length);
  }

  /** Las hojas de esa fila que quedan a menos de `cerca` metros de `x`, de lado a lado. Con miles de personas, mirarlas todas congelaba el canto. */
  private enLaFila(fila: number, x: number, cerca: number, hace: (j: number) => void): void {
    const de = this.desde[fila] as number, a = (this.desde[fila + 1] ?? de) - 1, x0 = (this.plaza.hojas[de] as Lugar | undefined)?.x ?? 0, paso = ANCHO * this.plaza.F;
    for (let j = Math.max(de, de + Math.ceil((x - cerca - x0) / paso - 1e-6)); j <= Math.min(a, de + Math.floor((x + cerca - x0) / paso + 1e-6)); j++) hace(j);
  }

  private lugar(h: number): Lugar {
    const P = this.plaza;
    return h < P.hojas.length ? (P.hojas[h] as Lugar) : (P.pie[h - P.hojas.length] as Lugar);
  }

  private *siguiente(c: number, dormidos: readonly boolean[]): Generator<undefined, number[]> {
    const P = this.plaza, antes = this.hojas[c] as number[], va = [...antes], quedan = antes.map((_, i) => i).filter((i) => !dormidos[i]);
    const x = (i: number): number => this.lugar(antes[i] as number).x;
    if (c >= this.saltos - 1 && quedan.length <= P.pie.length) {
      // El último canto: al pie del ave, uno al lado del otro y sin cruzarse.
      const lugares = quedan.length <= 2 ? [1, 2] : quedan.length === 3 ? [0, 1, 2] : [0, 1, 2, 3];
      if (quedan.length === 3 && [...quedan].reduce((s, i) => s + x(i), 0) > 0) lugares.splice(0, 3, 1, 2, 3);
      if (quedan.length === 1) lugares.splice(0, 2, x(quedan[0] as number) < 0 ? 1 : 2);
      [...quedan].sort((a, b) => x(a) - x(b) || a - b).forEach((i, k) => (va[i] = P.hojas.length + (lugares[k] as number)));
      return va;
    }
    const ocupadas = new Set(antes), fila = (h: number): number => (P.hojas[h] as { fila: number }).fila;
    // Hasta qué fila llega este canto: el camino que falta, repartido entre los cantos que quedan.
    const hasta = P.llenas - 1 + Math.round(((P.filas - P.llenas) * (c + 1)) / Math.max(1, this.saltos - 1));
    // Nadie se para delante de la cara de alguien que duerme más atrás: acostado queda bajo, y desde la sala no se lo vería.
    const caras = antes.flatMap((h, i) => (dormidos[i] && antes.length <= CON_CARA_AL_SALTAR ? [{ x: this.lugar(h).x - 0.24 * (this.lados[i] ?? 0) * P.F, z: this.lugar(h).z }] : []));
    const tapa = (q: Lugar): number => caras.reduce((s, d) => s + (q.z > d.z && q.z - d.z < 3.3 * P.F ? c01((0.62 - Math.abs(q.x - d.x) / P.F) / 0.25) : 0), 0);
    let van = 0;
    // Primero saltan los de adelante, que dejan libre su hoja.
    for (const i of quedan.sort((a, b) => fila(antes[b] as number) - fila(antes[a] as number) || Math.abs(x(a)) - Math.abs(x(b)) || a - b)) {
      if (++van % DE_A === 0) yield;
      const h = antes[i] as number, f0 = fila(h), quiere = Math.min(hasta, f0 + Math.max(1, Math.round((hasta - f0) * 0.75)));
      // Si donde está ya tapa a alguien, también le sirve una hoja de al lado.
      const estorba = tapa(P.hojas[h] as Lugar);
      let mejor = -1, costo = Infinity;
      for (let f = f0; f <= Math.min(P.filas - 1, hasta + (estorba > 0.3 ? 1 : 0)); f++) if (1.3 * Math.abs(f - quiere) < costo) this.enLaFila(f, x(i), 3.4 * P.F, (j) => {
        const q = P.hojas[j] as Plaza["hojas"][number];
        if (ocupadas.has(j) || (f === f0 && tapa(q) >= estorba - 0.3)) return;
        const lado = Math.abs(q.x - x(i)) / P.F, v = lado + 1.3 * Math.abs(f - quiere) + (0.16 * Math.abs(q.x)) / P.F;
        if (lado < 3.4 && v < costo && v + TAPA * tapa(q) < costo) {
          costo = v + TAPA * tapa(q);
          mejor = j;
        }
      });
      if (mejor < 0) continue;
      ocupadas.delete(h);
      ocupadas.add(mejor);
      va[i] = mejor;
    }
    return va;
  }

  /** Cuenta el canto `c` si todavía no se contó. `dormidos(c)` dice, para cada persona, si ya dormía cuando empezó. */
  contar(c: number, dormidos: (c: number) => readonly boolean[]): void {
    while (this.cantos.length <= c) this.unPedazo(dormidos);
  }

  private enObra: Generator<undefined, void> | null = null;
  /**
   * Cuenta un pedacito más, hasta el canto `c`, para tenerlo listo antes de que empiece: contarlo todo de golpe en su primer cuadro daba un
   * tirón en un celular. Da lo mismo que contarlo entero. Dice si todavía falta.
   */
  adelantar(c: number, dormidos: (c: number) => readonly boolean[]): boolean {
    const falta = (): boolean => this.cantos.length <= Math.min(c, this.saltos - 1);
    if (falta()) this.unPedazo(dormidos);
    return falta();
  }
  private unPedazo(dormidos: (c: number) => readonly boolean[]): void {
    this.enObra ??= this.armarCanto(this.cantos.length, dormidos(this.cantos.length));
    if (this.enObra.next().done) this.enObra = null;
  }

  private *armarCanto(k: number, d: readonly boolean[]): Generator<undefined, void> {
    const antes = this.hojas[k] as number[], despues = yield* this.siguiente(k, d);
    // De a uno, empezando por quienes están más cerca del ave: cada cual cae en una hoja que ya quedó libre.
    const turno = antes.map((_, i) => i).filter((i) => !d[i]).sort((a, b) => this.lugar(antes[a] as number).z - this.lugar(antes[b] as number).z || a - b), saltos: (Salto | null)[] = antes.map(() => null);
    turno.forEach((i, q) => {
      const desde = 0.1 + (0.5 * q) / Math.max(1, turno.length - 1 || 1);
      saltos[i] = { de: this.lugar(antes[i] as number), a: this.lugar(despues[i] as number), desde, hasta: desde + VUELO, alto: 0 };
    });
    yield;
    yield* this.sobreQuienDuerme(saltos, turno, antes, despues, d);
    if (turno.length <= 64) yield* this.sinTocarse(saltos, turno, antes.flatMap((h, i) => (d[i] ? [this.lugar(h)] : [])));
    this.cantos.push(saltos);
    this.hojas.push(despues);
  }

  /** Quien ya duerme no se mueve: el que salta le pasa por arriba, tan alto como haga falta. */
  private *sobreQuienDuerme(saltos: readonly (Salto | null)[], turno: readonly number[], antes: readonly number[], despues: readonly number[], duerme: readonly boolean[]): Generator<undefined, void> {
    const P = this.plaza, en = new Set(antes.filter((_, i) => duerme[i]));
    if (!en.size) return;
    let van = 0;
    for (const i of turno) {
      if (++van % DE_A === 0) yield;
      const s = saltos[i] as Salto, f = [antes[i] as number, despues[i] as number].map((h) => P.hojas[h]?.fila ?? P.filas - 1), debajo: Lugar[] = [];
      const x = (s.de.x + s.a.x) / 2, cerca = Math.abs(s.de.x - s.a.x) / 2 + ACOSTADO.r * P.F;
      for (let q = Math.max(0, Math.min(...f) - 1); q <= Math.min(P.filas - 1, Math.max(...f) + 1); q++) this.enLaFila(q, x, cerca, (j) => { if (en.has(j)) debajo.push(P.hojas[j] as Lugar); });
      if (!debajo.length) continue;
      // De los arcos que pasan por arriba de todos, el que menos cambia el salto.
      let mejor = Infinity;
      for (const empina of [1, 0.7, 0.5, 0.35]) {
        const base = saltoComun(s);
        let falta = 0;
        for (let u = 0.04; u < 0.97; u += 0.03) for (const o of debajo) if (Math.hypot(entre(s.de.x, s.a.x, u) - o.x, entre(s.de.z, s.a.z, u) - o.z) < ACOSTADO.r * P.F) falta = Math.max(falta, ACOSTADO.alto / Math.pow(4 * u * (1 - u), empina) - base);
        if (falta + 0.8 * (1 - empina) < mejor - 1e-9) {
          mejor = falta + 0.8 * (1 - empina);
          s.alto = s.piso = falta;
          if (empina < 1) s.empina = empina;
          else delete s.empina;
        }
      }
    }
  }

  /**
   * Que nadie atraviese a nadie en el aire. Primero, el que ya va más alto sube lo que falta. A quien subiendo no le alcanza, porque el otro
   * también vuela, se le corre la hora: prueba salir antes o después, más alto, y si ni así, abriéndose para un costado del camino. Se queda
   * con lo que menos cambia sin tocar a nadie, ni a quien duerme.
   */
  private *sinTocarse(saltos: readonly (Salto | null)[], turno: readonly number[], duermen: readonly Lugar[]): Generator<undefined, void> {
    const F = this.plaza.F, de = (i: number): Salto => saltos[i] as Salto;
    // Solo se tocan los que pasan cerca: con ellos se compara, y con nadie más.
    const cerca = new Map(turno.map((i) => [i, turno.filter((j) => j !== i && seAcercan(de(i), de(j), F))])), p: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }, q: Donde = { ...p };
    yield;
    for (let vuelta = 0, choca = true; vuelta < 6 && choca; vuelta++) {
      choca = false;
      for (const [a, i] of turno.entries()) {
        (cerca.get(i) as number[]).forEach((j) => {
          if (turno.indexOf(j) <= a) return;
          const A = de(i), B = de(j);
          for (let k = A.desde; k <= B.hasta; k += 0.03) {
            saltar(A, k, p);
            saltar(B, k, q);
            if (Math.hypot(p.x - q.x, p.z - q.z) / F < HOMBROS && Math.abs(p.sube - q.sube) < ENCIMA) {
              const sube = q.aire > 0 && (p.aire < 0 || q.sube >= p.sube) ? B : A;
              sube.alto = Math.min((sube.piso ?? 0) + 0.7, sube.alto + 0.35);
              choca = true;
              return;
            }
          }
        });
        if (a % 2) yield;
      }
    }
    // Por dónde pasa cada uno, mirado a las mismas horas: se cuenta una vez, y otra solo si cambia su salto.
    const pasos = new Map<number, Float64Array>();
    for (const i of turno) {
      if (pasos.size % DE_A === DE_A - 1) yield;
      pasos.set(i, caminoDe(de(i)));
    }
    const otro = new Float64Array(3 * MIRADAS), abajo = duermen.filter((o) => turno.some((i) => Math.min(Math.abs(o.x - de(i).de.x), Math.abs(o.x - de(i).a.x)) < 3 * F));
    for (let vuelta = 0, mal = true; vuelta < 5 && mal; vuelta++) {
      mal = false;
      for (const i of turno) {
        const s = de(i), vecinos = (cerca.get(i) as number[]).map((j) => pasos.get(j) as Float64Array), pisa = (c: Float64Array, tope: number): number => vecinos.reduce((suma, v) => (suma > tope ? suma : suma + encimados(c, v, F)), 0);
        let mejor = pisa(pasos.get(i) as Float64Array, Infinity);
        if (!mejor) continue;
        mal = true;
        const antes = { desde: s.desde, alto: s.alto, panza: s.panza ?? 0, empina: s.empina ?? 1 };
        let va = { ...antes };
        for (const formas of FORMAS_DE_SALTAR) {
          if (!mejor) break;
          for (const [f, { corre, mas, panza, empina }] of formas.entries()) {
            if (f % FORMAS_DE_A === 0) yield;
            const desde = antes.desde + corre, golpe = Math.min(antes.empina, empina);
            if (!mejor) break;
            if (desde < 0.08 || desde + VUELO > 0.96) continue;
            const prueba: Salto = { ...s, desde, hasta: desde + VUELO, alto: (s.piso ?? 0) + mas, panza: panza * F, empina: golpe };
            caminoDe(prueba, otro);
            if (panza && tocaLoQuieto(prueba, F, abajo)) continue;
            const c = pisa(otro, mejor);
            if (c < mejor - 1e-9) {
              mejor = c;
              va = { desde, alto: prueba.alto, panza: panza * F, empina: golpe };
            }
          }
        }
        s.desde = va.desde;
        s.hasta = va.desde + VUELO;
        s.alto = va.alto;
        if (va.panza) s.panza = va.panza;
        else delete s.panza;
        if (va.empina < 1) s.empina = va.empina;
        caminoDe(s, pasos.get(i));
        yield;
      }
    }
  }

  /** Qué hojas hay ocupadas en el canto `c`, cuando va por `k`: llama a `hay` con cada una y cuánto se nota, de 0 a 1. */
  ocupadas(c: number, k: number, hay: (hoja: number, cuanto: number) => void): void {
    const saltos = this.cantos[c], antes = this.hojas[Math.min(c, this.hojas.length - 1)] as number[], despues = this.hojas[c + 1];
    antes.forEach((h, i) => {
      const s = saltos?.[i];
      if (!s || !despues) return hay(h, 1);
      hay(h, 1 - suave((k - s.hasta) / 0.2));
      hay(despues[i] as number, suave((k - s.desde + 0.05) / (s.hasta - s.desde)));
    });
  }

  /** Dónde está la persona `i` después de `c` cantos enteros y `k`, de 0 a 1, del que sigue. Deja la respuesta en `en`. */
  donde(i: number, c: number, k: number, en: Donde): Donde {
    const s = this.cantos[c]?.[i];
    en.sube = 0;
    en.aire = en.cayo = -1;
    if (!s) {
      const l = this.lugar((this.hojas[Math.min(c, this.hojas.length - 1)] as number[])[i] as number);
      en.x = l.x;
      en.z = l.z;
      return en;
    }
    return saltar(s, k, en);
  }
}

/** Lo que ocupa alguien acostado en su hoja: hasta dónde llega de costado y de alto, en lo que mide. */
const ACOSTADO = { r: 0.5, alto: 0.62 } as const;
/** Lo que sube un salto cualquiera, sin nadie en el camino: cuanto más lejos, un poco más. */
const saltoComun = (s: Salto): number => 0.48 + 0.1 * Math.min(4, Math.hypot(s.a.x - s.de.x, s.a.z - s.de.z));
/** Un salto en el momento `k`: se agacha, vuela por arriba y cae. */
export function saltar(s: Salto, k: number, en: Donde): Donde {
  const u = c01((k - s.desde) / (s.hasta - s.desde)), arco = 4 * u * (1 - u);
  en.x = entre(s.de.x, s.a.x, u);
  en.z = entre(s.de.z, s.a.z, u) + (s.panza ?? 0) * arco;
  en.aire = u > 0 && u < 1 ? u : -1;
  en.cayo = u >= 1 ? k - s.hasta : -1;
  const agacha = 0.07 * suave((k - s.desde + 0.09) / 0.07) * (u > 0 ? 0 : 1), cae = u >= 1 ? 0.07 * Math.sin(Math.PI * c01((k - s.hasta) / 0.12)) : 0;
  en.sube = (saltoComun(s) + s.alto) * (s.empina ? Math.pow(arco, s.empina) : arco) - agacha - cae;
  return en;
}

/** Desde qué distancia, de lado a lado, dos personas no se tocan, y desde cuánto más arriba una pasa sobre la otra. En lo que miden. */
const HOMBROS = 0.62, ENCIMA = 1.02;
const unoVa: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 };
/** Si dos saltos del mismo canto pasan uno cerca del otro. Con lo que se puede abrir cada uno para esquivar. */
function seAcercan(A: Salto, B: Salto, F: number): boolean {
  const lejos = (a: number, b: number, c: number, d: number): number => Math.max(Math.min(a, b) - Math.max(c, d), Math.min(c, d) - Math.max(a, b));
  return lejos(A.a.x, A.de.x, B.a.x, B.de.x) <= F && lejos(A.a.z, A.de.z, B.a.z, B.de.z) <= 2.7 * F;
}
/** Dónde está quien salta a cada hora del canto: el lugar y cuánto subió. */
function caminoDe(s: Salto, en: Float64Array = new Float64Array(3 * MIRADAS)): Float64Array {
  for (let q = 0; q < MIRADAS; q++) {
    const k = q * PASO;
    // Antes de agacharse y después de caer está quieto.
    if (!q || (k > s.desde - 0.1 && k < s.hasta + 0.13 + PASO)) saltar(s, k, unoVa);
    en[3 * q] = unoVa.x;
    en[3 * q + 1] = unoVa.z;
    en[3 * q + 2] = unoVa.sube;
  }
  return en;
}
/** Cuánto se pisan dos que saltan en el mismo canto: 0 si nunca se tocan. Entre una hora mirada y la que sigue se mueven: se les pide un poco más de aire. */
function encimados(A: Float64Array, B: Float64Array, F: number): number {
  const cerca = (HOMBROS + 0.1) * F, encima = ENCIMA + 0.08;
  let suma = 0;
  for (let q = 0; q < 3 * MIRADAS; q += 3) {
    const dx = A[q]! - B[q]!, dz = A[q + 1]! - B[q + 1]!, arriba = Math.abs(A[q + 2]! - B[q + 2]!);
    if (arriba >= encima || dx * dx + dz * dz >= cerca * cerca) continue;
    suma += Math.min(1 - Math.hypot(dx, dz) / cerca, 1 - arriba / encima) + 0.05;
  }
  return suma;
}
/** Si quien se abre para esquivar a alguien pasa por adentro del tronco o de alguien que duerme. */
function tocaLoQuieto(s: Salto, F: number, duermen: readonly Lugar[]): boolean {
  for (let u = 0.04; u < 0.97; u += 0.04) {
    saltar(s, s.desde + u * (s.hasta - s.desde), unoVa);
    if (Math.hypot(unoVa.x - TRONCO.x, unoVa.z - TRONCO.z) < TRONCO.r + 0.35 * F) return true;
    if (unoVa.sube < ACOSTADO.alto && duermen.some((o) => Math.hypot(unoVa.x - o.x, unoVa.z - o.z) < ACOSTADO.r * F)) return true;
  }
  return false;
}
/** A cuánto están los dos que quedaron más juntos, de quienes siguen en vela. Se los compara solo entre ellos: en una lista de miles son unos pocos. */
export function loMasJunto(lugares: readonly Lugar[], sigue: readonly boolean[]): number {
  const quienes = lugares.filter((_, i) => sigue[i]);
  let junto = 9;
  quienes.forEach((a, k) => {
    for (let j = k + 1; j < quienes.length; j++) junto = Math.min(junto, Math.hypot(a.x - quienes[j]!.x, a.z - quienes[j]!.z));
  });
  return junto;
}

/** Alguien que está en el camino de otro: dónde, y hasta qué altura llega, en metros. */
export interface EnElCamino extends Lugar {
  readonly alto: number;
}
/**
 * Quien ganó, en la hoja grande del medio: cuánto crece, cuánto la levanta su flor (en metros) y lo que miden las plumas de oro, contra lo que
 * mide su dueño. En una pantalla acostada el cartel llega hasta más de un tercio del alto: la flor sube menos, para que la punta de la pluma
 * quede debajo.
 */
export function deOro(F: number, aspecto: number): { crece: number; alza: number; pluma: number; plumas: number } {
  return esParada(aspecto) ? { crece: Math.max(1.46, 1.6 / F), alza: Math.max(0.95 * F, 0.9), pluma: 0.95, plumas: 0.66 } : { crece: Math.max(Math.min(1.35, 1.95 / F), 1.6 / F), alza: Math.max(Math.min(0.55 * F, 0.7), 0.6), pluma: 0.74, plumas: 0.66 };
}

/**
 * Lo que pasa más cerca de alguien el que salta, contra lo que hace falta: con 1 o más no toca a nadie. `mide` es su alto, en metros. A
 * quien ya tiene al lado cuando sale o cuando llega le alcanza con no acercársele más que eso.
 */
export function aire(s: Salto, F: number, mide: number, otros: readonly EnElCamino[]): number {
  let r = 9;
  const hace = otros.map((o) => Math.max(0.05, Math.min(HOMBROS * mide, Math.hypot(s.de.x - o.x, s.de.z - o.z), Math.hypot(s.a.x - o.x, s.a.z - o.z))));
  for (let k = 0.04; k < 0.97; k += 0.03) {
    saltar(s, s.desde + k * (s.hasta - s.desde), unoVa);
    // Al tronco con sus raíces no se le pasa por arriba.
    r = Math.min(r, Math.hypot(unoVa.x - TRONCO.x, unoVa.z - TRONCO.z) / (TRONCO.r + 0.2));
    otros.forEach((o, i) => (r = Math.min(r, Math.max(Math.hypot(unoVa.x - o.x, unoVa.z - o.z) / (hace[i] as number), (unoVa.sube * F) / o.alto))));
  }
  return r;
}
/**
 * El salto de quien gana a la hoja grande del medio, sin atravesar a nadie: si hay alguien entre su hoja y esa, pasa por delante o por
 * arriba, lo que menos lo desvíe. Con muchos premios puede tener a otra persona que ganó pegada adelante: entonces sale más derecho para arriba.
 */
export function saltoAlMedio(de: Lugar, medio: Lugar, F: number, mide: number, otros: readonly EnElCamino[]): Salto {
  // Con muchísima gente la hoja de cada quien es chica y quienes quedan crecen: lo que hay que subir se mide con ellos.
  let mejor: Salto | null = null, pasa = -1;
  const crece = Math.max(1, mide / F / 1.6);
  const pruebas = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, -0.4, -0.8, -1.2].flatMap((panza) => [0.1, 0.4, 0.7, 1, 1.3, 1.6, 2, 2.5, 3].flatMap((alto) => [1, 0.55, 0.3].map((empina) => ({ panza: panza * mide, alto: alto * crece, empina, cuesta: Math.abs(panza) + 1.1 * alto + 1.2 * (1 - empina) })))).sort((a, b) => a.cuesta - b.cuesta);
  for (const { panza, alto, empina } of pruebas) {
    const s: Salto = { de: { ...de }, a: { ...medio }, desde: 0.1, hasta: 0.6, alto, panza, ...(empina < 1 ? { empina } : {}) }, a = Math.min(1, aire(s, F, mide, otros));
    if (a > pasa + 1e-9) {
      pasa = a;
      mejor = s;
    }
    if (pasa >= 1) break;
  }
  return mejor as Salto;
}

/**
 * Adónde cae la mirada: el plan dice a qué altura del recorrido va (`x`, de lado a lado), y acá se la lleva a donde está de verdad
 * quien tiene ese lugar en el plan. Entre dos personas, va de una a la otra.
 */
export function dondeMira(x: number, plan: readonly number[], lugares: readonly Lugar[], sigue: readonly boolean[], ancho: number, z: number): Lugar {
  let s = 0.02, sx = 0.02 * x * ancho, sz = 0.02 * z;
  for (let i = 0; i < plan.length; i++) {
    if (!sigue[i]) continue;
    const d = (x - (plan[i] as number)) / 0.075, w = Math.exp(-d * d), l = lugares[i] as Lugar;
    s += w;
    sx += w * l.x;
    sz += w * l.z;
  }
  return { x: sx / s, z: sz / s };
}

/* ------------------------------------------------------------------ el vuelo */

/** Dónde va el ave y cómo: en metros, con las alas de 0 plegadas a 1 abiertas. */
export interface Vuelo {
  x: number;
  y: number;
  z: number;
  alas: number;
  /** El aleteo, de -1 a 1, y cuánto se ladea y se acuesta. */
  aleteo: number;
  ladea: number;
  acuesta: number;
  /** Hacia dónde apunta la cabeza: 0 a la sala. */
  giro: number;
  /** Cuánto miden las alas, contra lo de siempre, y cuánto más arriba las lleva, en radianes. */
  largo: number;
  alza: number;
  /** Sigue parada en su rama, con las alas abiertas: la cara es la de siempre, con sus párpados. */
  posada?: boolean;
}
/** Por dónde pasa: la hora desde que amanece, el lugar, cuánto va acostada y hacia dónde mira. */
type Ruta = readonly (readonly [t: number, x: number, y: number, z: number, acuesta: number, giro: number])[];
/**
 * En una pantalla acostada el cartel de quien ganó cruza el medio, arriba: cuando aparece, el ave ya bajó, pasa entera por debajo y queda
 * planeando a un costado, al ras del agua, con la cara a la vista.
 */
const RUTA: Ruta = [
  [0, 0, 0, 0, 0, 0], [0.65, 0, 0.15, 0, 0.1, 0], [1.1, 0.1, 1.2, -0.6, 0.4, 0.1], [1.55, -2.2, 1.35, -1.8, 0.8, 0.35], [2.05, -4.2, -0.85, -3.2, 1.05, 0.5],
  [2.8, 0.2, -1.05, -3.4, 1.15, 0.52], [3.5, 4.0, -0.75, -3.4, 1.18, 0.3], [4.3, 5.1, -0.85, -3.2, 1.18, -0.1], [5.1, 4.9, -0.85, -3.2, 1.18, -0.15], [9999, 4.9, -0.85, -3.2, 1.18, -0.15],
];
/**
 * En una pantalla parada queda planeando en el medio y más lejos, porque el cartel va arriba de su cabeza. Así, y con las alas más cortas
 * y en alto, se le ven enteras.
 */
const RUTA_PARADA: Ruta = [
  [0, 0, 0, 0, 0, 0], [0.65, 0, 0.15, 0, 0.1, 0], [1.15, 0.2, 1.4, -0.6, 0.3, 0.1], [1.65, -2.2, 0.6, -1.8, 0.5, 0.35], [2.25, -4.3, -0.4, -3.2, 0.7, 0.5],
  [2.95, 0.2, -0.65, -3.4, 0.78, 0.55], [3.6, 3.2, -0.1, -3.6, 0.62, 0.3], [4.3, 2.4, 1.15, -4.1, 0.45, -0.25], [5.1, 0, 1.3, -5.2, 0.32, 0], [9999, 0, 1.3, -5.2, 0.32, 0],
];
/** Cuánto gira la cámara a cada lado en la fiesta de quien ganó. */
export const VUELTA_FIESTA = 0.22;
/**
 * El ave en la fiesta de quien ganó solo, con la pantalla parada: desde su vuelo pasa a planear detrás, con la cara entera a la vista por
 * encima del sombrero. La cámara va de un lado al otro alrededor de quien ganó, y el ave la acompaña para no irse por un borde. `z` es dónde
 * está quien ganó, en metros. Va acostada: parada, la cola se le metía en el agua. Y cuando la
 * cámara la mira desde la derecha se adelanta, que en la orilla de la izquierda hay un motacú y le tapaba un ojo.
 */
export function vueloDeFiesta(v: Vuelo, tau: number, aspecto: number, z: number): Vuelo {
  const k = suave((tau - 0.15) / 1.2), tam = tamanoDelAve(aspecto), vuelta = Math.max(0, tau - 1.4), giro = VUELTA_FIESTA * Math.sin(0.24 * vuelta), pasa = suave(giro / 0.17), atras = -5.2 + 4.4 * pasa, lejos = z - atras * tam, va = (a: number, b: number): number => a + (b - a) * k;
  const x = -Math.tan(giro) * lejos - 1.05 - 0.1 * pasa, y = 0.26 - 0.2 * pasa - 0.03 * Math.sin(0.19 * vuelta) * lejos + 0.1 * Math.sin(tau * 1.3);
  return { ...v, x: va(v.x, x / tam), y: va(v.y, y / tam), z: va(v.z, atras), acuesta: va(v.acuesta, 0.86), giro: va(v.giro, giro), ladea: va(v.ladea, 0.05 * Math.sin(tau * 0.9)) };
}
/**
 * Lo que mide la hoja de la fiesta y cuánto se corre para atrás, en lo que mide alguien. Quien gana solo la pisa. Con más, es ancha y larga
 * como para que cada tambor, con su borde, quede encima: `podio` dice dónde va el medio de cada uno, y miden 0,4 de radio.
 */
export function hojaDeFiesta(podio: readonly Lugar[]): { x: number; z: number; atras: number } {
  if (podio.length < 2) return { x: 0.86, z: 0.86, atras: 0 };
  const lejos = Math.max(...podio.map((p) => Math.abs(p.x))), fondo = -Math.min(...podio.map((p) => p.z)), z = 1.09 + Math.min(0.42, 0.5 * fondo);
  return { x: 1.24 * (lejos + 0.42), z, atras: z - 1.05 };
}
/** Dónde está el ave `t` segundos después de que empieza a amanecer: abre las alas, pasa al ras del agua de punta a punta y queda planeando. */
export function vueloDe(t: number, aspecto = 1.78): Vuelo {
  const parada = esParada(aspecto), RUTA_DE = parada ? RUTA_PARADA : RUTA, largo = parada ? 0.77 : 1, alza = parada ? 0.9 - 0.4 * suave((t - 0.9) / 0.7) : 0;
  const en = (c: 1 | 2 | 3 | 4 | 5): number => {
    let i = 1;
    while (i < RUTA_DE.length - 1 && t > (RUTA_DE[i] as readonly number[])[0]!) i++;
    const p = (k: number): readonly number[] => RUTA_DE[Math.max(0, Math.min(RUTA_DE.length - 1, k))] as readonly number[];
    const [a, b, cc, d] = [p(i - 2), p(i - 1), p(i), p(i + 1)], dt = cc[0]! - b[0]!, u = c01((t - b[0]!) / dt);
    // Una curva que pasa por todos los puntos sin frenar. En la espera del final, quieta.
    const m = (q: readonly number[], r: readonly number[]): number => (r[0]! - q[0]! > 50 || r[0] === q[0] ? 0 : ((r[c]! - q[c]!) / (r[0]! - q[0]!)) * dt);
    const v0 = m(a, cc), v1 = m(b, d), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[c]! + (u3 - 2 * u2 + u) * v0 + (3 * u2 - 2 * u3) * cc[c]! + (u3 - u2) * v1;
  };
  if (t <= 0) return { x: 0, y: 0, z: 0, alas: 0, aleteo: 0, ladea: 0, acuesta: 0, giro: 0, largo, alza };
  const planea = suave((t - 4.4) / 0.8), bate = suave((t - 0.75) / 0.3) * (1 - 0.72 * planea) * (1 - 0.65 * suave((t - 2.1) / 0.3) * (1 - suave((t - 3.2) / 0.4)));
  // Acostada pasa bajito: las alas bajan menos de lo que suben, y las puntas no se meten en el agua.
  const golpe = Math.sin((t - 0.75) * 7.4), baja = parada || golpe < 0 ? 1 : 1 - 0.6 * suave((t - 1.3) / 0.3);
  return {
    x: en(1), y: en(2) + 0.18 * planea * Math.sin(t * 1.3), z: en(3), alas: suave(t / 0.6), aleteo: bate * baja * golpe + 0.06 * Math.sin(t * 1.7),
    ladea: -0.75 * Math.sin(en(5)) * (1 - planea) + 0.05 * planea * Math.sin(t * 0.9), acuesta: en(4), giro: en(5), largo, alza,
  };
}

/* ------------------------------------------------------------ lo que pasa el 2D */

/** Dónde se apoya el nombre de alguien, en lo que mide desde sus pies: sobre la coronilla, o más abajo si duerme. Y cuánto se corre su cabeza al acostarse. */
export const CORONILLA = 1.13, CORONILLA_DORMIDA = 0.66, CABEZA_ACOSTADA = 0.22;
/** Lo que se mece la hoja de alguien. */
export const mece = (j: number, t: number): number => 0.012 * Math.sin(t * 0.9 + 6.28 * hash(j, 821));
/**
 * Dónde caen en la pantalla la cabeza de cada quien y la del ave en la hora de `e`, antes de que queden los últimos, sin dibujar nada:
 * la cabeza arriba y el alto hasta los pies. Sirve para elegir los nombres de un turno con la hora en que empieza, y no con la del
 * primer cuadro que se dibujó.
 */
export function cabezasEn(e: EntradaGuajojo, noche: Noche, w: number, h: number): { gente: (EnLaPantalla | null)[]; ave: EnLaPantalla | null } {
  const aspecto = w / Math.max(1, h), c = camaraDe(e.momento, aspecto), F = noche.plaza.F, en: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 };
  const mide = (x: number, arriba: number, abajo: number, z: number): EnLaPantalla | null => {
    const a = enPantalla(c, w, h, x, arriba, z), b = enPantalla(c, w, h, x, abajo, z);
    return a && b && { ...a, alto: b.y - a.y };
  };
  const gente = e.gente.map((p, i) => {
    noche.donde(i, Math.min(e.cantos, e.canto.cual), e.canto.va, en);
    const duerme = p.hace >= 0 ? c01(p.hace / 0.8) : 0, pie = PISO + mece(i, e.t) + en.sube * F;
    return mide(en.x - (noche.lados[i] ?? 0) * CABEZA_ACOSTADA * F * duerme, pie + (CORONILLA + (CORONILLA_DORMIDA - CORONILLA) * duerme) * F, pie, en.z);
  });
  const palo = ALTO_AVE * tamanoDelAve(aspecto), y = CORONA_AVE * palo - HUNDIDO * tamanoDelAve(aspecto);
  return { gente, ave: mide(0, y, y - CARA_AVE * palo, 0) };
}
/** Hasta cuánto crecen los que quedan en vela, contra lo que miden. Con más premios que lugares al pie del ave, hasta donde entran sin tocarse. */
export function loQueCrecen({ F, pie }: Plaza, enVela: number, lugares: readonly Lugar[], sigue: readonly boolean[]): number {
  const quiere = Math.max(Math.min(1.3, 1.95 / F), 1.2 / F);
  if (enVela <= pie.length || enVela > 40) return quiere;
  return Math.min(quiere, Math.max(Math.min(1.3, quiere), (1.9 * loMasJunto(lugares, sigue)) / F));
}
/** El medio del cuerpo del ave, en lo que mide el palo entero: alrededor de ahí gira cuando vuela. */
export const MEDIO_AVE = 0.53;
/** La coronilla del ave en su vuelo, en metros. La misma cuenta que hace su dibujo. */
export function coronaEn(v: Vuelo, aspecto: number): { x: number; y: number; z: number } {
  const tam = tamanoDelAve(aspecto), largo = (CORONA_AVE - MEDIO_AVE) * ALTO_AVE, x = -largo * Math.sin(v.ladea), sube = largo * Math.cos(v.ladea), z = sube * Math.sin(v.acuesta);
  return {
    x: tam * (v.x + x * Math.cos(v.giro) + z * Math.sin(v.giro)),
    y: tam * (v.y + MEDIO_AVE * ALTO_AVE - HUNDIDO + sube * Math.cos(v.acuesta)),
    z: tam * (v.z - x * Math.sin(v.giro) + z * Math.cos(v.giro)),
  };
}
/** A qué horas del amanecer se mira por dónde anda la cabeza del ave: desde que abre las alas hasta que cae la pluma del primero. */
const HORAS_DEL_VUELO = [0.1, 0.5, 0.9, 1.3, 1.7] as const;
/**
 * Dónde van a quedar en la pantalla quienes reciben su pluma, ya crecidos y de pie en su hoja, y quienes duermen. Por dónde pasa la cabeza
 * del ave antes del golpe, y a quién se ve en la hoja grande del medio después. `e` es la entrada del final del amanecer. Sirve para
 * elegir el lugar de cada nombre antes de que amanezca.
 */
export function amanecerEn(e: EntradaGuajojo, noche: Noche, w: number, h: number): Amanecer {
  const partes = amanecerPorPartes(e, noche, w, h);
  for (;;) {
    const parte = partes.next();
    if (parte.done) return parte.value;
  }
}
/** Lo que se ve al final del amanecer: la gente, el ave en su vuelo y quien va a la hoja del medio. */
export interface Amanecer {
  readonly gente: (EnLaPantalla | null)[];
  readonly aves: EnLaPantalla[];
  readonly medio: EnLaPantalla | null;
}
/** A cuántas personas se mira en cada parte. */
const EN_CADA_PARTE = 200;
/** Lo mismo que `amanecerEn`, de a partes: con miles de personas, hecho de una vez trababa un cuadro del último silencio en un equipo flojo. */
export function* amanecerPorPartes(e: EntradaGuajojo, noche: Noche, w: number, h: number): Generator<undefined, Amanecer, undefined> {
  const aspecto = w / Math.max(1, h), { F, medio } = noche.plaza, final = e.momento.alba;
  const mide = (c: Plano, x: number, arriba: number, abajo: number, z: number): EnLaPantalla | null => {
    const a = enPantalla(c, w, h, x, arriba, z), b = enPantalla(c, w, h, x, abajo, z);
    return a && b && { ...a, alto: b.y - a.y };
  };
  const lugares: Donde[] = [], gente: (EnLaPantalla | null)[] = [], sigue = e.gente.map((p) => p.hace < 0);
  for (let i = 0; i < sigue.length; i++) {
    if (i && i % EN_CADA_PARTE === 0) yield;
    lugares.push(noche.donde(i, e.cantos, 0, { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }));
  }
  yield;
  const frente = frenteDe(e, noche, lugares), crece = loQueCrecen(noche.plaza, sigue.filter(Boolean).length, lugares, sigue), cam = camaraDe(e.momento, aspecto, frente);
  for (const [i, { x, z }] of lugares.entries()) {
    if (i % EN_CADA_PARTE === 0) yield;
    gente.push(sigue[i] ? mide(cam, x, PISO + CORONILLA * F * crece, PISO, z) : mide(cam, x - (noche.lados[i] ?? 0) * CABEZA_ACOSTADA * F, PISO + CORONILLA_DORMIDA * F, PISO, z));
  }
  yield;
  const aves = HORAS_DEL_VUELO.flatMap((alba) => {
    const q = coronaEn(vueloDe(alba, aspecto), aspecto), m = mide(camaraDe({ ...e.momento, t: e.momento.t - final + alba, alba }, aspecto, frente), q.x, q.y, q.y - CARA_AVE * ALTO_AVE * tamanoDelAve(aspecto), q.z);
    return m ? [m] : [];
  });
  const oro = deOro(F, aspecto), pie = PISO + oro.alza;
  return { gente, aves, medio: mide(camaraDe({ ...e.momento, tau: 1.2 }, aspecto, frente), medio.x, pie + CORONILLA * F * oro.crece, pie, medio.z) };
}
/** Una cabeza en la pantalla: dónde está lo de arriba, y cuánto hay hasta los pies, en píxeles. */
export interface EnLaPantalla {
  readonly x: number;
  readonly y: number;
  readonly alto: number;
}

/** Cómo está una persona en este cuadro. */
export interface PersonaG {
  /** Dónde va en el plan, de lado a lado (de -1 a 1): ahí la alcanza la mirada. */
  x: number;
  /** De 0 a 1: cuánto arde su vela. */
  vela: number;
  /** Hace cuántos segundos se durmió, o -1 si sigue en vela. */
  hace: number;
  /** En qué canto se durmió, o -1 si todavía no. */
  salio: number;
  /** De 0 a 1: cuánto se le cierran los ojos cuando la alcanza la mirada. */
  cabecea: number;
  /** De 0 a 1: cuánto tiene la mirada clavada encima. Hasta el soplo es igual para quien se duerme y para quien aguanta. */
  clavada: number;
  /** De 0 a 1: el susto de cuando se le clava. Dura un instante, y después cabecea. */
  susto: number;
  /** De 0 a 1: la mirada la soltó, y suspira. Más que 0 desde el instante en que la suelta. */
  alivio: number;
  /** Al lado se lee su nombre: el color del aro que lleva en su hoja, el mismo del borde de su ficha, y cuánto se ve, de 0 a 1. */
  marca: number;
  aro: number;
  /** De 0 a 1: cuánto festeja. Es 0 hasta el golpe. */
  festeja: number;
  /** Hace cuántos segundos le cayó la pluma (negativo: lo que falta), o `NADIE` si no le toca. */
  pluma: number;
  /** Con varios premios, lo que baja a la vista la pluma del primero antes del golpe, en segundos. 0 en las demás. */
  baja: number;
  /** Lo que el 3D le devuelve al 2D: cuánto brilla esa persona como se la dibujó, la llama de su vela más la luz en su cara. */
  brilla: number;
}
/** No le toca pluma, o todavía no se sabe. */
export const NADIE = -99;

/** Un rayo de la mirada, clavado en alguien. */
export interface Rayo {
  /** En quién. */
  i: number;
  /** De 0 a 1: cuánto dejó la pasada para ir a su hoja. */
  va: number;
  /** De 0 a 1: cuánto alumbra. */
  luz: number;
  /** De 0 a 1: cuánto de la mirada es de esta persona. Quien se durmió se la queda aunque su rayo ya se haya apagado. */
  tiene: number;
  /** La miran los dos ojos: es la única. */
  dos: boolean;
  /** Por dónde baja el soplo: 0 sale del ave, 1 llega a la vela. -1 si no hay. */
  soplo: number;
}
/** A cuántos de los que salen les va un rayo como mucho. Con más gente que esa, a todos se les ilumina la hoja igual. */
export const RAYOS = 6;
/** Los rayos, con lugar para los de quienes aguantan, que se están apagando. */
export const lugarParaRayos = (): Rayo[] => Array.from({ length: RAYOS + 4 }, () => ({ i: 0, va: 0, luz: 0, tiene: 0, dos: false, soplo: -1 }));

/** Todo lo que el 3D recibe del Guajojó en cada cuadro. Nada de esto dice quién gana antes del final. */
export interface EntradaGuajojo extends EntradaBase {
  gente: PersonaG[];
  /** El color de cada persona, el mismo del 2D (`S.color(i)`). */
  colores: readonly number[];
  /** Cómo se llama cada una, en el orden de la lista: de ahí sale su personaje. */
  nombres: readonly string[];
  /** El momento del juego, para la cámara. */
  momento: Momento;
  /** Lo que el 3D le devuelve al 2D: en qué hoja va cada quien en esta pantalla. Null hasta el primer cuadro. */
  noche: Noche | null;
  /** Lo que el 3D le devuelve al 2D: la escena se arma de a un pedazo por cuadro, y todavía le falta. */
  falta: boolean;
  /**
   * Cuántas veces canta el ave, cuántos cantos ya pasaron, y cuánto va del que suena, de 0 a 1.
   */
  cantos: number;
  canto: { cual: number; va: number };
  /**
   * En qué canto se duerme cada quien, o -1. Llega hasta los que se duermen en el silencio de este, y no se dibuja: con esto el 3D va contando
   * los saltos del canto que viene mientras suena este. Los del último silencio no van, así tampoco dice quién gana.
   */
  duermeEn: number[];
  /** Dónde llega cada persona, de lado a lado (de -1 a 1). Es lo mismo toda la noche: de acá sale su hoja, aunque cambie la pantalla. */
  llegada: readonly number[];
  /** Cuántos lugares se corre la ronda al llegar: el mismo orden, empezando por otra persona. */
  corrida: number;
  /** El alba, de 0 a 1. */
  alba: number;
  /** Cuánto se oscureció el monte por el silencio, de 0 a 0,5. */
  oscuro: number;
  /** Quién gana, o -1 mientras quede en vela alguien que no. Con varios premios, -1 hasta el golpe. */
  ganador: number;
  /** De 0 a 1: cuánto va su salto a la hoja grande del medio. */
  alMedio: number;
  /** Cuánto abre los ojos el ave, de 0 a 1, y adónde mira la pupila (de -1 a 1). */
  ojos: number;
  pupila: number;
  /** Cuánto canta el ave, de 0 a 1: abre la boca y levanta la cabeza. */
  canta: number;
  /** Adónde barre la mirada, de lado a lado (de -1 a 1), o null si no hay. */
  mira: number | null;
  /** Los rayos clavados, y cuántos van: 0 mientras la mirada pasa. */
  readonly rayos: Rayo[];
  cuantosRayos: number;
  /** De 0 a 1: cuánto sigue paseando la mirada. Es 0 cuando está clavada, y hasta que cierra los ojos. */
  pasea: number;
  /** Cuánto abre las alas en su rama, de 0 a 1, y el aletazo que manda el soplo, de -1 atrás a 1 adelante. */
  alas: number;
  bate: number;
  /** La parte de la pantalla donde tiene que entrar todo, en píxeles. Solo en la largada. */
  zona: { x0: number; y0: number; x1: number; y1: number } | null;
}

/** Cuánto amaneció a los `tau` segundos del golpe. */
export const albaTras = (tau: number): number => 0.5 + 0.5 * suave(tau / 1.8);
/** Cuánto festeja la persona `i` a los `tau` segundos del golpe: cada quien se despierta a su tiempo. */
export const festejaTras = (i: number, tau: number): number => suave((tau - 0.2 - 0.5 * hash(i, 902)) / 0.9);
/** Las velas que se vuelven a prender, a la misma hora. */
export const velaTras = (i: number, tau: number): number => suave((tau - 0.9 - 0.8 * hash(i, 905)) / 0.4);
/**
 * Lleva una entrada a los `tau` segundos del golpe, sin el plan: en la fiesta de quien ganó el juego ya terminó y el mundo sigue.
 * Llevarla dos veces a la misma hora da lo mismo que una.
 */
export function seguirDespues(e: EntradaGuajojo, tau: number): void {
  const m = e.momento, pasa = tau - m.tau;
  e.gente.forEach((p, i) => {
    if (p.pluma > NADIE) p.pluma += pasa;
    if (p.hace < 0) return;
    p.festeja = festejaTras(i, tau);
    p.vela = velaTras(i, tau);
  });
  e.alba = albaTras(tau);
  e.alMedio = Math.max(e.alMedio, c01(tau / 1.1));
  m.alba += pasa;
  m.tau = tau;
}

/** La entrada que el 2D va llenando cuadro a cuadro, sin crear objetos nuevos en cada uno. */
export function entradaVacia(n: number, colores: readonly number[], nombres: readonly string[] = [], cantos = 3): EntradaGuajojo {
  return {
    t: 0, w: 0, h: 0, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 },
    gente: Array.from({ length: n }, () => ({ x: 0, vela: 1, hace: -1, salio: -1, cabecea: 0, clavada: 0, susto: 0, alivio: 0, marca: 0, aro: 0, festeja: 0, pluma: NADIE, baja: 0, brilla: 0 })),
    colores, nombres, momento: { t: 0, entra: 1, canto: 0, calla: 0, casi: 0, va: 0, alba: -1, tau: -1 }, noche: null, falta: true, cantos, canto: { cual: 0, va: 0 }, duermeEn: Array.from({ length: n }, () => -1), llegada: Array.from({ length: n }, () => 0), corrida: 0,
    alba: 0, oscuro: 0, ganador: -1, alMedio: 0, ojos: 0, pupila: 0, canta: 0, mira: null, zona: null, rayos: lugarParaRayos(), cuantosRayos: 0, pasea: 1, alas: 0, bate: 0,
  };
}
