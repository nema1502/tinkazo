import type { Point } from "./sapo-plan";

/**
 * El coro de la lluvia: qué hace cada ranita del sapo a cada hora. Cada persona es una: las doce de la mesa cantan asomadas a su
 * agujero, y las demás, desde la fuente del patio.
 *
 * Puro, sin Pixi ni DOM ni azar: todo sale de la hora del juego y del guion de tiros que ya estaba escrito. **Quién se queda con la
 * argolla no entra en ninguna de estas cuentas**: una ranita sabe cuándo sale una argolla, dónde anda y dónde pegó, y recién sabe de
 * una corona cuando ya cayó (`Corona`). Así ningún gesto dice nada antes de tiempo.
 */

const uno = (x: number): number => Math.min(1, Math.max(0, x));
const suave = (x: number): number => {
  const k = uno(x);
  return k * k * (3 - 2 * k);
};
/** Sube y baja en `dur` segundos. */
const bulto = (x: number, dur: number): number => (x <= 0 || x >= dur ? 0 : Math.sin((Math.PI * x) / dur));
/** Llega con un rebote chico. */
const salta = (x: number): number => {
  const k = uno(x) - 1;
  return 1 + 2.4 * k * k * k + 1.4 * k * k;
};

/* ============================================================================ las de la mesa */

/** Cada cuánto entra la voz que sigue, y lo que dura cada croar. */
export const PASO_DEL_CORO = 0.12;
const CROAR = 0.34;
/** Lo que se adelantan a un golpe en la madera, para no quedar abajo de la argolla. */
export const ANTES_DEL_TOC = 0.12;
/** A menos de esto de una argolla que anda por la madera, ninguna sube. */
export const LEJOS_DE_LA_ARGOLLA = 0.3;
/** En puntas de pie. Asomada es 1. */
export const PUNTAS = 1.33;
/** A qué altura apoya una argolla en su cabeza, asomada, en radios de su agujero, y cuánto sube por cada unidad de `sube`. */
export const CORONILLA = 1.62;
export const SUBIDA = 1.5;
/** Cuánto más grandes son en un celular parado. */
export const tamDeRanita = (parado: boolean): number => (parado ? 1.25 : 1);
/** La altura de la cabeza de una ranita en puntas de pie, en unidades de la mesa: por ahí pasa la última argolla. */
export const alturaDeCabeza = (holeR: number, parado: boolean, sube = PUNTAS): number => holeR * tamDeRanita(parado) * (CORONILLA + (sube - 1) * SUBIDA);

export interface GestoRanita {
  /** Cuánto asoma: 0 adentro, 1 asomada, `PUNTAS` en puntas de pie. */
  sube: number;
  /** Agachada contra lo oscuro de su agujero, de 0 a 1. */
  baja: number;
  /** Cuánto infla la garganta: 1 es cantar. Con la corona, más. */
  garganta: number;
  /** Los ojos: 1, los de siempre. */
  ojos: number;
  boca: number;
  /** Hacia dónde mira, en puntos de la mesa, o null si mira a la sala. */
  mira: Point | null;
  /** El meneo del cuerpo, en radianes. */
  menea: number;
}

/** Un tiro, como lo ve una ranita. El que se queda en una cabeza llega como los demás: sin decir en cuál. */
export interface TiroParaElCoro {
  start: number;
  land: number;
  /** Cuándo deja de andar por la mesa: desde ahí vuelven a cantar. */
  end: number;
  kind: "miss" | "near" | "hit";
  /** Dónde pega en la madera. En el último tiro no hay. */
  pega?: Point;
  /** En el borde de qué agujero baila. */
  borde?: number;
  /** La boca del sapo: cuándo la escupe y dónde pega después. */
  boca?: { escupe: number; cae: number; pega: Point };
}

export interface GuionDelCoro {
  agujeros: readonly Point[];
  /** Cuándo se asoma cada una. */
  nace: readonly number[];
  tiros: readonly TiroParaElCoro[];
  /** Cuánto baila una argolla en el borde. */
  baile: number;
}

/** Una argolla que anda por la mesa en la hora `t`, o null si no hay ninguna cerca de la madera. */
export type ArgollaEnLaMesa = (t: number) => { x: number; y: number; alto: number } | null;

