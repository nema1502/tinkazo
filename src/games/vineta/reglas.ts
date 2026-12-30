/**
 * Quién lleva viñeta y cuándo: la regla que comparten todos los juegos, en segundos de reloj.
 *
 * Recibe lo que pasa en la ronda, ya decidido y con su hora. **Nunca mueve la hora de un hecho**: solo dice cuándo abre y cuándo cierra el marco a su
 * alrededor. Elige por el lugar en el orden de salida y nunca por la persona, y no recibe quién gana: ni siquiera tiene dónde recibirlo. Puro.
 *
 * Una viñeta por vez, con aire entre una y otra. Antes del hecho se ve la causa, igual para quien se va y para quien aguanta, así nadie sabe antes cómo
 * termina. La primera dura más, porque enseña.
 */

export type Ritmo = "rapido" | "normal" | "epico";

/** Lo que pasa. `sale`: alguien se va. `aguanta`: parecía que sí y se queda. `sorpresa`: algo que nadie esperaba. */
export type Clase = "sale" | "aguanta" | "sorpresa";

export interface Paso {
  /** A qué hora, en segundos del plan. */
  readonly t: number;
  readonly quien: number;
  readonly clase: Clase;
  /** Con qué dibujo se cuenta (`motivos.ts`). */
  readonly motivo: string;
  /** Si hay otra persona en lo que pasa, como quien da el golpe. */
  readonly con?: number;
  /**
   * Desde qué hora se cuenta cuándo abre, en los segundos del plan, si el hecho cae a otra hora según cómo termine: la misma para quien se va y para quien
   * aguanta. Si no, abrir antes o después diría cómo sigue. Sin esto, la del hecho.
   */
  readonly causa?: number;
}

export interface Vineta {
  /** Los hechos que muestra: uno, dos si van juntos, o los de un grupo entero. En orden de hora y con la hora en segundos de reloj. */
  readonly pasos: readonly Paso[];
  readonly abre: number;
  /** Cuándo pasa el primero. */
  readonly hecho: number;
  readonly cierra: number;
  /** Se van cuatro o más juntos: un solo cuadro con todas las caras. */
  readonly grupo?: boolean;
}

/** Segundos de reloj. `primera` y `comun`: cuánto antes y cuánto después del hecho. */
export const TIEMPOS = {
  primera: [1.4, 0.8],
  comun: [0.8, 0.8],
  corta: [0.6, 0.6],
  /** De a dos: cuánto antes de la primera y cuánto después de la segunda. */
  dos: 0.4,
  grupo: 2,
  aire: 0.8,
} as const;
/** Lo que tarda en entrar y en irse el marco. */
export const ENTRA = 0.15, SE_VA = 0.18;
/** Cuántos se tienen que ir juntos para que sea un cuadro de grupo, y qué tan juntos, en segundos. */
const SON_GRUPO = 4, JUNTOS = 0.25;
/** Qué parte del juego puede llevar viñeta, y cuántas como mucho. */
const PARTE = 0.4, TOPE: Readonly<Record<Ritmo, number>> = { rapido: 3, normal: 5, epico: 5 };

export interface Pedido {
  readonly pasos: readonly Paso[];
  readonly ritmo: Ritmo;
  /** Cuántos segundos de reloj dura un segundo del plan (`paceFactor`). */
  readonly estira: number;
  /** Desde cuándo se juega (se fue la tarjeta) y cuándo empieza el final, en segundos del plan. En el final no hay viñetas. */
  readonly desde: number;
  readonly final: number;
  /** Nadie que se va se queda sin la suya: la carrera. */
  readonly todas?: boolean;
}

const EPS = 1e-9;

/** Las viñetas de la ronda, en orden y en segundos de reloj. */
export function repartir(p: Pedido): Vineta[] {
  const pasos = p.pasos.map((x) => ({ ...x, t: x.t * p.estira, ...(x.causa === undefined ? {} : { causa: x.causa * p.estira }) })).filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t), desde = p.desde * p.estira, final = p.final * p.estira;
  return p.todas ? deTodas(pasos, desde, final) : elegidas(pasos, desde, final, p.ritmo);
}

