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
  golpe: { x: 0, y: 5.4, z: 20.4, mira: 2.2, fov: 36 * g },
};
const PARADA: Planos = {
  entrada: { x: 0.8, y: 1.4, z: 21, mira: 3.4, fov: 46 * g },
  base: { x: 0, y: 7.4, z: 20, mira: 1.7, fov: 46 * g },
  canto: { x: 0, y: 5.6, z: 19.2, mira: 2.3, fov: 46 * g },
  calla: { x: 0, y: 7.3, z: 20.5, mira: 1.7, fov: 46 * g },
  casi: { x: 0, y: 6.2, z: 19, mira: 1.9, fov: 46 * g },
  alba: { x: 0, y: 5.4, z: 19.4, mira: 2.6, fov: 48 * g },
  golpe: { x: 0, y: 5.6, z: 19.8, mira: 2.9, fov: 50 * g },
};
export const esParada = (aspecto: number): boolean => aspecto < 0.92;
export const planosDe = (aspecto: number): Planos => (esParada(aspecto) ? PARADA : ACOSTADA);

function mezcla(a: Plano, b: Plano, k: number): Plano {
  return { x: entre(a.x, b.x, k), y: entre(a.y, b.y, k), z: entre(a.z, b.z, k), mira: entre(a.mira, b.mira, k), fov: entre(a.fov, b.fov, k) };
}