/** Las esperas en que se canta: desde que se fue la argolla de antes hasta que sale la que sigue. `vuelta` cuenta cuántas van. */
export function esperaDe(g: Pick<GuionDelCoro, "nace" | "tiros">, t: number): { desde: number; hasta: number; vuelta: number; ultima: boolean } | null {
  let desde = Math.min(...g.nace) + 0.3;
  for (let i = 0; i < g.tiros.length; i++) {
    const o = g.tiros[i] as TiroParaElCoro, ultima = o.kind === "hit";
    if (t < o.start) return t >= desde ? { desde, hasta: o.start, vuelta: i, ultima } : null;
    if (ultima) return null;
    desde = o.end - 0.25;
  }
  return null;
}

/** El canto de la última espera se corta antes del tiro: ahí van el silencio y la gota. */
export const SILENCIO = 0.75;

/** Cuánto canta la ranita `s` a la hora `t`: la ronda va de a cuatro grupos, así siempre hay tres o cuatro cantando a la vez. */
export function cantoDe(s: number, t: number, e: { desde: number; hasta: number; vuelta: number; ultima: boolean } | null): number {
  if (!e) return 0;
  const fin = e.ultima ? e.hasta - SILENCIO : e.hasta - 0.04, ronda = 4 * PASO_DEL_CORO, x = t - e.desde - (s % 4) * PASO_DEL_CORO;
  if (x < 0 || t > fin) return 0;
  // Con cada espera se canta más fuerte. En la última, todas juntas.
  const fuerza = 0.8 + 0.4 * Math.min(1, e.vuelta / 3);
  return (e.ultima ? 1.3 : fuerza) * bulto(x % ronda, CROAR) * uno((fin - t) / 0.12);
}

const QUIETA: GestoRanita = { sube: 0, baja: 0, garganta: 0, ojos: 1, boca: 0, mira: null, menea: 0 };

/** El gesto de la ranita del agujero `s`. `cerca` dice dónde anda la argolla que está en juego (no la última: esa pasa por arriba). */
export function gestoRanita(s: number, t: number, g: GuionDelCoro, cerca: ArgollaEnLaMesa): GestoRanita {
  const nace = g.nace[s] as number, h = g.agujeros[s] as Point;
  if (t < nace) return QUIETA;
  let sube = salta((t - nace) / 0.4), baja = 0, ojos = 1, menea = 0.05 * Math.sin(t * 2.1 + s * 1.7), boca = 0;
  let mira: Point | null = null;
  const e = esperaDe(g, t);
  const garganta = cantoDe(s, t, e);
  sube += 0.06 * garganta;
  boca = 0.7 * garganta;
  for (const o of g.tiros) {
    // Mientras vuela se callan, se estiran y la siguen con toda la cabeza.
    if (o.kind !== "hit" && t >= o.start && t < o.end) {
      const p = cerca(t);
      if (p) mira = { x: p.x, y: p.y };
      sube += 0.1 * bulto(t - o.start, o.land - o.start);
    }
    // El golpe en la madera, y el de la que escupe el sapo: todas abajo, y la más cercana es la última en volver.
    for (const [pega, cuando] of [[o.pega, o.land], [o.boca?.pega, o.boca?.cae]] as const) {
      if (!pega || cuando === undefined || t < cuando - ANTES_DEL_TOC) continue;
      const d = Math.hypot(h.x - pega.x, h.y - pega.y), vuelve = 0.12 + 0.42 * (1 - Math.min(1, d / 2.2));
      const suyo = t < cuando ? suave((t - cuando + ANTES_DEL_TOC) / ANTES_DEL_TOC) : 1 - suave((t - cuando - vuelve) / 0.18);
      baja = Math.max(baja, suyo);
    }
    // La que tiene la argolla en su borde se queda abajo, con los ojos enormes. Cuando se va, sale y se sacude.
    if (o.kind === "near" && o.borde === s) {
      const x = t - o.land;
      if (x > -ANTES_DEL_TOC && x < g.baile + 0.4) {
        baja = Math.max(baja, x < 0 ? suave((x + ANTES_DEL_TOC) / ANTES_DEL_TOC) : 1 - suave((x - g.baile - 0.12) / 0.2));
        ojos = 1 + 0.75 * suave((x + 0.05) / 0.12) * (1 - suave((x - g.baile - 0.2) / 0.2));
      }
      const despues = x - g.baile - 0.25;
      if (despues > 0 && despues < 0.5) menea += 0.32 * Math.sin(despues * 42) * (1 - despues / 0.5);
    }
    // El sapo escupe: las doce pegan un salto.
    if (o.boca) sube += 0.34 * bulto(t - o.boca.escupe, 0.3);
    // La última: el silencio, en puntas de pie, y todas la siguen.
    if (o.kind === "hit") {
      const pie = suave((t - o.start + SILENCIO - 0.15) / 0.35);
      if (pie > 0) sube += (PUNTAS - 1) * pie * (t < o.land ? 1 : 1 - suave((t - o.land) / 0.3));
    }
  }
  // Una argolla que anda por la madera: abajo antes de que llegue y arriba cuando ya pasó.
  for (let i = -4; i <= 4; i++) {
    const dt = i < 0 ? i * 0.06 : i * 0.03, p = cerca(t + dt);
    if (!p || p.alto > 0.5) continue;
    const d = Math.hypot(p.x - h.x, p.y - h.y);
    if (d < LEJOS_DE_LA_ARGOLLA) baja = Math.max(baja, uno((LEJOS_DE_LA_ARGOLLA - d) / 0.05) * (dt < 0 ? 1 - suave(-dt / 0.3) : 1 - suave(dt / 0.15)));
  }
  return { sube, baja: uno(baja), garganta: garganta * (1 - uno(baja)), ojos, boca, mira, menea };
}