/** Junta en un solo hecho a quienes se van a la vez. */
function hechosDe(pasos: readonly Paso[]): Paso[][] {
  const hechos: Paso[][] = [];
  for (let i = 0; i < pasos.length; ) {
    let j = i + 1;
    while (j < pasos.length && pasos[j]!.clase === "sale" && pasos[i]!.clase === "sale" && pasos[j]!.t - pasos[i]!.t <= JUNTOS) j++;
    if (j - i >= SON_GRUPO) hechos.push(pasos.slice(i, j));
    else for (let k = i; k < j; k++) hechos.push([pasos[k]!]);
    i = j;
  }
  return hechos;
}

function elegidas(pasos: readonly Paso[], desde: number, final: number, ritmo: Ritmo): Vineta[] {
  const hechos = hechosDe(pasos).filter((h) => h[0]!.t >= desde - EPS && h.at(-1)!.t < final), puestas: Vineta[] = [], tope = PARTE * Math.max(0, final - desde);
  let gastado = 0;
  /** La pone con el tamaño más grande que entra. Devuelve si entró. */
  const poner = (h: readonly Paso[], primera: boolean): boolean => {
    if (puestas.length >= TOPE[ritmo]) return false;
    const grupo = h.length > 1, t = h[0]!.t, causa = h[0]!.causa ?? t, mitad = TIEMPOS.grupo / 2;
    const tamanos = grupo ? [[mitad, mitad] as const] : ritmo === "rapido" ? [TIEMPOS.corta] : primera ? [TIEMPOS.primera, TIEMPOS.comun, TIEMPOS.corta] : [TIEMPOS.comun, TIEMPOS.corta];
    for (const [antes, despues] of tamanos) {
      // Si entra o no se mira con la hora de la causa, que es la misma termine como termine.
      const abre = causa - antes, cierra = Math.min(final, h.at(-1)!.t + despues), justo = causa + (h.at(-1)!.t - t) + despues;
      if (abre < desde - EPS || justo > final + EPS || gastado + justo - abre > tope + EPS) continue;
      if (puestas.some((x) => abre < x.cierra + TIEMPOS.aire - EPS && x.abre < cierra + TIEMPOS.aire - EPS)) continue;
      puestas.push({ pasos: [...h], abre, hecho: t, cierra, ...(grupo ? { grupo } : {}) });
      gastado += cierra - abre;
      return true;
    }
    return false;
  };
  const son = (c: Clase): number[] => hechos.flatMap((h, i) => (h[0]!.clase === c ? [i] : [])), salen = son("sale"), faltan = new Set(hechos.map((_, i) => i));
  const va = (i: number | undefined, primera = false): void => {
    if (i !== undefined && faltan.delete(i)) poner(hechos[i]!, primera);
  };
  // Primero la que enseña, que es la que pasa primero, y nunca por cómo termina: una más larga solo para quien se va lo diría antes del hecho. Después la
  // primera que se va, las sorpresas, quienes aguantan y la última antes del final.
  va(hechos.findIndex((h) => h[0]!.clase !== "sorpresa"), true);
  va(salen[0]);
  for (const i of son("sorpresa")) va(i);
  for (const i of son("aguanta")) va(i);
  if (salen.length > 1) va(salen.at(-1));
  // Y las demás, repartidas: siempre la que queda más lejos de las que ya están. En Rápido no hay demás.
  while (ritmo !== "rapido" && faltan.size && puestas.length < TOPE[ritmo]) {
    let cual = -1, lejos = -1;
    for (const i of faltan) {
      const t = hechos[i]![0]!.t, d = Math.min(...puestas.map((x) => Math.abs(x.hecho - t)), final - t);
      if (d > lejos) [cual, lejos] = [i, d];
    }
    va(cual);
  }
  return puestas.sort((a, b) => a.abre - b.abre);
}

/**
 * Con menos aire que este entre dos, se prueba con dos que van juntas más ajustadas: primero un poco y después lo justo para ver los dos hechos. Una sola
 * nunca dura menos que la corta: si el hueco de un lado es más chico, se corre para el otro (`CORRIDAS`).
 */
const AIRE_POCO = 0.18;
const APRETADAS: readonly (readonly [number, number])[] = [[0.4, 0.25], [0.3, 0.2]];
const CORRIDAS: readonly (readonly [number, number])[] = [[0.8, 0.4], [0.4, 0.8]];
/** Lo menos que dura una viñeta. */
const MINIMO = TIEMPOS.corta[0] + TIEMPOS.corta[1];

/**
 * Todas las que se van, cada una en la suya. Con lugar, de a una. Donde van muy seguidas, de a dos. De todos los repartos posibles gana el que deja más
 * grande el aire más chico y, a igual aire, el que deja a más gente sola y por más tiempo. La primera y la última van siempre solas.
 */
