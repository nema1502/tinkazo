/**
 * Sapo (frog toss): the pure planning half (no Pixi, no DOM, no Math.random).
 *
 * The game decides nothing. The winners' holes are known before the first
 * toss, so the whole sequence is planned FORWARDS from that fact: for each
 * winner, a few throws that miss the holes (table surface) or nearly drop in
 * (the rim of a neighbouring hole), and a final throw that lands inside the
 * winner's own hole. The planner never produces a miss or a near miss that
 * falls inside any hole's capture radius, so the token provably ends where the
 * protocol said.
 *
 * Coordinates are table units, y pointing down (screen-like), the frog's
 * mouth at the origin and the holes on a ring of radius `ringR`.
 */

/** Sapo is readable up to this many participants; above it the draw falls back to the race. */
export const SAPO_MAX = 12;

/** Hole radius cap, in table units. */
const HOLE_R_CAP = 0.22;
/** Hole radius as a fraction of the distance between neighbouring holes. */
const HOLE_R_CHORD = 0.28;
/** The frog sits in the middle. */
const FROG_R = 0.34;
/** Distance of the holes from the frog. */
const RING_R = 1;
/** Table radius, measured from the frog. */
const TABLE_R = 1.55;
/** A non-hit landing stays at least this far outside a hole's capture radius. */
export const CAPTURE_CLEAR = 0.02;
/**
 * A near miss rests between these multiples of the hole radius from the hole's
 * centre: the ring (about 0.4 hole radii) rides on the rim, half over the hole,
 * with its centre outside the capture radius. At 1.7 to 2.1 it landed on the
 * neighbour's name and did not read as "almost" (revisión visual, 2 de octubre
 * de 2026).
 */
export const NEAR_MIN = 1.2;
export const NEAR_MAX = 1.4;
/** Hard bounds on tension throws per winner. */
export const MAX_MISSES = 4;
export const MAX_NEARS = 2;
/** A hit lands within this fraction of the hole radius from its centre. */
const HIT_SPREAD = 0.45;
/** Where the tosser stands (below the table). The hand, not a landing. */
// Abajo a la derecha de la mesa: abajo al centro quedaba tapada por la caja
// de subtítulos (revisión visual, 2 de octubre de 2026).
export const HAND = { x: 1.75, y: 1.7 } as const;

export interface Point {
  x: number;
  y: number;
}

export interface Layout {
  /** Hole centres; index = slot. Slot 0 is at the top, then clockwise. */
  holes: Point[];
  holeR: number;
  ringR: number;
  frogR: number;
  tableR: number;
}

/** `true` if Sapo can show `n` participants (otherwise the sorteo falls back to the race). */
export const fitsSapo = (n: number): boolean => n <= SAPO_MAX;

/** One hole per participant, evenly on a ring around the frog. */
export function holeLayout(n: number): Layout {
  const count = Math.max(2, Math.floor(n));
  const chord = 2 * RING_R * Math.sin(Math.PI / count);
  const holeR = Math.min(HOLE_R_CAP, HOLE_R_CHORD * chord);
  const holes: Point[] = Array.from({ length: count }, (_, s) => {
    const a = -Math.PI / 2 + (2 * Math.PI * s) / count;
    return { x: RING_R * Math.cos(a), y: RING_R * Math.sin(a) };
  });
  return { holes, holeR, ringR: RING_R, frogR: FROG_R, tableR: TABLE_R };
}

export type ThrowKind = "miss" | "near" | "hit";

export interface Throw {
  kind: ThrowKind;
  /** Index into `winnerSlots`: which winner this throw belongs to. */
  turn: number;
  landing: Point;
  /** `hit` only: the winner's hole. */
  targetSlot?: number;
  /** `near` only: the hole whose rim the token rests on (never the thrower's own target). */
  rimSlot?: number;
  /** Where a non-hit token ends up after it rolls or pops off the table. */
  exit: Point;
  /**
   * Solo en un `miss` que entra a la boca de la rana (una vez por show): la rana
   * la traga, croa y la escupe sobre el aro de un agujero libre, y de ahí rueda
   * afuera. `landing` y `exit` quedan en la boca, así que nunca cae en un agujero.
   */
  boca?: { spit: Point; rimSlot: number; exit: Point };
}