/* ============================================================================ con la argolla en la cabeza */

/** Una corona que ya cayó. Antes no existe para nadie. */
export interface Corona {
  slot: number;
  t: number;
}

/** Cuándo canta quien ya tiene la corona, y cuándo se larga la lluvia, desde que cae la argolla. */
export const CROAC = 0.45;
export const LLUEVE = 0.9;
/** Desde cuándo y hasta cuándo saltan a la fuente las demás. */
export const AL_AGUA = [0.5, 1.6] as const;

/** Lo que hace la que se quedó con la argolla, `x` segundos después. `golpe`, los segundos desde el golpe del cartel, o -1. */
export function gestoCoronada(x: number, golpe: number): GestoRanita & { luz: number; corona: number } {
  // Se hunde del peso y vuelve.
  const peso = x < 0.45 ? -0.62 * bulto(x, 0.34) : 0;
  // Infla la garganta más grande que ella, canta, y sigue cantando bajito. Después toma aire, y con el golpe canta otra vez.
  const uno1 = suave((x - 0.32) / 0.16) * (1 - suave((x - 1.05) / 0.4)), sigue = x > 1.35 ? 0.55 * Math.max(0, Math.sin((x - 1.35) * 4)) : 0;
  const dos = golpe >= 0 ? suave(golpe / 0.1) * (1 - 0.65 * suave((golpe - 0.7) / 0.5)) : 0;
  const aire = golpe < 0 ? suave((x - 1.95) / 0.35) : 0;
  const garganta = Math.max(1.75 * uno1, sigue * (1 - aire), 1.9 * dos);
  return {
    sube: 1.12 + peso + 0.12 * uno1 + 0.1 * aire + 0.16 * dos + 0.03 * Math.sin(x * 5), baja: 0, garganta,
    ojos: 1 + 0.22 * Math.max(uno1, dos), boca: Math.max(uno1, dos, 0.4 * sigue), mira: null, menea: 0.06 * Math.sin(x * 6) * suave((x - 1) / 0.5),
    luz: Math.max(uno1, dos, 0.4 * (x > 1.1 ? 1 : 0)), corona: suave((x - 0.05) / 0.3),
  };
}

/**
 * El gesto de una coronada a la hora `t`: el suyo, contado desde que le cayó la argolla a ella (`cayo`). Con varios premios caen de a
 * una: si todas se contaran desde la última, con el golpe saltarían de golpe a la hora de otra.
 */
export const gestoDeCorona = (cayo: number, t: number, golpe: number): ReturnType<typeof gestoCoronada> => gestoCoronada(t - cayo, golpe >= 0 ? t - golpe : -1);

/** El medio ancho de una coronada ya crecida, en unidades de la mesa. En un celular parado la mesa se ve más chica. */
const CORONADA = { ancho: 0.3, parado: 0.36 } as const;
/** Hasta dónde llega la corona de una coronada, desde la tapa y en radios de la ranita. */
export const ALTO_DE_CORONADA = 2.9;

/**
 * Cuánto crece la ranita `s` cuando le cae la argolla: se infla de orgullo, para que se vea quién la tiene con el patio entero en el
 * cuadro. Con otra coronada al lado, las dos crecen hasta donde no se tocan. `puestas` son las argollas que ya cayeron, y nada más.
 */
