/**
 * El calendario de los palos de la piñata (puro: sin Pixi ni DOM).
 *
 * Cada palo suelta uno o más caramelos, o falla. Al principio caen muchos y al
 * final de a uno. Con poca gente no hay caramelos para tantos palos: antes, con
 * cinco palos y dos o tres caramelos, la mayoría pegaba al aire sin que cayera
 * nadie. Ahora hay tantos palos que sueltan como caramelos, con un fallo antes
 * de cada uno, y con dos personas (ningún caramelo que soltar) el palo falla dos
 * veces antes de la rotura.
 */

import { TIEMPOS, terminaDe, type Sale } from "./salida";

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Cuántas personas dice la cuenta que faltan: baja también con cada estrella que llega, y nunca llega a cero. */
export const cuantasFaltan = (sinLoSuyo: number, estrellasQueLlegaron: number): number => Math.max(1, sinLoSuyo - estrellasQueLlegaron);

/** Cuántas personas del frente llevan su nombre a la vez, como mucho. */
export const AL_FRENTE = 10;
/** Y en una pantalla parada, donde están juntas y con más nombres no se les vería la cara. */
export const AL_FRENTE_PARADA = 4;
/**
 * Con la piñata ya abierta, quiénes de los últimos llevan su nombre: quien ya se puso de oro, siempre y primero, y las demás si entre
 * todas no pasan de `entran`. `premiados`, en el orden de los premios, y `llega`, a qué hora se pone de oro cada uno.
 */
export function conSuNombre(faltan: readonly number[], premiados: readonly number[], llega: readonly number[], t: number, entran = AL_FRENTE): { quien: number; deOro: boolean }[] {
  const deOro = new Set(premiados.filter((_, j) => t >= (llega[j] ?? Infinity)));
  return faltan.filter((i) => deOro.has(i) || faltan.length <= entran).map((quien) => ({ quien, deOro: deOro.has(quien) }));
}

export interface Palo {
  /** `true`: el palo pega al aire (un fallo, sin nadie que caiga). */
  miss: boolean;
  /** Cuántos caramelos suelta este palo; 0 si falla. */
  take: number;
  /** Segundos hasta el palo siguiente. */
  wait: number;
}

/**
 * La lista de palos para `caen` caramelos (todos menos el ganador y la rival que
 * queda para la rotura, o sea los que caen con los palos). `base` es la cantidad
 * de palos con mucha gente; `remontada` mete dos fallos antes del penúltimo palo.
 */
export function planPalos(caen: number, base: number, remontada: boolean): Palo[] {
  const nHits = Math.min(Math.max(0, base), Math.max(0, caen));
  const pocos = caen < base;
  const spare = caen - nHits;
  const weights = Array.from({ length: nHits }, (_, i) => Math.pow(nHits - i, 1.6));
  const wsum = weights.reduce((a, b) => a + b, 0);
  // Cada palo suelta uno como mínimo; el resto, con peso decreciente, y lo que
  // sobra del redondeo, uno más a cada uno de los primeros: al último caían seis
  // de golpe con cuarenta personas, y es el que más se mira.
  let extra = weights.map((w) => Math.floor((spare * w) / wsum));
  const sobra = spare - extra.reduce((a, b) => a + b, 0);
  extra = extra.map((x, i) => x + (i < sobra ? 1 : 0));
  // Mientras alcance, de a dos: en un celular parado entran dos nombres grandes a la vez, y así cada persona tiene su luz y el suyo.
  if (nHits > 0 && spare <= nHits) extra = weights.map((_, i) => (i < spare ? 1 : 0));
  const out: Palo[] = [];
  for (let i = 0; i < nHits; i++) {
    if (remontada && i === nHits - 2) {
      out.push({ miss: true, take: 0, wait: 1.0 });
      out.push({ miss: true, take: 0, wait: 1.05 });
    }
    if (pocos) out.push({ miss: true, take: 0, wait: 1.1 });
    // Los palos se apuran: de 1,9 a 0,75 s entre uno y otro.
    out.push({ miss: false, take: 1 + (extra[i] as number), wait: clamp(1.9 - i * 0.17, 0.75, 1.9) });
  }
  if (nHits === 0) {
    out.push({ miss: true, take: 0, wait: 1.1 });
    out.push({ miss: true, take: 0, wait: 1.1 });
  }
  return out;
}

/** Un palo con su hora y a quiénes deja caer. */
export interface PaloConHora {
  at: number;
  miss: boolean;
  drop: number[];
}

/**
 * El calendario de palos con sus horas: el primero a los 0,5 s de que termina la
 * colgada y los demás a `wait` segundos de cada uno. `orden` es el de caída (los
 * primeros caen con los primeros palos). `fin` es la hora a la que pegaría un
 * palo más, de donde cuenta la rotura. Es lo que `pinata.ts` hacía en línea.
 */