/** La boca de la rana, en unidades de la mesa: donde pega la argolla que entra. */
export const MOUTH: Point = { x: 0, y: FROG_R * 0.15 };

export interface PlanOpts {
  /** Misses before the final throw. */
  lastMisses: number;
  /** Near misses before the final throw (after the misses). */
  lastNears: number;
}

export type ArcName = "remontada" | "susto" | "duelo" | "tapada";

/** How many tension throws each arc gets (see `drama.ts`). */
export function optsForArc(arc: ArcName): PlanOpts {
  switch (arc) {
    case "susto":
      return { lastMisses: 2, lastNears: 2 };
    case "duelo":
      return { lastMisses: 2, lastNears: 2 };
    case "remontada":
      // Dos "casi" en vez de uno: cada uno nombra a alguien, con la
      // calcomanía y el clinc, que es lo que más mueve a la sala. Eran cuatro
      // tiros a la madera seguidos y un solo "casi".
      return { lastMisses: 3, lastNears: 2 };
    case "tapada":
      return { lastMisses: 1, lastNears: 1 };
  }
}

const clampInt = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.floor(v)));
const len = (p: Point): number => Math.hypot(p.x, p.y);
const gap = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from point `p` to the segment `a`-`b`. */
function segGap(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const f = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return gap(p, { x: a.x + f * dx, y: a.y + f * dy });
}

/**
 * A point where a rolling token leaves the table: outwards from where it
 * landed, and never across a hole. It starts from a seeded direction and turns
 * (in fixed steps, so it is deterministic) until the straight roll from `p`
 * stays clear of every hole's capture radius.
 */
export function exitFrom(L: Layout, p: Point, rng: () => number): Point {
  const a0 = Math.atan2(p.y, p.x) + (rng() - 0.5) * 0.8;
  const r = TABLE_R + 0.7;
  /** Where a ray from `p` along angle `a` crosses the circle of radius `r` around the frog. */
  const along = (a: number): Point => {
    const dx = Math.cos(a), dy = Math.sin(a);
    const b = p.x * dx + p.y * dy;
    const t = -b + Math.sqrt(b * b - (p.x * p.x + p.y * p.y - r * r));
    return { x: p.x + dx * t, y: p.y + dy * t };
  };
  const STEPS = 72;
  for (let i = 0; i < STEPS; i++) {
    // 0, +1, -1, +2, -2...: the closest directions to the seeded one first.
    const off = (i % 2 === 1 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / STEPS);
    const e = along(a0 + off);
    if (L.holes.every((h) => segGap(h, p, e) > L.holeR + CAPTURE_CLEAR)) return e;
  }
  return along(a0);
}

function planMiss(L: Layout, rng: () => number): Point {
  const clear = L.holeR + CAPTURE_CLEAR + 0.04;
  const rMin = L.frogR + 0.12;
  const rMax = L.tableR - 0.12;
  for (let i = 0; i < 24; i++) {
    const a = rng() * 2 * Math.PI;
    const r = rMin + rng() * (rMax - rMin);
    const p = { x: r * Math.cos(a), y: r * Math.sin(a) };
    if (L.holes.every((h) => gap(p, h) > clear)) return p;
  }
  // Deterministic fallback: the gap between two neighbouring holes, on the ring.
  const n = L.holes.length;
  const a = -Math.PI / 2 + (2 * Math.PI * (Math.floor(rng() * n) + 0.5)) / n;
  return { x: L.ringR * Math.cos(a), y: L.ringR * Math.sin(a) };
}

/** Hacia cuántos lados se prueba dónde cae la argolla que asusta. */
const LADOS = 36;
/**
 * Dónde pega en la madera una argolla que asusta a `una` y a `otra`: al lado de `una`, del lado de `otra`, afuera de todos los agujeros y sin que
 * quede más cerca ninguna de `sentadas`. Depende solo de quienes saltan y de cuáles ya no están: nada de quién gana.
 */