export function creceLaCoronada(s: number, t: number, puestas: readonly Corona[], L: { holes: readonly Point[]; holeR: number }, parado: boolean): number {
  const suya = puestas.find((o) => o.slot === s), h = L.holes[s];
  if (!suya || !h) return 1;
  const R = L.holeR * tamDeRanita(parado), quiere = Math.min(2.1, Math.max(1, CORONADA[parado ? "parado" : "ancho"] / R));
  let tope = quiere;
  for (const o of puestas) {
    const otra = L.holes[o.slot];
    if (o === suya || !otra || t < o.t) continue;
    const cabe = Math.min(quiere, Math.max(1, Math.hypot(otra.x - h.x, otra.y - h.y) / 2 / (1.08 * R)));
    tope = Math.min(tope, quiere + (cabe - quiere) * suave((t - o.t) / 0.3));
  }
  return 1 + (tope - 1) * salta((t - suya.t - 0.35) / 0.5);
}

/* ============================================================================ la fuente */

/** El radio del agua de la fuente, contra el de la fuente, y cuántas entran flotando y en el borde. */
export const EN_EL_AGUA = 55;
export const EN_EL_BORDE = 24;

export interface LugarEnLaFuente {
  /** Desde el centro, en radios de la fuente. */
  x: number;
  z: number;
  donde: "agua" | "borde" | "piso";
}

/** El ángulo de las semillas de un girasol: reparte parejo cuantas sean. */
const GIRASOL = Math.PI * (3 - Math.sqrt(5));

/**
 * Dónde queda la ranita `k` de las `total` que van a la fuente. Las primeras flotan, repartidas; con más de 55, las que siguen se
 * sientan en el borde y el resto, en rondas en el piso. `libre` dice si un lugar del piso (en radios de la fuente) está libre.
 */
export function lugarEnLaFuente(k: number, total: number, libre: (x: number, z: number) => boolean = () => true): LugarEnLaFuente {
  const enAgua = Math.min(total, EN_EL_AGUA);
  if (k < enAgua) {
    // El centro es de la columna. Con pocas quedan del lado que se ve.
    const r = Math.sqrt(0.13 + 0.38 * ((k + 0.5) / Math.max(12, enAgua))), a = Math.PI / 2 + (k + 1) * GIRASOL;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, donde: "agua" };
  }
  let j = k - enAgua;
  if (j < EN_EL_BORDE) {
    const a = Math.PI / 2 + ((j % 2 ? 1 : -1) * Math.ceil(j / 2) * 2 * Math.PI) / EN_EL_BORDE;
    return { x: Math.cos(a), z: Math.sin(a), donde: "borde" };
  }
  j -= EN_EL_BORDE;
  for (let ronda = 0; ronda < 24; ronda++) {
    const r = 1.34 + ronda * 0.27, caben = Math.floor((2 * Math.PI * r) / 0.27);
    for (let i = 0; i < caben; i++) {
      const a = Math.PI / 2 + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * Math.PI) / caben, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (libre(x, z) && j-- === 0) return { x, z, donde: "piso" };
    }
  }
  return { x: 0, z: 1.34, donde: "piso" };
}

/** Lo que tarda el salto de una ranita hasta la fuente. */
export const SALTO_A_LA_FUENTE = 0.65;
/** El tamaño de las de la fuente, en radios de la fuente: con pocas, más grandes. */
export const tamDeLaFuente = (total: number): number => Math.min(0.18, Math.max(0.082, 0.56 / Math.sqrt(Math.max(1, Math.min(total, EN_EL_AGUA)))));

/**
 * La fiesta de la fuente bajo la lluvia, `x` segundos después del golpe: cantan en ola y saltan de a grupos. No se termina nunca, porque
 * quien ganó festeja en este mismo patio.
 */
export const fiestaDeLaFuente = (k: number, x: number): { canta: number; salta: number } => ({
  canta: 0.95 * Math.max(0, Math.sin((x - k * PASO_DEL_CORO) * 5.2)),
  salta: Math.max(0, Math.sin((x - (k % 5) * 0.09) * 6.2)) ** 2 * (0.35 + 0.65 * Math.max(0, 1 - x / 1.4)),
});

/** Cuánto canta la `k` de la fuente: contesta a las de la mesa, medio compás después. */
export const contesta = (k: number, t: number, e: Parameters<typeof cantoDe>[2]): number => cantoDe(k * 3 + 2, t - 2 * PASO_DEL_CORO, e && { ...e, hasta: e.hasta + 0.1 });