export function calendarioDePalos(orden: readonly number[], base: number, remontada: boolean, colgada: number): { palos: PaloConHora[]; fin: number } {
  const palos: PaloConHora[] = [];
  let tH = colgada + 0.5;
  let dados = 0;
  for (const p of planPalos(orden.length, base, remontada)) {
    palos.push({ at: tH, miss: p.miss, drop: p.miss ? [] : orden.slice(dados, dados + p.take) });
    dados += p.take;
    tH += p.wait;
  }
  return { palos, fin: tH };
}

/** Cuánto espera el dulce que casi sale después del último palo, y cuánto dura asomado. */
const HASTA_EL_ASOMO = 1;
export const ASOMADO = 1.2;
/**
 * A quién casi le sale su dulce le toca igual que a los demás: la luz le cae cuando se asoma, y al volver a entrar se ve que sigue.
 */
export const turnoDelAsomo = (quien: number, asomo: number): Sale => ({ quien, at: asomo + TIEMPOS.avisa, llega: ASOMADO - TIEMPOS.avisa - 0.1, casi: true });
/**
 * A qué hora se abre la piñata, y a qué hora se asoma el dulce que casi sale. `ultimo` es la hora del último palo y `fin`, la del que seguiría. Con `pase`, en
 * el último cambió de manos el palo, y el asomo espera a que se vea. El
 * asomo va en la espera de antes de la rotura: ya nadie está atajando, las últimas personas están al frente con su nombre, y se mira solo eso. Y espera a que se vea que
 * esa persona se salvó.
 */
export function horasDelFinal(ultimo: number, fin: number, arco: string, pase = false): { rotura: number; asomo: number } {
  const asomo = ultimo + (pase ? PASE.arrima : HASTA_EL_ASOMO), rotura = fin + (arco === "duelo" ? 1.2 : 0.6);
  return { asomo, rotura: arco === "susto" ? Math.max(rotura, turnoDelAsomo(0, asomo).at + terminaDe(turnoDelAsomo(0, asomo))) : rotura };
}

/** La primera palabra sale con más tiempo: la sala la lee sola y ya la está gritando cuando pega el palo. */
const ANTES_DEL_PRIMERO = 0.6;

/**
 * Cuándo sale la palabra de la sala de la piñata, «¡DALE, DALE, DALE!», en segundos de juego: con el primer palo, cuando
 * el chico se arrima a darlo (`ANTES_DEL_PRIMERO`), y otra vez al entrar al último tramo, con el palo que sigue al
 * antepenúltimo golpe, cuando lo levanta (0,3 s antes, para no cortar la línea de quien cayó recién). Nunca antes de cada
 * palo: al final los palos van a 0,75 s y la palabra taparía los caramelos que caen. Con menos de tres golpes, o si el
 * tramo final llega antes de que se vaya la primera, sale una sola vez.
 */
export function horasDeLaPalabra(palos: readonly PaloConHora[]): number[] {
  const primero = palos[0];
  if (!primero) return [];
  const t0 = primero.at - ANTES_DEL_PRIMERO;
  const golpes = palos.map((p, i) => ({ p, i })).filter((x) => !x.p.miss);
  const ante = golpes.length >= 3 ? (golpes[golpes.length - 3] as { i: number }).i : -1;
  const tramo = ante >= 0 ? palos[ante + 1] : undefined;
  return tramo && tramo.at - 0.3 - t0 >= 1.4 ? [t0, tramo.at - 0.3] : [t0];
}

/** A quiénes sueltan los palos, y quién se queda con el último dulce. */
export interface QuienesCaen {
  /** En el orden en que caen. */
  caen: number[];
  /** El último dulce: sale con las estrellas. Igual a quien gana si todos se llevan una. */
  ultima: number;
}

/**
 * Los palos sueltan los dulces de todos menos de quienes se llevan una estrella y de quien se queda con el último dulce, que salen juntos
 * cuando la piñata se abre. `rival` es la del relato: si se lleva una estrella, la que sigue en la lista. El orden sale de `rng`.
 */
export function quienesCaen(n: number, premiados: readonly number[], rival: number, rng: () => number): QuienesCaen {
  const primera = premiados[0] ?? 0, con = new Set(premiados.length ? premiados : [0]);
  let ultima = primera;
  for (let k = 0; k < n; k++) {
    const i = (rival + k) % Math.max(1, n);
    if (con.has(i)) continue;
    ultima = i;
    break;
  }
  const resto = Array.from({ length: n }, (_, i) => i).filter((i) => !con.has(i) && i !== ultima);
  for (let i = resto.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [resto[i], resto[j]] = [resto[j] as number, resto[i] as number];
  }
  return { caen: resto.reverse(), ultima };
}

/**
 * Quién pega, entre quienes todavía no tienen su dulce (`faltan`, por su puesto en la lista): sale de esa lista y de sus nombres, que todos ven, y de
 * nada más. Por eso quien pega gana tan seguido como cualquiera de las que faltan.
 */