export function planJunto(L: Layout, una: number, otra: number | undefined, sentadas: readonly number[], rng: () => number): Point {
  const c = L.holes[una] as Point, d = L.holeR + CAPTURE_CLEAR + 0.04 + 0.05 * rng(), a0 = rng() * 2 * Math.PI;
  let mejor = c, costo = Infinity;
  for (let i = 0; i < LADOS; i++) {
    const a = a0 + (2 * Math.PI * i) / LADOS, p = { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
    if (len(p) < L.frogR + 0.12 || len(p) > L.tableR - 0.12 || L.holes.some((h, s) => s !== una && gap(p, h) < L.holeR + CAPTURE_CLEAR + 0.04)) continue;
    const suyo = (otra === undefined ? 0 : gap(p, L.holes[otra] as Point)) + (sentadas.some((s) => s !== una && s !== otra && gap(p, L.holes[s] as Point) <= d) ? 10 : 0);
    if (suyo < costo) {
      costo = suyo;
      mejor = p;
    }
  }
  return mejor;
}

export function planNear(L: Layout, rim: number, rng: () => number): Point {
  const c = L.holes[rim] as Point;
  const ok = (p: Point): boolean =>
    L.holes.every((h) => gap(p, h) > L.holeR + CAPTURE_CLEAR) && len(p) > L.frogR && len(p) < L.tableR;
  // Only on the half of the rim that faces the frog: the name of each hole
  // sits on the outer side, and a near miss out there landed under the name.
  const haciaRana = Math.atan2(-c.y, -c.x);
  for (let i = 0; i < 24; i++) {
    const a = haciaRana + (rng() - 0.5) * Math.PI;
    const d = L.holeR * (NEAR_MIN + rng() * (NEAR_MAX - NEAR_MIN));
    const p = { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
    if (ok(p)) return p;
  }
  // Deterministic fallback: straight in from the hole, towards the frog.
  const d = L.holeR * ((NEAR_MIN + NEAR_MAX) / 2);
  const k = len(c) || 1;
  return { x: c.x - (c.x / k) * d, y: c.y - (c.y / k) * d };
}

function planHit(L: Layout, slot: number, rng: () => number): Point {
  const c = L.holes[slot] as Point;
  const a = rng() * 2 * Math.PI;
  const d = L.holeR * HIT_SPREAD * rng();
  return { x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) };
}

/**
 * The whole toss sequence, in order. With one winner: `misses` throws on the bare table, then `nears` rim throws, then the
 * hit in that winner's hole, which closes the draw.
 *
 * With two winners or more the game does not get longer: the tension throws happen once, the ones of the last winner, and
 * then every hit, one right after the other in `winnerSlots` order. They all leave the hand together (`tiemposDeTiros`):
 * nobody is singled out before the end, and every prize gets its moment.
 *
 * A near miss rests on the rim of any hole, the winner's own included, and the narrator names whoever sits there. Until
 * 4 October 2026 it always went to a neighbour of the winner's hole: with two near misses the winner sat right between
 * them, eight seconds early. Now where the ring dances says nothing about who wins.
 */
export function planThrows(n: number, winnerSlots: readonly number[], rng: () => number, opts: PlanOpts, boca = false): Throw[] {
  const L = holeLayout(n);
  const holes = L.holes.length;
  if (winnerSlots.length === 0) throw new RangeError("planThrows: at least one winner is needed");
  const seen = new Set<number>();
  for (const s of winnerSlots) {
    if (!Number.isInteger(s) || s < 0 || s >= holes) throw new RangeError(`planThrows: slot ${s} is outside 0..${holes - 1}`);
    if (seen.has(s)) throw new RangeError(`planThrows: slot ${s} is repeated`);
    seen.add(s);
  }
  const out: Throw[] = [];
  const lastTurn = winnerSlots.length - 1;
  const misses = clampInt(opts.lastMisses, 0, MAX_MISSES);
  const nears = clampInt(opts.lastNears, 0, MAX_NEARS);
  for (let i = 0; i < misses; i++) {
    const landing = planMiss(L, rng);
    out.push({ kind: "miss", turn: lastTurn, landing, exit: exitFrom(L, landing, rng) });
  }
  const free = Array.from({ length: holes }, (_, s) => s);
  for (let i = 0; i < nears; i++) {
    const rimSlot = free[Math.floor(rng() * free.length)] as number;
    const landing = planNear(L, rimSlot, rng);
    out.push({ kind: "near", turn: lastTurn, landing, rimSlot, exit: exitFrom(L, landing, rng) });
  }
  winnerSlots.forEach((slot, turn) => {
    const landing = planHit(L, slot, rng);
    out.push({ kind: "hit", turn, landing, targetSlot: slot, exit: landing });
  });
  // La boca: un fallo cualquiera, de cualquier arco, entra a la boca de la rana.
  // Se elige al final, con el mismo azar, así que el resto del guion no cambia.
  // Lo que escupe cae sobre el aro de un agujero cualquiera (el del ganador
  // también, a veces): como un casi, sin nombrar a nadie.
  if (boca) {
    const fallos = out.flatMap((t, i) => (t.kind === "miss" ? [i] : []));
    if (fallos.length) {
      const i = fallos[Math.floor(rng() * fallos.length)] as number;
      const t = out[i] as Throw;
      const rimSlot = free[Math.floor(rng() * free.length)] as number;
      const spit = planNear(L, rimSlot, rng);
      out[i] = { ...t, landing: { ...MOUTH }, exit: { ...MOUTH }, boca: { spit, rimSlot, exit: exitFrom(L, spit, rng) } };
    }
  }
  return out;
}

/* ============================================================================ el camino de la última argolla */

/**
 * Por dónde pasa la última argolla entre la mano y la cabeza de quien se la queda. Hasta el 22 de diciembre de 2026 iba derecho a su
 * agujero, y quien seguía la línea acertaba tres de cada cuatro veces, tres segundos antes de que cayera. Ahora va siempre primero al
 * sapo del medio, y de ahí salta de cabeza en cabeza: dónde anda no dice quién se la queda. Cuándo sale, cuándo cae y sobre quién no
 * cambia: eso lo pone el plan.
 */
export interface PasoDelCamino {
  /** La fracción del vuelo en que llega. */
  u: number;
  /** `sapo`: pega en el sapo del medio. `boca`: se la traga. `cabeza`: pega en la ranita del agujero `slot`. */
  en: "sapo" | "boca" | "cabeza";
  slot?: number;
  /** Hasta qué fracción del vuelo se queda ahí. Sin decirlo, rebota en el acto. */
  hasta?: number;
  /** Cuánto se levanta en el salto que la trae hasta acá, en unidades de la mesa. */
  salto: number;
  /** Cuánto se separa de las que viajan con ella, en unidades de la mesa: nada al salir de la mano ni al llegar. */
  abre?: { x: number; alto: number };
}

/**
 * El azar del camino: sale de la semilla de la ronda, de un pedazo que el show no usa para lo demás. Así elegir por dónde pasa la última
 * argolla no gasta ningún número del azar del show, y a la misma ronda le siguen tocando las mismas frases del relator.
 */
export function azarDelCamino(randomness: string | undefined): () => number {
  let s = parseInt((randomness ?? "").slice(8, 16), 16) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/** Los momentos del camino, en fracción del vuelo. */
const TOCA_SAPO = 0.4;
const TRAGA = 0.36;
const ESCUPE = 0.62;

/**
 * El camino de la última argolla según el arco. `slot` es la ranita que se la queda. Con dos personas es siempre un duelo.
 *
 * - remontada: dos cabezas cualquiera la cabecean y la tercera se la queda;
 * - duelo: dos se la pasan, ida, vuelta e ida, y en el último salto o cae en la misma o cruza a la otra, mitad y mitad. Los pases son
 *   siempre a las mismas horas: con dos pases o tres según quién ganaba, el ritmo lo decía;
 * - susto: se sienta en una cabeza y se inclina. Una de cada tres veces se queda ahí, y si no, salta a otra;
 * - tapada: el sapo se la traga, silencio, y la escupe tan alto que cae del cielo.
 *
 * `sentadas` son las que siguen en la mesa cuando sale (`sapo-sustos.ts`): pasa solo por ellas. Sin decirlo, todas.
 */
export function caminoDeLaUltima(n: number, slot: number, arc: ArcName, rng: () => number, sentadas?: readonly number[]): PasoDelCamino[] {
  const mesa = sentadas ?? holeLayout(n).holes.map((_, s) => s);
  const otra = (...no: number[]): number => {
    const L = mesa.filter((s) => !no.includes(s));
    return L[Math.floor(rng() * L.length)] as number;
  };
  const sapo: PasoDelCamino = { u: TOCA_SAPO, en: "sapo", salto: 0.95 };
  const final = (salto: number): PasoDelCamino => ({ u: 1, en: "cabeza", slot, salto });
  const cabeza = (u: number, s: number, salto = 0.3): PasoDelCamino => ({ u, en: "cabeza", slot: s, salto });
  switch (mesa.length < 3 ? "duelo" : arc) {
    case "duelo": {
      const rival = otra(slot), [una, dos] = rng() < 0.5 ? [rival, slot] : [slot, rival];
      return [sapo, cabeza(0.54, una), cabeza(0.67, dos), cabeza(0.8, una), final(0.36)];
    }
    case "susto": {
      const queda = rng() < 1 / 3, donde = queda ? slot : otra(slot);
      return [sapo, { ...cabeza(0.6, donde, 0.4), hasta: queda ? 1 : 0.8 }, ...(queda ? [] : [final(0.42)])];
    }
    case "tapada":
      return [{ u: TRAGA, en: "boca", hasta: ESCUPE, salto: 0.85 }, final(2.6)];
    default: {
      const segunda = otra(slot);
      return [sapo, cabeza(0.58, otra(segunda), 0.36), cabeza(0.77, segunda, 0.4), final(0.44)];
    }
  }
}

/**
 * El camino de cada argolla del puñado, con dos premios o más: van juntas a la boca del sapo, que las escupe de a una. `traga` y
 * `escupe` son fracciones del vuelo de esa argolla. `lugar` es la suya entre las `cuantas` del puñado: de la mano a la boca van en abanico,
 * en filas de cuatro, así se ve que son varias. Cuándo entran y sobre quién caen no cambia.
 */
export const caminoDelPunado = (slot: number, traga: number, escupe: number, lugar = 0, cuantas = 1): PasoDelCamino[] => {
  const fila = Math.floor(lugar / DE_A_CUATRO), enFila = Math.min(DE_A_CUATRO, cuantas - fila * DE_A_CUATRO), filas = Math.ceil(cuantas / DE_A_CUATRO);
  const abre = { x: ((lugar % DE_A_CUATRO) - (enFila - 1) / 2) * ABANICO, alto: (fila - (filas - 1) / 2) * ABANICO };
  return [{ u: traga, en: "boca", hasta: escupe, salto: 0.6, abre }, { u: 1, en: "cabeza", slot, salto: 0.7 }];
};
/** Cuántas van en cada fila del abanico, y cuánto se separan: algo más de lo que mide una argolla. */
const DE_A_CUATRO = 4, ABANICO = 0.32;
/** Cuánto está abierto el abanico en la parte `k` del tramo: se abre apenas sale de la mano y se cierra al llegar a los labios. */
const abierto = (k: number): number => Math.min(1, k / 0.3) * Math.min(1, (1 - k) / 0.4);

/** Dónde está la argolla por su camino: el punto de la mesa, la altura, y qué toca o tocó por última vez. */
export interface EnElCamino {
  x: number;
  y: number;
  alto: number;
  /** El paso en el que está apoyada ahora, o null si va por el aire. */
  posada: PasoDelCamino | null;
  /** El último paso que ya tocó, o null. */
  toco: PasoDelCamino | null;
  /** Hacia dónde va, o null si ya llegó al final. */
  va: PasoDelCamino | null;
  /** Cuánto de su tamaño: se achica al entrar en la boca del sapo y crece al salir, así le cabe entre los labios. */
  escala: number;
}

/**
 * Dónde pega la argolla en el sapo del medio: en el hocico, adelante de los ojos, para que apoye plana sin meterse en ellos. Y por dónde
 * se la traga: los labios, no el centro de la cabeza.
 */
export const NARIZ: Point = { x: 0, y: FROG_R * 0.5 };
export const LABIOS: Point = { x: 0, y: FROG_R * 0.55 };
/** La altura del hocico y la de la boca, contra el radio del sapo. */
export const NARIZ_ALTO = 1.16;
export const BOCA_ALTO = 0.7;
/** El tamaño de la argolla entre los labios, y qué parte del salto tarda en achicarse o en crecer. */
const ENTRE_LABIOS = 0.3;
const SE_ACHICA = 0.25;

/** La posición de la argolla en la fracción `f` de su vuelo. `cabeza` es la altura a la que se apoya en una ranita. */
export function enElCamino(camino: readonly PasoDelCamino[], mano: Point, L: Layout, cabeza: number, f: number): EnElCamino {
  const donde = (p: PasoDelCamino): Point & { alto: number } => {
    if (p.en === "cabeza") return { ...(L.holes[p.slot as number] as Point), alto: cabeza };
    return p.en === "sapo" ? { ...NARIZ, alto: NARIZ_ALTO * L.frogR } : { ...LABIOS, alto: BOCA_ALTO * L.frogR };
  };
  let de: Point & { alto: number } = { ...mano, alto: 0 }, desde = 0, toco: PasoDelCamino | null = null;
  for (const p of camino) {
    const a = donde(p);
    if (f < p.u) {
      const k = (f - desde) / Math.max(1e-6, p.u - desde), sale = toco?.en === "boca";
      const chica = Math.max(sale ? 1 - k / SE_ACHICA : 0, p.en === "boca" ? 1 - (1 - k) / SE_ACHICA : 0);
      const b = p.abre ? abierto(k) : 0;
      return {
        x: de.x + (a.x - de.x) * k + b * (p.abre?.x ?? 0), y: de.y + (a.y - de.y) * k, alto: Math.max(0, de.alto + (a.alto - de.alto) * k + 4 * p.salto * k * (1 - k) + b * (p.abre?.alto ?? 0)), posada: null, toco, va: p,
        escala: 1 - (1 - ENTRE_LABIOS) * Math.max(0, chica),
      };
    }
    toco = p;
    if (f < (p.hasta ?? p.u) || p === camino[camino.length - 1]) return { ...a, posada: p, toco, va: null, escala: p.en === "boca" ? ENTRE_LABIOS : 1 };
    de = a;
    desde = p.hasta ?? p.u;
  }
  return { ...de, posada: null, toco, va: null, escala: 1 };
}

/**
 * La toma de la cámara 3D para cada tiro (`sapo-3d.ts`). La cámara no decide nada: es cosmética y solo cambia desde
 * dónde se mira lo que el plan ya puso.
 *
 * - `seguir`: la cámara baja y se acerca a la argolla mientras vuela, desde el lado de la mano, y se aleja al golpe.
 * - `ultima`: el último tiro. La cámara mira al sapo del medio con todas las ranitas en cuadro, sin seguir a la argolla: no dice
 *   nada. Recién cuando cae va de frente a quien se quedó con ella.
 */
export type Toma = "seguir" | "ultima";

/** Duration of a throw's flight, in game seconds. The grand (last winner's) throws are slower. */
export function throwTime(kind: ThrowKind, grand: boolean): number {
  const base = kind === "miss" ? 0.75 : kind === "near" ? 0.9 : 0.85;
  if (!grand) return base;
  return kind === "hit" ? 2.2 : base * 1.25;
}

/** A parabola from `a` to `b` at fraction `f` (0..1); `h` is the apex height above the straight line (y points down). */
export function arcPoint(a: Point, b: Point, f: number, h: number): Point {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f - 4 * h * f * (1 - f) };
}