function deTodas(pasos: readonly Paso[], desde: number, final: number): Vineta[] {
  let mejor = conTamanos(pasos, desde, final, 0);
  for (let k = 1; k <= APRETADAS.length && aireMasChico(mejor) < AIRE_POCO; k++) {
    const otro = conTamanos(pasos, desde, final, k);
    if (aireMasChico(otro) > aireMasChico(mejor)) mejor = otro;
  }
  return mejor;
}

/** El mejor reparto con los tamaños de siempre y, además, los primeros `apretadas` más cortos. */
function conTamanos(pasos: readonly Paso[], desde: number, final: number, apretadas: number): Vineta[] {
  const n = pasos.length;
  if (!n) return [];
  interface Forma { hasta: number; abre: number; cierra: number; gusta: number }
  const de = (i: number): Forma[] => {
    const t = pasos[i]!.t, hueco = (j: number): number => (pasos[j + 1]?.t ?? Infinity) - pasos[j]!.t;
    const formas: Forma[] = [];
    const sola = ([antes, despues]: readonly [number, number], gusta: number): void => void formas.push({ hasta: i + 1, abre: Math.max(desde, t - antes), cierra: Math.min(final, t + despues), gusta });
    if (i === 0 || (hueco(i) >= 3 && t - pasos[i - 1]!.t >= 3)) sola(TIEMPOS.primera, 14);
    sola(TIEMPOS.comun, 13);
    sola(TIEMPOS.corta, 12);
    for (const x of CORRIDAS) sola(x, 11);
    // Dos llamas en la misma viñeta gustan mucho menos que cada una en la suya, aunque sean cortas, y más que dos apretadas.
    const dos = ([antes, despues]: readonly [number, number], gusta: number): void => void formas.push({ hasta: i + 2, abre: t - antes, cierra: pasos[i + 1]!.t + despues, gusta }), caben = i > 0 && i + 1 < n - 1 && hueco(i) < 2.4;
    if (caben) dos([TIEMPOS.dos, TIEMPOS.dos], 3);
    APRETADAS.slice(0, apretadas).forEach((x, k) => {
      if (caben && x[0] + hueco(i) + x[1] >= MINIMO) dos(x, 1 - k);
    });
    return formas;
  };
  // De atrás para adelante: el mejor reparto desde la llama `i`, según cómo es su viñeta.
  interface Mejor { forma: Forma; aire: number; gusta: number; sigue: Mejor | null }
  const mejores: Mejor[][] = Array.from({ length: n + 1 }, () => []);
  const gana = (a: { aire: number; gusta: number }, b: { aire: number; gusta: number }): boolean => a.aire > b.aire + 1e-6 || (a.aire > b.aire - 1e-6 && a.gusta > b.gusta + EPS);
  for (let i = n - 1; i >= 0; i--) for (const forma of de(i)) {
    let mejor: Mejor | null = null;
    if (forma.hasta >= n) mejor = { forma, aire: TIEMPOS.aire, gusta: forma.gusta, sigue: null };
    else for (const s of mejores[forma.hasta]!) {
      const m = { forma, aire: Math.min(TIEMPOS.aire, s.forma.abre - forma.cierra, s.aire), gusta: forma.gusta + s.gusta, sigue: s };
      if (!mejor || gana(m, mejor)) mejor = m;
    }
    if (mejor) mejores[i]!.push(mejor);
  }
  const salida: Vineta[] = [];
  let i = 0;
  for (let m: Mejor | null = mejores[0]!.reduce((a, b) => (gana(b, a) ? b : a)); m; m = m.sigue) {
    salida.push({ pasos: pasos.slice(i, m.forma.hasta), abre: m.forma.abre, hecho: pasos[i]!.t, cierra: m.forma.cierra });
    i = m.forma.hasta;
  }
  return salida;
}

/** El aire más chico entre dos viñetas seguidas. */
export const aireMasChico = (v: readonly Vineta[]): number => v.slice(1).reduce((a, x, i) => Math.min(a, x.abre - v[i]!.cierra), Infinity);

/** La viñeta que está a la vista a esa hora, en segundos de reloj. */
export const vinetaEn = (v: readonly Vineta[], reloj: number): Vineta | null => v.find((x) => reloj >= x.abre && reloj < x.cierra) ?? null;