export function quienPega(faltan: readonly number[], nombres: readonly string[]): number {
  let a = 7;
  faltan.forEach((i, k) => {
    for (const ch of `${k ? "|" : ""}${nombres[i] ?? ""}`) a = (Math.imul(a, 31) + ch.charCodeAt(0)) >>> 0;
  });
  return faltan[a % Math.max(1, faltan.length)] ?? 0;
}

/** El palo pasa de manos: a quien pegaba (`de`) le cayó su dulce con el palo que dio a la hora `at`, y sigue `a`. */
export interface Pase { at: number; de: number; a: number }
/**
 * Los tiempos de un pase, en segundos desde el palo: quien sigue sale de su lugar, llega al lado, y ahí, con el dulce ya en las manos de quien pegó, le da
 * el palo. Se corre, y quien sigue se arrima a la piñata. `espera` es lo menos que tarda el palo siguiente: que se vea entero.
 */
export const PASE = { sale: 0.12, llega: 0.95, da: 1, toma: 1.15, seVa: 1.2, seArrima: 1.42, arrima: 1.66, enSuLugar: 1.95, espera: 1.8 } as const;

/** Los palos con quién da cada uno, los pases, y quién da el que la abre (`abre`). */
export interface TurnosDePegar { palos: (PaloConHora & { pega: number })[]; pases: Pase[]; abre: number; fin: number }
/**
 * Quién da cada palo. Quien pega sigue hasta que le cae su dulce: ahí le pasa el palo a alguien que todavía no lo tiene, y el palo siguiente espera lo que
 * tarda el pase. Así nadie pega después de salir, y quien abre la piñata sigue en juego.
 */
export function turnosDePegar(n: number, nombres: readonly string[], { palos, fin }: { palos: readonly PaloConHora[]; fin: number }): TurnosDePegar {
  let faltan = Array.from({ length: n }, (_, i) => i), pega = quienPega(faltan, nombres), corre = 0;
  const pases: Pase[] = [], out = palos.map((p, i) => {
    const at = p.at + corre, da = pega;
    if (p.drop.length) {
      const caen = new Set(p.drop);
      faltan = faltan.filter((x) => !caen.has(x));
    }
    if (p.drop.includes(pega) && faltan.length) {
      pases.push({ at, de: pega, a: (pega = quienPega(faltan, nombres)) });
      corre += Math.max(0, PASE.espera - ((palos[i + 1]?.at ?? fin) - p.at));
    }
    return { ...p, at, pega: da };
  });
  return { palos: out, pases, abre: pega, fin: fin + corre };
}
/** Quién tiene el palo a la hora `t`. */
export const conElPalo = (primera: number, pases: readonly Pase[], t: number): number => pases.reduce((q, p) => (t >= p.at + PASE.da ? p.a : q), primera);

/** Hasta cuántas personas ningún palo suelta más de dos dulces, y los dos últimos, de a uno: así a cada quien se le ve su luz y se le lee su nombre. */
export const HASTA_DE_A_DOS = 18;
/**
 * Cuántos palos sueltan con mucha gente. Con varias estrellas caen menos dulces, y si alcanzan para tantos palos no se suma ninguno al
 * aire: así el juego nunca dura más que con una sola.
 */
export function palosDeBase(n: number, caen: number, estrellas: number): number {
  const base = Math.max(clamp(5 + Math.floor(n / 6), 5, 9), n <= HASTA_DE_A_DOS ? Math.ceil(caen / 2) + 1 : 0);
  return estrellas > 1 && caen > 3 ? Math.min(base, caen) : base;
}

/**
 * Cuánto antes del cartel llega la estrella de cada premio, en segundos y en el orden de los premios. La primera, con el cartel. Dos o
 * tres, de la última a la primera. De cuatro a diez, una ola pareja en el último segundo. Más de diez, o más de la mitad de la gente:
 * las tres primeras, y el resto junto un poco antes.
 */
export function antesDelCartel(estrellas: number, n: number): number[] {
  const deAUna = estrellas <= 3 || estrellas > 10 || estrellas > n / 2;
  return Array.from({ length: Math.max(1, estrellas) }, (_, j) => (deAUna ? (j < 3 ? 0.4 * j : 1.2) : j / (estrellas - 1)));
}

/**
 * Quiénes corren al medio cuando la piñata se abre: las últimas personas. Si son más de once, las de los tres primeros premios y la del
 * último dulce. En una pantalla parada (`parada`) entran cuatro: con más, cada quien se queda en su grada y las estrellas bajan ahí.
 */
export function correnAlMedio(premiados: readonly number[], ultima: number, parada: boolean): number[] {
  const muchas = premiados.length > 10;
  if (parada && !muchas && premiados.length > 3) return [];
  return [...new Set([...(muchas ? premiados.slice(0, 3) : premiados), ultima])].sort((a, b) => a - b);
}