/** La cámara de este momento. Es función de la hora y de la fase: la misma ronda se ve igual en todas las pantallas. */
export function camaraDe(m: Momento, aspecto: number): Plano {
  const P = planosDe(aspecto);
  let p = mezcla(P.entrada, P.base, suave(m.entra));
  p = mezcla(p, P.canto, suave(m.canto) * suave(m.entra));
  p = mezcla(p, P.calla, suave(m.calla));
  // A cada canto, un poco más cerca del ave.
  p = { ...p, z: p.z - 1.1 * m.va };
  p = mezcla(p, P.casi, suave(m.casi));
  if (m.alba >= 0) p = mezcla(p, P.alba, suave(m.alba / 1.3));
  if (m.tau >= 0) p = mezcla(p, P.golpe, 1 - Math.pow(1 - c01(m.tau / 1.2), 3));
  // Respira, como si la cámara también flotara.
  return { ...p, x: p.x + 0.2 * Math.sin(m.t * 0.31), y: p.y + 0.07 * Math.sin(m.t * 0.53 + 1) };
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
  while (F > 0.16 && (a.hojas.length < n || a.filas - a.llenas < deSobra(n, saltos))) a = armar((F *= 0.97));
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
  readonly desde: number;
  readonly hasta: number;
  /** Cuánto más alto de lo común va, para pasar por arriba de alguien. */
  alto: number;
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

/** Cuánto dura un salto, contra lo que dura el canto. */
const VUELO = 0.27;

/**
 * Los saltos de una punta a la otra de la noche. Cada canto se cuenta una sola vez, cuando empieza, con lo que la sala ya vio: quién
 * se durmió hasta ahí. Por eso el lugar de nadie adelanta lo que viene.
 */
export class Noche {
  private readonly cantos: (Salto | null)[][] = [];
  /** En qué hoja está cada persona después de cada canto. Los números de más son las del pie del ave. */
  private readonly hojas: number[][];
  /** `lados` dice hacia qué lado le quedan los pies a cada quien cuando se acuesta (1 o -1): la cara le queda para el otro. */
  constructor(readonly plaza: Plaza, private readonly saltos: number, private readonly lados: readonly number[] = []) {
    this.hojas = [[...plaza.largada]];
  }

  private lugar(h: number): Lugar {
    const P = this.plaza;
    return h < P.hojas.length ? (P.hojas[h] as Lugar) : (P.pie[h - P.hojas.length] as Lugar);
  }

  private siguiente(c: number, dormidos: readonly boolean[]): number[] {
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
    const caras = antes.flatMap((h, i) => (dormidos[i] ? [{ x: this.lugar(h).x - 0.24 * (this.lados[i] ?? 0) * P.F, z: this.lugar(h).z }] : []));
    const tapa = (q: Lugar): number => caras.reduce((s, d) => s + (q.z > d.z && q.z - d.z < 3.3 * P.F ? c01((0.62 - Math.abs(q.x - d.x) / P.F) / 0.25) : 0), 0);
    // Primero saltan los de adelante, que dejan libre su hoja.
    for (const i of quedan.sort((a, b) => fila(antes[b] as number) - fila(antes[a] as number) || Math.abs(x(a)) - Math.abs(x(b)) || a - b)) {
      const h = antes[i] as number, f0 = fila(h), quiere = Math.min(hasta, f0 + Math.max(1, Math.round((hasta - f0) * 0.75)));
      // Si donde está ya tapa a alguien, también le sirve una hoja de al lado.
      const estorba = tapa(P.hojas[h] as Lugar);
      let mejor = -1, costo = Infinity;
      P.hojas.forEach((q, j) => {
        if (ocupadas.has(j) || q.fila < f0 || (q.fila === f0 && tapa(q) >= estorba - 0.3) || q.fila > hasta + (estorba > 0.3 ? 1 : 0)) return;
        const lado = Math.abs(q.x - x(i)) / P.F, v = lado + 1.3 * Math.abs(q.fila - quiere) + (0.16 * Math.abs(q.x)) / P.F;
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
    while (this.cantos.length <= c) {
      const k = this.cantos.length, d = dormidos(k), antes = this.hojas[k] as number[], despues = this.siguiente(k, d);
      // De a uno, empezando por quienes están más cerca del ave: cada cual cae en una hoja que ya quedó libre.
      const turno = antes.map((_, i) => i).filter((i) => !d[i]).sort((a, b) => this.lugar(antes[a] as number).z - this.lugar(antes[b] as number).z || a - b), saltos: (Salto | null)[] = antes.map(() => null);
      turno.forEach((i, q) => {
        const desde = 0.1 + (0.5 * q) / Math.max(1, turno.length - 1 || 1);
        saltos[i] = { de: this.lugar(antes[i] as number), a: this.lugar(despues[i] as number), desde, hasta: desde + VUELO, alto: 0 };
      });
      if (turno.length <= 64) this.porArriba(saltos, turno);
      this.cantos.push(saltos);
      this.hojas.push(despues);
    }
  }

  /** Si dos se cruzarían en el aire, el que salta después va por arriba. */
  private porArriba(saltos: readonly (Salto | null)[], turno: readonly number[]): void {
    const p: Donde = { x: 0, z: 0, sube: 0, aire: -1, cayo: -1 }, q: Donde = { ...p }, F = this.plaza.F;
    for (let vuelta = 0; vuelta < 6; vuelta++) {
      let choca = false;
      turno.forEach((i, a) => turno.slice(a + 1).forEach((j) => {
        const A = saltos[i] as Salto, B = saltos[j] as Salto;
        if (Math.min(A.a.z, A.de.z) - Math.max(B.a.z, B.de.z) > F || Math.min(B.a.z, B.de.z) - Math.max(A.a.z, A.de.z) > F) return;
        for (let k = A.desde; k <= B.hasta; k += 0.03) {
          saltar(A, k, p);
          saltar(B, k, q);
          const pasa = Math.abs(p.sube - q.sube);
          if (Math.hypot(p.x - q.x, p.z - q.z) / F < 0.62 && pasa < 1.02) {
            // El que ya va más alto sube lo que falta.
            const sube = q.aire > 0 && (p.aire < 0 || q.sube >= p.sube) ? B : A;
            sube.alto = Math.min(0.7, sube.alto + 0.35);
            choca = true;
            return;
          }
        }
      }));
      if (!choca) return;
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

/** Un salto en el momento `k`: se agacha, vuela por arriba y cae. */
export function saltar(s: Salto, k: number, en: Donde): Donde {
  const u = c01((k - s.desde) / (s.hasta - s.desde)), lejos = Math.hypot(s.a.x - s.de.x, s.a.z - s.de.z);
  en.x = entre(s.de.x, s.a.x, u);
  en.z = entre(s.de.z, s.a.z, u);
  en.aire = u > 0 && u < 1 ? u : -1;
  en.cayo = u >= 1 ? k - s.hasta : -1;
  const agacha = 0.07 * suave((k - s.desde + 0.09) / 0.07) * (u > 0 ? 0 : 1), cae = u >= 1 ? 0.07 * Math.sin(Math.PI * c01((k - s.hasta) / 0.12)) : 0;
  en.sube = (0.48 + 0.1 * Math.min(4, lejos) + s.alto) * 4 * u * (1 - u) - agacha - cae;
  return en;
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
}
/** Por dónde pasa: la hora desde que amanece, el lugar, cuánto va acostada y hacia dónde mira. */
const RUTA: readonly (readonly [t: number, x: number, y: number, z: number, acuesta: number, giro: number])[] = [
  [0, 0, 0, 0, 0, 0], [0.65, 0, 0.15, 0, 0.1, 0], [1.15, 0.2, 1.4, -0.6, 0.3, 0.1], [1.65, -2.2, 0.5, -1.8, 0.5, 0.35], [2.25, -4.3, -1.0, -3.2, 0.66, 0.5],
  [2.95, 0.2, -1.5, -3.4, 0.72, 0.55], [3.6, 4.4, -0.6, -3.4, 0.6, 0.3], [4.3, 3.0, 1.0, -3.6, 0.45, -0.25], [5.1, 0, 1.7, -2.6, 0.32, 0], [9999, 0, 1.7, -2.6, 0.32, 0],
];
/** Dónde está el ave `t` segundos después de que empieza a amanecer: abre las alas, pasa al ras del agua de punta a punta y queda planeando. */
export function vueloDe(t: number): Vuelo {
  const en = (c: 1 | 2 | 3 | 4 | 5): number => {
    let i = 1;
    while (i < RUTA.length - 1 && t > (RUTA[i] as readonly number[])[0]!) i++;
    const p = (k: number): readonly number[] => RUTA[Math.max(0, Math.min(RUTA.length - 1, k))] as readonly number[];
    const [a, b, cc, d] = [p(i - 2), p(i - 1), p(i), p(i + 1)], dt = cc[0]! - b[0]!, u = c01((t - b[0]!) / dt);
    // Una curva que pasa por todos los puntos sin frenar. En la espera del final, quieta.
    const m = (q: readonly number[], r: readonly number[]): number => (r[0]! - q[0]! > 50 || r[0] === q[0] ? 0 : ((r[c]! - q[c]!) / (r[0]! - q[0]!)) * dt);
    const v0 = m(a, cc), v1 = m(b, d), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[c]! + (u3 - 2 * u2 + u) * v0 + (3 * u2 - 2 * u3) * cc[c]! + (u3 - u2) * v1;
  };
  if (t <= 0) return { x: 0, y: 0, z: 0, alas: 0, aleteo: 0, ladea: 0, acuesta: 0, giro: 0 };
  const planea = suave((t - 4.4) / 0.8), bate = suave((t - 0.75) / 0.3) * (1 - 0.72 * planea) * (1 - 0.65 * suave((t - 2.1) / 0.3) * (1 - suave((t - 3.2) / 0.4)));
  return {
    x: en(1), y: en(2) + 0.18 * planea * Math.sin(t * 1.3), z: en(3), alas: suave(t / 0.6), aleteo: bate * Math.sin((t - 0.75) * 7.4) + 0.06 * Math.sin(t * 1.7),
    ladea: -0.75 * Math.sin(en(5)) * (1 - planea) + 0.05 * planea * Math.sin(t * 0.9), acuesta: en(4), giro: en(5),
  };
}

/* ------------------------------------------------------------ lo que pasa el 2D */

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
  /** De 0 a 1: cuánto festeja. Es 0 hasta el golpe. */
  festeja: number;
  /** Hace cuántos segundos le cayó la pluma (negativo: lo que falta), o `NADIE` si no le toca. */
  pluma: number;
}
/** No le toca pluma, o todavía no se sabe. */
export const NADIE = -99;

/** Todo lo que el 3D recibe del Guajojó en cada cuadro. Nada de esto dice quién gana antes del final. */
export interface EntradaGuajojo extends EntradaBase {
  gente: PersonaG[];
  /** El color de cada persona, el mismo del 2D (`S.color(i)`). */
  colores: readonly number[];
  /** Cómo se llama cada una, en el orden de la lista: de ahí sale su personaje. */
  nombres: readonly string[];
  /** El momento del juego, para la cámara. */
  momento: Momento;
  /** Cuántas veces canta el ave, cuántos cantos ya pasaron, y cuánto va del que suena, de 0 a 1. */
  cantos: number;
  canto: { cual: number; va: number };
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
    gente: Array.from({ length: n }, () => ({ x: 0, vela: 1, hace: -1, salio: -1, cabecea: 0, festeja: 0, pluma: NADIE })),
    colores, nombres, momento: { t: 0, entra: 1, canto: 0, calla: 0, casi: 0, va: 0, alba: -1, tau: -1 }, cantos, canto: { cual: 0, va: 0 }, llegada: Array.from({ length: n }, () => 0), corrida: 0,
    alba: 0, oscuro: 0, ganador: -1, alMedio: 0, ojos: 0, pupila: 0, canta: 0, mira: null, zona: null,
  };
}
