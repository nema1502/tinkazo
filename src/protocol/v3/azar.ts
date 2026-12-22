import { bls12_381 } from "@noble/curves/bls12-381.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { resolveAbsences } from "./ausencias";
import type { Published } from "./avisos";
import { CLOSE_GRACE, FLAG_DURABLE_KEY, FLAG_EVERYONE_ROUNDS, FLAG_FIXED_LIST, MAX_LEAD, MAX_OUT, MAX_PLACES, U32_MAX, U64_MAX, reject, type ErrorName, type Rejection } from "./constantes";
import { decodeAddress } from "./direccion";
import { EventV3, type BatchState, type FirstSeal, type Pool, type SealOk } from "./evento";
import { roundTimeOf } from "./ronda";
import { selectEligible } from "./seleccion";

/**
 * Eventos al azar para comparar el contrato v3 con la referencia (docs/protocolo-v3.md §14).
 *
 * Con una semilla da siempre los mismos eventos: el azar sale de su SHA-256, nunca de la hora ni del generador del
 * sistema. Cada evento es una secuencia de llamadas con horas que no retroceden, en el formato de docs/vectors-v3.json,
 * y la referencia dice qué tiene que dar cada una: si pasa o con qué error, lo que devuelve, los avisos campo por campo
 * y el estado que queda. El contrato las corre y compara (`contracts/raffle-v3/src/test_azar.rs`).
 *
 * El camino de siempre es una llamada que vale. A una parte se le ponen fallas a propósito, de a una (para llegar a cada
 * comprobación) o de a varias (para que se note el orden en que se comprueban). Las firmas son de drand, de verdad
 * (docs/firmas-v3.json): las horas de cada evento se acomodan para que sus rondas sean de esas.
 */

export interface Beacon {
  readonly round: bigint;
  /** La firma sin comprimir, 96 bytes en hexadecimal. */
  readonly signature: string;
  readonly randomness: Uint8Array;
}

/** Las firmas de docs/firmas-v3.json, sin comprimir y ordenadas por ronda. No las verifica: eso lo hace cada evento. */
export function readBeacons(raw: { readonly beacons: readonly (readonly (string | number)[])[] }): Beacon[] {
  return raw.beacons.map(([round, signature]) => {
    const compressed = String(signature);
    return {
      round: BigInt(round as number),
      signature: bytesToHex(bls12_381.G1.Point.fromHex(compressed).toBytes(false)),
      randomness: sha256(hexToBytes(compressed)),
    };
  });
}

// ------------------------------------------------------------------ el formato de los casos

interface RawFirst {
  add_count: number;
  add_hash: string;
  retire: number[];
  absent: number[];
  prizes: number;
  alternates: number;
  pool: Pool;
  when: { now: number } | { at: bigint };
  program: string;
  meta: string;
}
interface RawSeal extends RawFirst {
  batch: number;
  by: string;
  time: bigint;
  valid_until: bigint;
  prev_signature: string | null;
}
interface RawOpen {
  organizer: string;
  key: string;
  devices: string[];
  flags: number;
  max_batches: number;
  not_before: bigint;
  ends_at: bigint;
  tail_days: number;
  time: bigint;
  valid_until: bigint;
  meta: string;
  terms: string;
  list_lock: { hash: string; count: number } | null;
  first: RawFirst | null;
}
interface RawDraw {
  batch: number;
  time: bigint;
  signature_uncompressed: string;
}
interface RawClose {
  by: string;
  time: bigint;
  opened_at: bigint;
  batches: number;
  absent: number[];
}
export interface RandomStep {
  open?: RawOpen;
  seal?: RawSeal;
  draw?: RawDraw;
  close?: RawClose;
  expect: Record<string, unknown>;
  /** Los avisos de esta llamada, en orden (§9.3). Una que falla no publica nada. */
  published: readonly Published[];
  /** Lo que cambió en el estado: los campos del evento, y las tandas tocadas por su número. Sin cambios, no va. */
  state?: { event: Record<string, unknown>; batches: Record<string, unknown> };
}
export interface RandomCase {
  name: string;
  steps: RandomStep[];
  final: Record<string, unknown>;
  /** Lecturas de `round_time` y `round_at` (§9.4), con lo que tienen que dar. */
  reads: { round_time: [bigint, bigint][]; round_at: [bigint, bigint][] };
}
/** Cuántas veces salió cada resultado y cada camino. */
export type Tally = Map<string, number>;

/** Un caso en una línea. Un entero mayor que 2^53 − 1 va como texto decimal, como en docs/vectors-v3.json. */
export const caseLine = (c: RandomCase): string =>
  JSON.stringify(c, (_k, v: unknown) => (typeof v === "bigint" ? (v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : v.toString()) : v));

// ------------------------------------------------------------------ el azar

/** Un generador de 32 bits (sfc32) que arranca del SHA-256 de un texto. */
class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d = 1;

  constructor(seed: string) {
    const h = new DataView(sha256(utf8ToBytes(seed)).buffer);
    this.a = h.getUint32(0);
    this.b = h.getUint32(4);
    this.c = h.getUint32(8);
    for (let i = 0; i < 12; i++) this.u32();
  }

  u32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** Un entero de 0 a `n − 1`. */
  below(n: number): number {
    return Math.floor((this.u32() / 0x1_0000_0000) * n);
  }
  int(from: number, to: number): number {
    return from + this.below(to - from + 1);
  }
  chance(p: number): boolean {
    return this.u32() < p * 0x1_0000_0000;
  }
  pick<T>(items: readonly T[]): T {
    return items[this.below(items.length)] as T;
  }
  big(from: bigint, to: bigint): bigint {
    if (to <= from) return from;
    return from + (((BigInt(this.u32()) << 32n) | BigInt(this.u32())) % (to - from + 1n));
  }
  hex(bytes: number): string {
    let out = "";
    while (out.length < 2 * bytes) out += this.u32().toString(16).padStart(8, "0");
    return out.slice(0, 2 * bytes);
  }
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Una dirección cualquiera, de cuenta o de contrato. `decodeAddress` comprueba que quedó bien escrita. */
function randomAddress(rng: Rng): string {
  const bytes = [rng.chance(0.85) ? 6 << 3 : 2 << 3, ...hexToBytes(rng.hex(32))];
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  bytes.push(crc & 0xff, crc >> 8);
  const bits = bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
  let out = "";
  for (let i = 0; i < bits.length; i += 5) out += BASE32.charAt(parseInt(bits.slice(i, i + 5), 2));
  decodeAddress(out);
  return out;
}

const ZERO_HASH = "00".repeat(32);
const LEAD = BigInt(MAX_LEAD);
const GENESIS = roundTimeOf(1n);
/** La última ronda cuya hora entra en u64. */
const LAST_ROUND = (U64_MAX - GENESIS) / 3n + 1n;
const FP = bls12_381.fields.Fp;
/** El número de sala de la primera apertura en las pruebas del contrato. */
const ROOM = 171n;

const max = (...xs: bigint[]): bigint => xs.reduce((a, b) => (a > b ? a : b));
const min = (...xs: bigint[]): bigint => xs.reduce((a, b) => (a < b ? a : b));

const GOOD_META = ["", "", "Noche de sorteos", "a".repeat(160), "ñ".repeat(80), "😀".repeat(40), `${"ñ".repeat(79)}ab`, 'con "comillas"\ny otra línea'];
const BAD_META = ["a".repeat(161), "ñ".repeat(81), `${"ñ".repeat(80)}a`, `${"😀".repeat(40)}!`, "largo ".repeat(200)];

/**
 * Qué clase de evento es: uno de siempre, uno con cerca de 1.024 afuera, una noche de 64 tandas, uno en las primeras
 * rondas de la cadena, uno con las horas en los bordes de sus tipos (sin firmas que graben), una lista de casi 2^32, o
 * uno que en cada momento prueba de a pares las comprobaciones vecinas, para que se note si se da vuelta su orden.
 */
type Profile = "comun" | "llena" | "larga" | "genesis" | "extrema" | "gigante" | "ordenes";

/** Una firma que no vale, y cómo la tiene que rechazar el contrato (§10). */
interface BadSignature {
  readonly kind: string;
  readonly hex: string;
  /** Puede dar el error 8 o cortar la llamada. */
  readonly cut: boolean;
}

/** Una falla puesta a un sello que valía. Devuelve falso si en este momento no se puede poner. */
type SealFault = (a: RawSeal, n: Night) => boolean;

// ------------------------------------------------------------------ un evento

class Night {
  readonly rng: Rng;
  readonly steps: RandomStep[] = [];
  readonly ev = new EventV3();
  readonly o: RawOpen;
  readonly strangers: string[];
  /** La hora de la última llamada: la siguiente nunca es anterior. */
  T: bigint;
  private opened = false;
  /** La hora de la apertura que pasó, que pide el cierre. */
  private openedAt = 0n;
  private readonly profile: Profile;
  private readonly beacons: readonly Beacon[];
  private readonly small: boolean;
  private readonly tally: Tally;
  private readonly selections = new Map<number, readonly number[] | null>();
  /** La última firma mala puesta en un sello. */
  private badPrev: BadSignature | null = null;

  constructor(seed: string, beacons: readonly Beacon[], small: boolean, tally: Tally) {
    this.beacons = beacons;
    this.small = small;
    this.tally = tally;
    const r = (this.rng = new Rng(seed));
    const roll = r.below(1000);
    const upTo = (limits: readonly (readonly [number, Profile])[]): Profile => (limits.find(([limit]) => roll < limit) ?? [0, "comun" as const])[1];
    this.profile = small
      ? upTo([[20, "llena"], [80, "genesis"], [170, "extrema"], [220, "ordenes"]])
      : upTo([[90, "llena"], [115, "larga"], [165, "genesis"], [290, "extrema"], [298, "gigante"], [340, "ordenes"]]);
    this.count(`perfil: ${this.profile}`);
    this.strangers = [randomAddress(r), randomAddress(r)];
    this.T = this.start();
    this.o = this.draft();
  }

  count(name: string): void {
    this.tally.set(name, (this.tally.get(name) ?? 0) + 1);
  }

  private start(): bigint {
    const r = this.rng;
    if (this.profile === "extrema") {
      const base = r.pick([U64_MAX, U64_MAX - LEAD, LAST_ROUND, 1n << 53n, 1n << 63n, 1n << 32n, GENESIS, GENESIS, 600n, 0n]);
      const near = r.big(0n, r.pick([3n, 700n, 5_000n, LEAD]));
      if (base + near <= U64_MAX && r.chance(0.5)) return base + near;
      return base > near ? base - near : 0n;
    }
    const early = this.beacons.findIndex((b) => b.round > 1_000_000n);
    const at = this.profile === "genesis" ? r.below(early) : this.profile === "larga" ? early : early + r.below(Math.floor((this.beacons.length - early) / (this.profile === "ordenes" ? 2 : 1)));
    const born = roundTimeOf((this.beacons[at] as Beacon).round);
    return born - r.big(30n, r.pick([40n, 700n, 50_000n]));
  }

  private length(): bigint {
    const r = this.rng;
    if (this.profile === "larga") return LEAD;
    return r.pick([43_200n, 43_200n, LEAD, LEAD, 3n * 86_400n, r.big(0n, 4_000n), r.big(0n, LEAD)]);
  }

  private draft(): RawOpen {
    const r = this.rng;
    const flags = (r.chance(0.15) ? FLAG_FIXED_LIST : 0) | (r.chance(0.2) ? FLAG_DURABLE_KEY : 0) | (r.chance(0.5) ? FLAG_EVERYONE_ROUNDS : 0);
    const ends_at = min(U64_MAX, this.T + this.length());
    return {
      organizer: randomAddress(r),
      key: r.hex(32),
      devices: Array.from({ length: r.pick([0, 0, 1, 2, 5]) }, () => randomAddress(r)),
      flags,
      max_batches: this.profile === "larga" ? r.pick([0, 64, 64, 63]) : r.pick([0, 0, 0, 64, 1, 2, 3, r.int(1, 64)]),
      not_before: r.chance(0.6) ? 0n : r.chance(0.3) ? this.T : r.big(this.T, min(ends_at, this.T + 1_000n)),
      ends_at,
      tail_days: r.pick([1, 7, 30, r.int(1, 30)]),
      time: this.T,
      valid_until: this.deadline(this.T),
      meta: r.pick(GOOD_META),
      terms: r.chance(0.5) ? ZERO_HASH : r.hex(32),
      list_lock: r.chance(0.2) ? { hash: r.hex(32), count: this.listSize() } : null,
      first: null,
    };
  }

  /** Una hora límite que vale para `time`, también en los dos bordes. */
  deadline(time: bigint): bigint {
    return max(1n, min(U64_MAX, time + this.rng.pick([0n, 1n, 240n, 599n, 600n, BigInt(this.rng.int(0, 600))])));
  }

  private listSize(): number {
    const r = this.rng;
    if (this.profile === "gigante") return U32_MAX - r.below(400);
    // Cerca de 1.024 líneas se juntan dos topes: el de los que quedan afuera y el de los que pueden salir.
    if (this.profile === "llena") return r.chance(0.4) ? r.int(1_000, 1_330) : r.int(1_331, 5_000);
    if (this.profile === "larga") return r.int(300, 5_000);
    // Con pocas líneas falla la cuenta de los que quedan, y con más de 1.024, el tope de los de afuera.
    if (this.profile === "ordenes") return r.chance(0.4) ? r.int(20, 60) : r.int(1_030, 1_330);
    if (this.profile === "extrema" && r.chance(0.3)) return r.pick([2, U32_MAX, U32_MAX - 1, 1 << 30]);
    if (this.small) return r.chance(0.3) ? r.int(2, 8) : r.int(9, 60);
    return r.chance(0.25) ? r.int(2, 12) : r.chance(0.6) ? r.int(13, 300) : r.int(301, 5_000);
  }

  // ---------------------------------------------------------------- lo que ya pasó

  get last(): BatchState | null {
    return this.ev.batches[this.ev.batches.length - 1] ?? null;
  }
  private beaconOf(b: BatchState): Beacon | undefined {
    return this.beacons.find((x) => x.round === b.round);
  }
  /** Lo que eligió una tanda, o lo que va a elegir con su firma. Sin firma conocida, nada. */
  private selectedOf(b: BatchState): readonly number[] | null {
    if (b.selected) return b.selected;
    const known = this.selections.get(b.batch);
    if (known !== undefined) return known;
    const beacon = this.beaconOf(b);
    const got = beacon ? selectEligible(beacon.randomness, b.commitment, b.count, b.out, b.prizes + b.alternates).selected : null;
    this.selections.set(b.batch, got);
    return got;
  }
  /** `W` como lo guarda el contrato: sin los lugares de la última tanda. */
  private wonBefore(): Set<number> {
    const won = new Set<number>();
    for (const b of this.ev.results()) if (b.batch < this.ev.batches.length) for (const x of b.used) won.add(x);
    return won;
  }
  retired(): Set<number> {
    return new Set(this.ev.summary().retired);
  }
  /** Quiénes quedarían afuera con las declaraciones de un sello, si valen: `Re`, y `W ∪ Re`. */
  outAfter(a: RawSeal): { retired: Set<number>; all: Set<number> } {
    const all = this.wonBefore();
    const prev = this.last;
    if (prev) {
      const consumed = resolveAbsences(prev.prizes, prev.alternates, a.absent)?.consumed ?? 0;
      for (const x of (this.selectedOf(prev) ?? []).slice(0, prev.prizes + consumed)) all.add(x);
    }
    const retired = new Set([...this.retired(), ...a.retire]);
    for (const x of retired) all.add(x);
    return { retired, all };
  }
  countAfter(a: RawSeal): number {
    return (this.last?.count ?? 0) + a.add_count;
  }
  private operator(): string {
    return this.rng.chance(0.6) ? this.o.organizer : this.rng.pick([this.o.organizer, ...this.o.devices]);
  }

  // ---------------------------------------------------------------- una llamada que vale

  /** Una hora desde `from`, y una ronda para ella: de las que tienen firma, salvo en los eventos de horas extremas. */
  private slot(from: bigint): { time: bigint; when: RawSeal["when"] } | null {
    const r = this.rng;
    if (this.profile === "extrema" || r.chance(0.015)) {
      const time = min(U64_MAX, from + BigInt(r.pick([0, 0, 1, 2, r.below(600)])));
      if (r.chance(0.6)) return { time, when: { now: r.pick([30, 31, 32, 600, r.int(30, 600)]) } };
      const born = time + r.pick([30n, 31n, 33n, LEAD, LEAD - 2n, r.big(30n, LEAD)]);
      return { time, when: { at: max(1n, (born - GENESIS + 2n) / 3n + 1n) } };
    }
    let i = this.beacons.findIndex((b) => roundTimeOf(b.round) >= from + 30n);
    if (i < 0) return null;
    if (this.profile !== "larga" && r.chance(0.25)) i += r.below(5);
    const beacon = this.beacons[i];
    if (!beacon) return null;
    const born = roundTimeOf(beacon.round);
    if (r.chance(0.3)) {
      const low = max(from, born - LEAD);
      const high = born - 30n;
      const until = this.o.ends_at >= low ? min(high, this.o.ends_at) : high;
      return { time: r.pick([low, high, until, r.big(low, until)]), when: { at: beacon.round } };
    }
    const room = Number(min(600n, born - from));
    const now = r.chance(0.6) ? 30 : r.chance(0.3) ? room : r.int(30, room);
    return { time: max(from, born - BigInt(now + r.below(3))), when: { now } };
  }

  /** Líneas distintas de una lista de `n`, sin las de `not`. */
  lines(n: number, howMany: number, not: ReadonlySet<number>): number[] {
    const got = new Set<number>();
    for (let tries = 0; got.size < howMany && tries < 20 * howMany + 40; tries++) {
      const x = this.rng.below(n);
      if (!not.has(x)) got.add(x);
    }
    return [...got];
  }

  /** Ausencias que valen de la tanda `b`, en un orden cualquiera. */
  private absences(b: BatchState): number[] {
    const r = this.rng;
    const absent: number[] = [];
    if (r.chance(0.4)) return absent;
    const places = b.prizes + b.alternates;
    const howMany = r.chance(0.15) ? places : r.int(1, Math.min(places, 6));
    for (let i = 0; i < howMany; i++) {
      const present = (resolveAbsences(b.prizes, b.alternates, absent)?.owners ?? []).filter((x): x is number => x !== null);
      if (present.length === 0) break;
      absent.push(r.chance(0.4) ? Math.max(...present) : r.pick(present));
    }
    return absent;
  }

  /** El sello que sigue, hecho para valer. Nada si la tanda anterior quedó sin número o no quedan rondas con firma. */
  private plan(): RawSeal | null {
    const r = this.rng;
    const prev = this.last;
    let from = max(this.T, this.o.not_before);
    if (prev) from = max(from, roundTimeOf(prev.round));
    if (prev && !this.selectedOf(prev) && this.profile !== "extrema") return null;
    const slot = from > U64_MAX ? { time: this.T, when: { now: 30 } } : this.slot(from);
    if (!slot) return null;
    const a: RawSeal = {
      batch: (prev?.batch ?? 0) + 1,
      by: this.operator(),
      time: slot.time,
      valid_until: this.deadline(slot.time),
      add_count: 0,
      add_hash: ZERO_HASH,
      retire: [],
      absent: [],
      prizes: 1,
      alternates: 0,
      pool: (this.o.flags & FLAG_EVERYONE_ROUNDS) !== 0 && r.chance(0.4) ? "everyone" : "remaining",
      when: slot.when,
      program: r.hex(32),
      meta: r.pick(GOOD_META),
      prev_signature: null,
    };
    if (!prev) {
      a.add_count = this.o.list_lock?.count ?? this.listSize();
      a.add_hash = this.o.list_lock?.hash ?? r.hex(32);
    } else {
      if (prev.selected === null) a.prev_signature = this.beaconOf(prev)?.signature ?? null;
      // Una firma que sobra no se mira: puede ser cualquier cosa.
      else if (r.chance(0.15)) a.prev_signature = this.badSignature(prev, false).hex;
      if ((this.o.flags & FLAG_FIXED_LIST) === 0 && r.chance(0.4)) {
        const more = this.profile === "larga" ? r.int(1, 4) : this.small ? r.int(1, 12) : r.pick([1, 2, r.int(1, 40), r.int(1, 1_500)]);
        // En una lista enorme, a veces se llega justo a la última línea que entra en u32.
        a.add_count = prev.count + 1_500 > U32_MAX ? r.pick([U32_MAX - prev.count, r.below(U32_MAX - prev.count + 1)]) : more;
        if (a.add_count > 0) a.add_hash = r.hex(32);
      }
      a.absent = this.absences(prev);
      const n = this.countAfter(a);
      if (r.chance(this.profile === "llena" ? 0.8 : 0.4)) {
        const many = this.profile === "llena" ? r.int(1, 500) : r.int(1, Math.max(1, Math.min(20, Math.floor(n / 8))));
        a.retire = this.lines(n, many, this.retired());
      }
    }
    const out = this.outAfter(a);
    const eligible = this.countAfter(a) - (a.pool === "everyone" ? out.retired : out.all).size;
    const most = Math.max(1, Math.min(MAX_PLACES, MAX_OUT - out.all.size, eligible));
    const cap = this.small ? Math.min(most, 25) : most;
    const roll = r.below(100);
    const places = this.profile === "llena" || (roll >= 75 && roll < 85) ? r.int(1, cap) : roll < 55 ? r.int(1, Math.min(cap, 5)) : roll < 75 ? r.int(1, Math.min(cap, 25)) : roll < 92 ? cap : 1;
    a.prizes = r.chance(0.35) ? places : r.int(1, places);
    a.alternates = places - a.prizes;
    return a;
  }

  /** Un sello cuando no hay cómo seguir: la anterior quedó sin número. */
  private stuck(): RawSeal {
    const r = this.rng;
    const prev = this.last;
    const time = min(U64_MAX, max(this.T, r.chance(0.6) && prev ? roundTimeOf(prev.round) : 0n));
    return {
      batch: (prev?.batch ?? 0) + 1,
      by: this.operator(),
      time,
      valid_until: this.deadline(time),
      add_count: prev ? 0 : 5,
      add_hash: ZERO_HASH,
      retire: [],
      absent: [],
      prizes: 1,
      alternates: 0,
      pool: "remaining",
      when: { now: 30 },
      program: r.hex(32),
      meta: "",
      prev_signature: null,
    };
  }

  // ---------------------------------------------------------------- las firmas que no valen

  private badSignature(b: BatchState | null, withShort: boolean): BadSignature {
    const r = this.rng;
    const good = hexToBytes((b && this.beaconOf(b)?.signature) || r.pick(this.beacons).signature);
    const at = (n: bigint): string => n.toString(16).padStart(96, "0");
    const x = BigInt(`0x${bytesToHex(good.subarray(0, 48))}`);
    const y = BigInt(`0x${bytesToHex(good.subarray(48))}`);
    const kinds = ["otra ronda", "negada", "y más p", "x más p", "una bandera", "ceros", "fuera de la curva", "fuera del subgrupo", "el generador", "al azar"];
    const kind = r.pick(withShort ? [...kinds, "corta"] : kinds);
    const bad = (hex: string, cut = false): BadSignature => ({ kind, hex, cut });
    switch (kind) {
      case "negada":
        return bad(at(x) + at(FP.ORDER - y));
      case "y más p":
        return bad(at(x) + at(y + FP.ORDER));
      case "x más p":
        return bad(at(x + FP.ORDER) + at(y));
      case "una bandera": {
        const flagged = Uint8Array.from(good);
        flagged[0] = (flagged[0] as number) | r.pick([0x80, 0x40, 0x20, 0xe0]);
        return bad(bytesToHex(flagged));
      }
      case "ceros":
        return bad("00".repeat(96), true);
      case "fuera de la curva":
        return bad(at(x) + at(y === 1n ? 2n : y - 1n), true);
      case "fuera del subgrupo":
        return bad(this.outOfSubgroup(at), true);
      case "el generador":
        return bad(bytesToHex(bls12_381.G1.Point.BASE.toBytes(false)));
      case "al azar":
        // Con el primer byte en cero, `x` e `y` siempre son menores que `p`.
        return bad(`00${r.hex(47)}00${r.hex(47)}`, true);
      case "corta":
        return bad(bytesToHex(good.subarray(0, r.pick([0, 48, 95]))), true);
      default:
        return bad(r.pick(this.beacons.filter((other) => other.round !== b?.round)).signature);
    }
  }

  /** Un punto de la curva cualquiera: casi ninguno está en el subgrupo. */
  private outOfSubgroup(at: (n: bigint) => string): string {
    for (;;) {
      const x = BigInt(`0x${this.rng.hex(48)}`) % FP.ORDER;
      try {
        return at(x) + at(FP.sqrt(FP.add(FP.mul(FP.sqr(x), x), 4n)));
      } catch {
        // Ese `x` no tiene un punto en la curva: se prueba con otro.
      }
    }
  }

  // ---------------------------------------------------------------- hacer la llamada y anotar lo que dio

  private record(call: Omit<RandomStep, "expect" | "published" | "state">, got: { ok: true } | Rejection, extra: Record<string, unknown>, mark: number, cut: boolean): boolean {
    const kind = Object.keys(call)[0] as string;
    this.count(`${kind}: ${got.ok ? "pasa" : cut ? "rechazada (§10)" : got.error}`);
    if (!got.ok) {
      this.steps.push({ ...call, expect: cut ? { rejected: true } : { error: got.error, code: got.code }, published: [] });
      return false;
    }
    const published = this.ev.published.slice(mark);
    const touched: Record<string, unknown> = {};
    for (const p of published) if (p.name === "sealed" || p.name === "drawn") touched[p.topics.batch] = this.batchState(p.topics.batch);
    this.steps.push({ ...call, expect: { ok: true, ...extra }, published, state: { event: this.eventState(published), batches: touched } });
    this.checkInvariants();
    return true;
  }

  /** Una tanda como la da `get_batch`. */
  private batchState(batch: number): Record<string, unknown> {
    const b = this.ev.batches[batch - 1] as BatchState;
    const drawn = this.ev.published.find((p) => p.name === "drawn" && p.topics.batch === batch);
    return {
      round: b.round,
      count: b.count,
      commitment: bytesToHex(b.commitment),
      prizes: b.prizes,
      alternates: b.alternates,
      pool: b.pool,
      randomness: drawn?.name === "drawn" ? drawn.data.randomness : null,
      selected: b.selected,
    };
  }

  /** El evento como lo da `get_event`: entero al abrir, y después lo que puede cambiar. */
  private eventState(published: readonly Published[]): Record<string, unknown> {
    const sorted = (s: Set<number>): number[] => [...s].sort((x, y) => x - y);
    const last = this.last;
    const now = {
      closed: this.ev.isClosed,
      batches: this.ev.batches.length,
      count: last?.count ?? 0,
      commitment: last ? bytesToHex(last.commitment) : ZERO_HASH,
      won: sorted(this.wonBefore()),
      retired: sorted(this.retired()),
    };
    const opened = published.find((p) => p.name === "opened");
    if (opened?.name !== "opened") return now;
    const { valid_until: _notStored, ...stored } = opened.data;
    return { organizer: opened.topics.organizer, key: this.o.key, room: opened.topics.room, ...stored, ...now };
  }

  /** Lo que tiene que valer siempre, y que no sale de la cuenta de la referencia. */
  private checkInvariants(): void {
    const last = this.last;
    if (!last) return;
    const before = this.ev.batches[this.ev.batches.length - 2];
    const must = (ok: boolean, what: string): void => {
      if (!ok) throw new Error(`la referencia no cumple que ${what}`);
    };
    must(!before || (last.round > before.round && last.count >= before.count), "las rondas crecen y la lista no baja");
    must(last.out.length + last.prizes + last.alternates <= MAX_OUT, "los de afuera más los lugares no pasan de 1.024");
    if (!last.selected) return;
    const out = new Set(last.out);
    must(new Set(last.selected).size === last.prizes + last.alternates, "los elegidos son distintos");
    must(last.selected.every((x) => x < last.count && !out.has(x)), "nadie de afuera sale");
    const won = this.wonBefore();
    must(last.pool === "everyone" || !last.selected.some((x) => won.has(x)), "quien ganó no vuelve a salir");
    const retired = this.retired();
    must(!last.selected.some((x) => retired.has(x)), "quien se retiró no sale");
  }

  private readonly sealFields = (s: SealOk): Record<string, unknown> => ({ round: s.round, count: s.count, commitment: s.commitment, out: s.out, eligible: s.eligible });

  private readonly toFirst = (f: RawFirst): FirstSeal => ({
    addCount: f.add_count,
    addHash: f.add_hash,
    retire: f.retire,
    absent: f.absent,
    prizes: f.prizes,
    alternates: f.alternates,
    pool: f.pool,
    when: f.when,
    program: f.program,
    meta: f.meta,
  });

  private open(o: RawOpen): boolean {
    this.T = max(this.T, o.time);
    const mark = this.ev.published.length;
    const got = this.ev.open({
      organizer: o.organizer,
      key: o.key,
      devices: o.devices,
      flags: o.flags,
      maxBatches: o.max_batches,
      notBefore: o.not_before,
      endsAt: o.ends_at,
      tailDays: o.tail_days,
      time: o.time,
      validUntil: o.valid_until,
      meta: o.meta,
      terms: o.terms,
      listLock: o.list_lock,
      first: o.first ? this.toFirst(o.first) : null,
      room: ROOM,
    });
    const ok = this.record({ open: o }, got, got.ok && got.first ? { first: this.sealFields(got.first) } : {}, mark, false);
    if (ok && o.first) this.count("camino: la tanda 1 dentro de la apertura");
    this.opened ||= ok;
    if (got.ok) this.openedAt = got.openedAt;
    return ok;
  }

  private seal(a: RawSeal): boolean {
    this.T = max(this.T, a.time);
    const mark = this.ev.published.length;
    const prevPending = this.last !== null && this.last.selected === null;
    const got = this.ev.seal({
      ...this.toFirst(a),
      batch: a.batch,
      by: a.by,
      time: a.time,
      validUntil: a.valid_until,
      prevSignature: a.prev_signature ? hexToBytes(a.prev_signature) : null,
    });
    const bad = this.badPrev !== null && a.prev_signature === this.badPrev.hex ? this.badPrev : null;
    const cut = !got.ok && got.error === "InvalidSignature" && bad?.cut === true;
    if (!got.ok && got.error === "InvalidSignature" && bad) this.count(`firma mala en un sello: ${bad.kind}`);
    const ok = this.record({ seal: a }, got, got.ok ? this.sealFields(got) : {}, mark, cut);
    if (got.ok) this.countSeal(a, got, prevPending);
    return ok;
  }

  private countSeal(a: RawSeal, got: SealOk, prevPending: boolean): void {
    const places = a.prizes + a.alternates;
    const won = this.wonBefore();
    const all = new Set([...won, ...this.retired()]);
    const prev = this.ev.batches[this.ev.batches.length - 2];
    const lead = roundTimeOf(got.round) - a.time;
    const facts: readonly (readonly [string, boolean])[] = [
      ["el sello graba la anterior", prevPending],
      ["otra vuelta con todos", a.pool === "everyone" && a.batch > 1],
      ["1.024 afuera justos", all.size + places === MAX_OUT],
      ["tantos que pueden salir como lugares", got.eligible === places],
      ["quedan 2 justos", got.eligible === 2],
      ["un premio queda sin dueño", prev?.owners?.includes(null) ?? false],
      ["se llama a un suplente", (prev?.consumed ?? 0) > 0],
      ["la tanda 64", a.batch === 64],
      ["300 lugares", places === MAX_PLACES],
      ["ronda escrita", "at" in a.when],
      ["ronda escrita a 30 segundos justos", "at" in a.when && lead === 30n],
      ["ronda escrita a 45 días justos", "at" in a.when && lead === LEAD],
      ["sella en el último segundo del plazo", a.time === this.o.ends_at],
      ["sella cuando nace el número anterior", prev !== undefined && a.time === roundTimeOf(prev.round)],
      ["la hora límite es la del bloque", a.valid_until === a.time],
      ["la hora límite a 600 segundos justos", a.valid_until - a.time === 600n],
      ["una lista de 2^32 - 1", got.count === U32_MAX],
      ["se retira alguien que ganó", a.retire.some((x) => won.has(x))],
    ];
    for (const [name, yes] of facts) if (yes) this.count(`camino: ${name}`);
  }

  private draw(batch: number, time: bigint, signature: string, cut = false, short = false): boolean {
    this.T = max(this.T, time);
    const mark = this.ev.published.length;
    // Una firma de otro largo no llega al contrato: la red corta la llamada antes de cualquier comprobación (§10).
    const got = short ? reject("InvalidSignature") : this.ev.draw({ batch, time, signature: hexToBytes(signature) });
    const ok = this.record(
      { draw: { batch, time, signature_uncompressed: signature } },
      got,
      got.ok ? { positions: got.positions, selected: got.selected } : {},
      mark,
      short || (cut && !got.ok && got.error === "InvalidSignature"),
    );
    if (ok && this.ev.isClosed) this.count("camino: se graba después del cierre");
    return ok;
  }

  private close(call: Omit<RawClose, "opened_at"> & { readonly opened_at?: bigint }): boolean {
    const c: RawClose = { opened_at: this.openedAt, ...call };
    this.T = max(this.T, c.time);
    const mark = this.ev.published.length;
    const got = this.ev.close({ by: c.by, time: c.time, openedAt: c.opened_at, batches: c.batches, absent: c.absent });
    const ok = this.record({ close: c }, got, {}, mark, false);
    if (ok && this.strangers.includes(c.by)) this.count("camino: cierra una cuenta ajena");
    if (ok && c.absent.length > 0) this.count("camino: el cierre declara ausencias");
    if (ok && c.batches === 0) this.count("camino: se cancela sin tandas");
    if (ok && this.last !== null && this.last.selected === null) this.count("camino: se cierra con la última sin grabar");
    return ok;
  }

  // ---------------------------------------------------------------- las llamadas con fallas

  private countFault(call: string, applied: readonly string[], step: RandomStep | undefined): void {
    if (applied.length === 1 && step && step.expect.ok !== true) this.count(`falla en ${call}: ${String(applied[0])}`);
    if (applied.length > 1) this.count(`varias fallas en ${call}`);
  }

  private addFaults(a: RawSeal): string[] {
    const r = this.rng;
    const howMany = r.chance(0.5) ? 1 : r.chance(0.75) ? 2 : r.int(3, 6);
    const applied: string[] = [];
    const names = Object.keys(SEAL_FAULTS);
    for (let tries = 0; applied.length < howMany && tries < 60; tries++) {
      const name = r.pick(names);
      // Pasado el plazo no queda más noche: pocas veces, y al final.
      if (name === AFTER_DEADLINE && !r.chance(0.15)) continue;
      if (!applied.includes(name) && (SEAL_FAULTS[name] as SealFault)(a, this)) applied.push(name);
    }
    return applied;
  }

  /**
   * De a pares, las fallas de comprobaciones vecinas de la tabla del sello que en este momento se pueden poner juntas: gana
   * la primera, así que si el contrato las mira en otro orden da otro error. Las que cambian la hora van solo si se piden,
   * porque la hora no vuelve atrás.
   */
  private sealOrders(timed?: string): void {
    const r = this.rng;
    const base = this.plan() ?? this.stuck();
    const names = Object.keys(SEAL_FAULTS).filter((name) => (TIMED.includes(name) ? name === timed : (SEAL_FAULTS[name] as SealFault)({ ...base }, this)));
    const steps = [...new Set(names.map(stepOf))].sort((x, y) => x - y);
    steps.forEach((first, i) => {
      if (this.ev.isClosed && first > 2) return;
      for (const second of steps.slice(i + 1, i + 3)) {
        // La hora límite no puede faltar y estar lejos a la vez.
        if (first === 6 && second === 7) continue;
        const pair = [first, second].map((x) => r.pick(names.filter((name) => stepOf(name) === x)));
        if (timed !== undefined && !pair.includes(timed)) continue;
        const a = this.plan() ?? this.stuck();
        // Primero la que cambia la hora: arrastra la hora límite.
        if (timed !== undefined) pair.sort((x, y) => Number(y === timed) - Number(x === timed));
        const applied = pair.filter((name) => (SEAL_FAULTS[name] as SealFault)(a, this));
        const at = this.steps.length;
        this.seal(a);
        // Cuenta si el error que salió es el de la primera de las dos.
        if (applied.length === 2 && (ERROR_OF_STEP[first] ?? []).includes(this.steps[at]?.expect.error as ErrorName)) this.count(`orden del sello: ${first} y ${second}`);
      }
    });
  }

  private faultySeal(): void {
    const a = this.plan() ?? this.stuck();
    const applied = this.addFaults(a);
    const at = this.steps.length;
    this.seal(a);
    this.countFault("un sello", applied, this.steps[at]);
  }

  putBadPrevSignature(a: RawSeal): boolean {
    const prev = this.last;
    if (!prev || prev.selected !== null) return false;
    const bad = this.badSignature(prev, false);
    a.prev_signature = bad.hex;
    this.badPrev = bad;
    return true;
  }

  private faultyDraw(): void {
    const r = this.rng;
    const last = this.last;
    const n = this.ev.batches.length;
    const roll = r.below(10);
    if (!last || roll < 2) {
      this.draw(r.pick([0, n + 1, n + 2, U32_MAX]), this.T, r.pick(this.beacons).signature);
      return;
    }
    if (roll < 4 && n > 1) {
      this.draw(r.int(1, n - 1), this.T, r.pick(this.beacons).signature);
      return;
    }
    const born = roundTimeOf(last.round);
    if (roll < 7 && this.T < born) {
      const good = this.beaconOf(last)?.signature ?? r.pick(this.beacons).signature;
      const early = r.chance(0.6) ? null : this.badSignature(last, false);
      this.draw(n, min(U64_MAX, r.pick([this.T, born - 1n])), early?.hex ?? good, early?.cut);
      return;
    }
    if (born > U64_MAX) return;
    const bad = this.badSignature(last, true);
    if (last.selected === null) this.count(`firma mala al grabar: ${bad.kind}`);
    this.draw(n, max(this.T, born), bad.hex, bad.cut, bad.kind === "corta");
  }

  private faultyClose(chosen?: readonly CloseFault[]): void {
    const r = this.rng;
    const last = this.last;
    const n = this.ev.batches.length;
    const c: RawClose = { by: this.operator(), time: this.T, opened_at: this.openedAt, batches: n, absent: [] };
    const faults: Record<CloseFault, () => boolean> = {
      "otra apertura": () => {
        const other = r.pick([0n, max(1n, this.openedAt) - 1n, min(U64_MAX, this.openedAt + 1n), this.T].filter((t) => t !== this.openedAt));
        c.opened_at = other;
        return true;
      },
      "cuenta ajena": () => {
        c.by = r.pick(this.strangers);
        return true;
      },
      "otra cantidad de tandas": () => {
        c.batches = r.pick([n + 1, n === 0 ? 7 : n - 1, U32_MAX]);
        return true;
      },
      "ausencias que no valen": () => {
        c.absent = last ? this.badAbsences(last) : [0];
        return true;
      },
      "ausencias antes de tiempo": () => {
        if (!last || last.selected !== null) return false;
        c.absent = [0];
        return true;
      },
    };
    const names = Object.keys(faults) as CloseFault[];
    const applied: CloseFault[] = [];
    if (chosen) for (const name of chosen) if (faults[name]()) applied.push(name);
    const howMany = r.chance(0.6) ? 1 : 2;
    for (let tries = 0; !chosen && applied.length < howMany && tries < 20; tries++) {
      const name = r.pick(names);
      if (!applied.includes(name) && faults[name]()) applied.push(name);
    }
    const at = this.steps.length;
    this.close(c);
    this.countFault("un cierre", applied, this.steps[at]);
  }

  /** Las comprobaciones vecinas del cierre, de a pares. Todas fallan, así que el evento sigue abierto. */
  private closeOrders(): void {
    const last = this.last;
    this.faultyClose(["otra apertura", "cuenta ajena"]);
    this.faultyClose(["cuenta ajena", "otra cantidad de tandas"]);
    this.faultyClose(["otra cantidad de tandas", "ausencias que no valen"]);
    if (last && last.selected === null) this.faultyClose(["ausencias antes de tiempo"]);
    if (last) this.faultyClose(["ausencias que no valen"]);
  }

  badAbsences(b: BatchState): number[] {
    const r = this.rng;
    const places = b.prizes + b.alternates;
    const good = this.absences(b);
    const next = b.prizes + (resolveAbsences(b.prizes, b.alternates, good)?.consumed ?? 0);
    const options: number[][] = [[...good, places], [...good, U32_MAX], [...good, 0, 0], Array.from({ length: r.int(1, 8) }, () => r.below(places + 1))];
    // Un suplente que todavía no se llamó, y alguien que ya se declaró.
    if (next < places) options.push([...good, next], [...good, places - 1]);
    if (good.length > 0) options.push([...good, r.pick(good)]);
    return r.pick(options);
  }

  /** Una apertura con fallas. Devuelve si igual abrió: una falla a veces deja justo un valor que entra. */
  private tryOpen(chosen?: readonly string[]): boolean {
    const r = this.rng;
    const o: RawOpen = { ...this.o, devices: [...this.o.devices], time: this.T, valid_until: this.deadline(this.T), first: null };
    const applied: string[] = [];
    if (!chosen && r.chance(0.35)) {
      const a = this.plan() ?? this.stuck();
      applied.push(...this.addFaults(a).map((name) => `la tanda 1, ${name}`));
      o.time = a.time;
      o.valid_until = a.valid_until;
      o.first = this.asFirst(a);
    }
    const T = o.time;
    const faults: Record<string, () => void> = {
      "sin hora límite (2)": () => (o.valid_until = 0n),
      "hora límite pasada (2)": () => (o.valid_until = T > 0n ? T - 1n : 0n),
      "hora límite lejos (3)": () => (o.valid_until = min(U64_MAX, r.pick([T + 601n, U64_MAX]))),
      "seis aparatos (4)": () => (o.devices = Array.from({ length: 6 }, () => randomAddress(r))),
      "aparato repetido (4)": () => {
        const d = o.devices[0] ?? randomAddress(r);
        o.devices = [d, ...o.devices.slice(1, 4), d];
      },
      "la organizadora como aparato (4)": () => (o.devices = [...o.devices.slice(0, 4), o.organizer]),
      "bandera desconocida (5)": () => (o.flags = r.pick([8, 15, 1 << 30, U32_MAX, U32_MAX - 7])),
      "tope de tandas (6)": () => (o.max_batches = r.pick([65, U32_MAX])),
      "días de vida (7)": () => (o.tail_days = r.pick([0, 31, U32_MAX])),
      "plazo pasado (8)": () => {
        o.ends_at = T > 0n ? T - 1n : 0n;
        o.not_before = 0n;
      },
      "plazo lejos (8)": () => (o.ends_at = min(U64_MAX, r.pick([T + LEAD + 1n, U64_MAX]))),
      "ventana al revés (8)": () => (o.not_before = min(U64_MAX, o.ends_at + 1n)),
      "texto largo (9)": () => (o.meta = r.pick(BAD_META)),
      "lista anunciada de menos de 2 (10)": () => (o.list_lock = { hash: r.hex(32), count: r.below(2) }),
    };
    const names = Object.keys(faults);
    const howMany = applied.length > 0 && r.chance(0.6) ? applied.length : applied.length + (r.chance(0.6) ? 1 : r.int(2, 3));
    for (const name of chosen ?? []) {
      (faults[name] as () => void)();
      applied.push(name);
    }
    while (!chosen && applied.length < howMany) {
      const name = r.pick(names);
      if (applied.includes(name)) continue;
      (faults[name] as () => void)();
      applied.push(name);
    }
    // Otra apertura del mismo evento: con la bandera durable cambiada sería otro número (§5.1).
    if (this.opened) o.flags = ((o.flags & ~FLAG_DURABLE_KEY) | (this.o.flags & FLAG_DURABLE_KEY)) >>> 0;
    const at = this.steps.length;
    const already = this.opened;
    const ok = this.open(o);
    if (!already) this.countFault("una apertura", applied, this.steps[at]);
    if (ok) Object.assign(this.o, o);
    return ok;
  }

  private asFirst(a: RawSeal): RawFirst {
    const { batch: _batch, by: _by, time: _time, valid_until: _until, prev_signature: _signature, ...first } = a;
    return first;
  }

  // ---------------------------------------------------------------- la noche entera

  private noise(howMany: number): void {
    const r = this.rng;
    for (let i = 0; i < howMany; i++) {
      const roll = r.below(100);
      if (roll < 62) this.faultySeal();
      else if (roll < 80) this.faultyDraw();
      else if (roll < 96) this.faultyClose();
      else if (this.opened) this.tryOpen();
    }
  }

  /** Las comprobaciones vecinas de la apertura que dan errores distintos, de a pares. */
  private openOrders(): void {
    this.tryOpen(["sin hora límite (2)", "seis aparatos (4)"]);
    this.tryOpen(["ventana al revés (8)", "texto largo (9)"]);
    this.tryOpen(["texto largo (9)", "lista anunciada de menos de 2 (10)"]);
  }

  /** Un evento corto que en cada momento prueba de a pares las comprobaciones vecinas. */
  private runOrders(): void {
    const r = this.rng;
    this.openOrders();
    const o = this.o;
    o.max_batches = r.int(2, 3);
    o.not_before = this.T + 50n;
    o.ends_at = this.T + LEAD;
    // Con un plazo que termina entre el sello de la tanda 1 y su número, o con lugar para todas.
    const tight = r.chance(0.3) ? this.plan() : null;
    if (tight) o.ends_at = tight.time + BigInt(r.below(20));
    this.open({ ...o, time: this.T, valid_until: this.deadline(this.T) });
    this.sealOrders(BEFORE_WINDOW);
    if (tight) {
      this.seal(tight);
      this.closeByStranger(this.last, o.ends_at);
      return;
    }
    this.sealOrders();
    for (let i = 0; i < o.max_batches; i++) {
      const a = this.plan();
      if (!a || !this.seal(a)) break;
      this.closeOrders();
      if (r.chance(0.5)) this.sealOrders(PENDING);
      const last = this.last;
      if (last && this.T < roundTimeOf(last.round)) this.faultyDraw();
      if (last) this.T = max(this.T, roundTimeOf(last.round));
      this.closeOrders();
      if (r.chance(0.4)) this.drawIt();
      if (!this.small || i === 0 || i === o.max_batches - 1) this.sealOrders();
    }
    this.sealOrders(AFTER_DEADLINE);
    this.closeDown();
    if (!this.ev.isClosed) return;
    this.faultyClose(["cuenta ajena"]);
    this.sealOrders();
  }

  private openUp(): void {
    const r = this.rng;
    if (r.chance(0.08)) this.noise(1);
    if (r.chance(0.35)) for (let i = r.int(1, 3); i > 0 && !this.opened; i--) this.tryOpen();
    if (this.opened) return;
    const o = this.o;
    o.time = this.T;
    o.valid_until = this.deadline(this.T);
    if (o.ends_at < this.T) o.ends_at = min(U64_MAX, this.T + this.length());
    if (r.chance(0.35)) {
      // La tanda 1 en la misma llamada: la hora de la apertura es la del sello.
      const a = this.plan();
      if (a && a.time <= o.ends_at) {
        o.time = a.time;
        o.valid_until = a.valid_until;
        o.first = this.asFirst(a);
      }
    }
    this.open({ ...o });
  }

  private closeDown(): void {
    const r = this.rng;
    const last = this.last;
    const ends = this.o.ends_at;
    if (r.chance(0.15)) return;
    if (r.chance(0.35)) this.closeByStranger(last, ends);
    else {
      if (last && last.selected === null && r.chance(0.6)) this.drawIt();
      const now = this.last;
      const absent = now !== null && now.selected !== null ? this.absences(now) : [];
      const time = r.chance(0.2) && ends >= this.T ? ends : this.T;
      this.close({ by: this.operator(), time, batches: this.ev.batches.length, absent });
    }
    // Ya está cerrado: eso se dice antes que mirar quién llama.
    if (this.ev.isClosed && r.chance(0.3)) {
      this.faultyClose(["otra apertura"]);
      this.count("orden del cierre: 0 y 1");
      this.faultyClose(["cuenta ajena"]);
      const now = this.last;
      if (this.T <= ends || (now !== null && this.T < roundTimeOf(now.round) + BigInt(CLOSE_GRACE))) this.count("orden del cierre: 1 y 2");
    }
    // Después del cierre no se sella más, y grabar sigue valiendo.
    if (r.chance(0.6)) this.noise(r.int(1, 2));
    if (r.chance(0.5)) this.drawIt();
  }

  /** Después del plazo: ya no se sella, y una cuenta ajena cierra recién a su hora, ni un segundo antes (§5.5). */
  private closeByStranger(last: BatchState | null, ends: bigint): void {
    const r = this.rng;
    const born = last ? roundTimeOf(last.round) : 0n;
    // Pasó el plazo y el número todavía no nació: se dice lo primero.
    const both = ends + 1n >= this.T && ends + 1n < born;
    const late = both ? ends + 1n : max(this.T, ends + r.pick([1n, 1n, 500n]));
    if ((both || r.chance(0.5)) && late <= U64_MAX) {
      const a = this.stuck();
      a.time = late;
      a.valid_until = this.deadline(late);
      this.seal(a);
      if (both) this.count("orden del sello: 8 y 9");
    }
    const by = r.pick(this.strangers);
    const batches = this.ev.batches.length;
    const free = last ? max(ends + 1n, roundTimeOf(last.round) + BigInt(CLOSE_GRACE)) : ends + 1n;
    if (free - 1n >= this.T) this.close({ by, time: min(U64_MAX, free - 1n), batches, absent: [] });
    const time = max(this.T, free + r.pick([0n, 0n, 1n, 9n]));
    if (time > U64_MAX) return;
    if (r.chance(0.3)) this.close({ by, time, batches, absent: [0] });
    this.close({ by, time, batches, absent: [] });
  }

  /** Graba la última tanda con su firma, si se conoce, a la hora en que nace o un rato después. */
  private drawIt(): void {
    const last = this.last;
    const beacon = last && this.beaconOf(last);
    if (!last || !beacon || last.selected !== null) return;
    this.draw(last.batch, max(this.T, roundTimeOf(last.round) + this.rng.pick([0n, 0n, 1n, 15n])), beacon.signature);
  }

  run(name: string): RandomCase {
    const r = this.rng;
    if (this.profile === "ordenes") this.runOrders();
    else this.openUp();
    if (this.opened && this.profile !== "ordenes") {
      const batches = this.profile === "larga" ? 80 : this.profile === "extrema" ? r.int(0, 3) : this.small ? r.int(0, 4) : r.pick([0, 1, 2, 3, 4, 5, 6, r.int(5, 14)]);
      const noisy = this.profile === "larga" ? 0.03 : 0.55;
      let failed = 0;
      for (let i = 0; i < batches && !this.ev.isClosed; i++) {
        if (r.chance(noisy)) this.noise(r.int(1, 3));
        if (this.ev.isClosed) break;
        if (r.chance(0.65)) this.drawIt();
        const a = this.plan();
        if (!a) break;
        if (this.profile === "llena" && r.chance(0.35)) (SEAL_FAULTS["el tope de afuera (17)"] as SealFault)(a, this);
        // Se acabaron las tandas, el plazo o la gente: se prueba una vez más y se cierra.
        if (!this.seal(a) && ++failed > 1) break;
      }
      if (this.profile === "extrema") this.noise(r.int(1, 4));
      if (!this.ev.isClosed) this.closeDown();
    }
    const final = this.opened ? { sealed: this.ev.batches.length, batches: this.ev.results(), ...this.ev.summary(), closed: this.ev.isClosed } : { opened: false };
    return { name, steps: this.steps, final, reads: this.reads() };
  }

  private reads(): RandomCase["reads"] {
    const r = this.rng;
    if (!r.chance(0.1)) return { round_time: [], round_at: [] };
    this.count("camino: lecturas de la hora de una ronda");
    const rounds = [0n, 1n, 2n, LAST_ROUND, LAST_ROUND + 1n, U64_MAX, r.big(0n, U64_MAX - 1n), r.big(1n, 1n << 40n)];
    const times = [0n, GENESIS - 1n, GENESIS, GENESIS + 2n, GENESIS + 3n, U64_MAX, r.big(0n, U64_MAX - 1n), r.big(GENESIS, GENESIS + LEAD)];
    return {
      round_time: rounds.map((x) => [x, x === 0n ? GENESIS : min(U64_MAX, roundTimeOf(x))]),
      round_at: times.map((t) => [t, t < GENESIS ? 1n : (t - GENESIS) / 3n + 1n]),
    };
  }
}

// ------------------------------------------------------------------ las fallas

type CloseFault = "otra apertura" | "cuenta ajena" | "otra cantidad de tandas" | "ausencias que no valen" | "ausencias antes de tiempo";

/** Las fallas de un sello que le cambian la hora. */
const BEFORE_WINDOW = "antes de la ventana (8)";
const AFTER_DEADLINE = "después del plazo (8)";
const PENDING = "número pendiente (9)";
const TIMED: readonly string[] = [BEFORE_WINDOW, AFTER_DEADLINE, PENDING];
/** El error de cada paso de la tabla de §9.1, para saber cuál de dos fallas ganó. */
const ERROR_OF_STEP: Readonly<Record<number, readonly ErrorName[]>> = {
  2: ["EventClosed"],
  3: ["NotOperator"],
  4: ["WrongBatch"],
  5: ["LimitExceeded"],
  6: ["RequestExpired"],
  7: ["BadArguments"],
  8: ["OutsideWindow"],
  9: ["PreviousRoundPending"],
  10: ["PreviousNotDrawn", "InvalidSignature"],
  11: ["MetaTooLong"],
  12: ["TooFewEntries", "ListMismatch"],
  13: ["ListMismatch"],
  14: ["BadDeclaration"],
  15: ["BadWinnerCount"],
  16: ["BadArguments"],
  17: ["LimitExceeded"],
  18: ["NotEnoughEligible"],
};
/** El paso de la tabla de §9.1 que nombra una falla. */
const stepOf = (name: string): number => parseInt(name.slice(name.indexOf("(") + 1), 10);

const set = (a: RawSeal, fields: Partial<RawSeal>): boolean => {
  Object.assign(a, fields);
  return true;
};
/** Cambia la hora de un sello, con una hora límite que valga para ella. */
const moveTo = (a: RawSeal, time: bigint, n: Night): boolean => time >= n.T && time <= U64_MAX && set(a, { time, valid_until: n.deadline(time) });

/** Retira líneas hasta que los de afuera sean `target`. */
const retireUntil = (a: RawSeal, n: Night, target: number, everyone: boolean): boolean => {
  const size = n.countAfter(a);
  const out = n.outAfter(a);
  const missing = target - (everyone ? out.retired : out.all).size;
  if (!n.last || missing < 0 || missing > MAX_OUT + 200 || target > size) return false;
  if (size > 7_000) return missing <= 200 && set(a, { retire: [...a.retire, ...n.lines(size, missing, out.all)] });
  const free = Array.from({ length: size }, (_, i) => i).filter((x) => !out.all.has(x));
  const start = n.rng.below(Math.max(1, free.length - missing));
  return set(a, { retire: [...a.retire, ...free.slice(start, start + missing)] });
};

/** Cada falla de un sello, con el paso de la tabla de §9.1 al que apunta. */
const SEAL_FAULTS: Record<string, SealFault> = {
  // Dos que no cambian nada: el evento ya está así.
  "evento cerrado (2)": (_a, n) => n.ev.isClosed,
  "sin más tandas (5)": (_a, n) => n.last !== null && n.last.batch >= (n.o.max_batches || 64),
  "cuenta ajena (3)": (a, n) => set(a, { by: n.rng.pick(n.strangers) }),
  "otra tanda (4)": (a, n) => set(a, { batch: n.rng.pick([0, Math.max(0, a.batch - 1), a.batch + 1, U32_MAX]) }),
  "sin hora límite (6)": (a) => set(a, { valid_until: 0n }),
  "hora límite pasada (6)": (a) => a.time > 0n && set(a, { valid_until: a.time - 1n }),
  "hora límite lejos (7)": (a, n) => set(a, { valid_until: min(U64_MAX, n.rng.pick([a.time + 601n, U64_MAX])) }),
  [BEFORE_WINDOW]: (a, n) => n.o.not_before > n.T && moveTo(a, n.rng.pick([n.o.not_before - 1n, n.T]), n),
  [AFTER_DEADLINE]: (a, n) => moveTo(a, n.o.ends_at + 1n, n),
  [PENDING]: (a, n) => {
    const born = n.last ? roundTimeOf(n.last.round) : 0n;
    return born > n.T && moveTo(a, n.rng.pick([born - 1n, n.T]), n);
  },
  "sin la firma de la anterior (10)": (a, n) => n.last !== null && n.last.selected === null && set(a, { prev_signature: null }),
  "firma mala de la anterior (10)": (a, n) => n.putBadPrevSignature(a),
  "texto largo (11)": (a, n) => set(a, { meta: n.rng.pick(BAD_META) }),
  "lista de menos de 2 (12)": (a, n) => n.last === null && set(a, { add_count: n.rng.below(2) }),
  "otra huella que la anunciada (12)": (a, n) => n.last === null && n.o.list_lock !== null && set(a, { add_hash: n.rng.hex(32) }),
  "otra cantidad que la anunciada (12)": (a, n) => n.last === null && n.o.list_lock !== null && a.add_count < U32_MAX && set(a, { add_count: a.add_count + 1 }),
  "huella sin nombres nuevos (13)": (a, n) => n.last !== null && set(a, { add_count: 0, add_hash: n.rng.hex(32) }),
  "suma a una lista cerrada (13)": (a, n) =>
    n.last !== null && (n.o.flags & FLAG_FIXED_LIST) !== 0 && set(a, { add_count: Math.min(n.rng.int(1, 9), U32_MAX), add_hash: n.rng.hex(32) }),
  "la lista pasa de u32 (13)": (a, n) =>
    n.last !== null && set(a, { add_count: n.rng.pick([U32_MAX, U32_MAX - n.last.count + 1]), add_hash: n.rng.hex(32) }),
  "declara en la tanda 1 (14)": (a, n) => n.last === null && set(a, n.rng.chance(0.5) ? { absent: [0] } : { retire: [n.rng.below(2)] }),
  "ausencias que no valen (14)": (a, n) => n.last !== null && set(a, { absent: n.badAbsences(n.last) }),
  "retiro fuera de la lista (14)": (a, n) =>
    n.last !== null && set(a, { retire: [...a.retire, n.rng.pick([Math.min(U32_MAX, n.countAfter(a)), U32_MAX])] }),
  "retiro repetido (14)": (a, n) => {
    if (!n.last) return false;
    const x = a.retire[0] ?? n.rng.below(Math.min(U32_MAX, n.countAfter(a)));
    return set(a, { retire: [x, ...a.retire.slice(1), x] });
  },
  "retiro de un retirado (14)": (a, n) => {
    const gone = [...n.retired()];
    return gone.length > 0 && set(a, { retire: [...a.retire, n.rng.pick(gone)] });
  },
  // Más de 1.024 retiros en un sello: si no se repiten valen, y los frena el tope.
  "muchos retiros (14 y 17)": (a, n) => {
    const size = n.countAfter(a);
    if (!n.last || size < 1_300 || size > 7_000 || !n.rng.chance(0.3)) return false;
    const gone = n.retired();
    const retire = Array.from({ length: size }, (_, i) => i)
      .filter((x) => !gone.has(x))
      .slice(0, n.rng.pick([1_024, 1_025, 1_100]));
    if (n.rng.chance(0.4)) retire.push(retire[7] as number);
    return set(a, { retire });
  },
  "sin premios (15)": (a) => set(a, { prizes: 0 }),
  "lugares de más (15)": (a, n) => {
    const [prizes, alternates] = n.rng.pick([[301, 0], [300, 1], [1, 300], [U32_MAX, U32_MAX], [1, U32_MAX], [U32_MAX, 1]] as const);
    return set(a, { prizes, alternates });
  },
  "sin programa (16)": (a) => set(a, { program: ZERO_HASH }),
  "otra vuelta sin anunciar (16)": (a, n) => (n.o.flags & FLAG_EVERYONE_ROUNDS) === 0 && set(a, { pool: "everyone" }),
  // Los dos lados del borde: a veces entra justo.
  "el tope de afuera (17)": (a, n) => a.prizes + a.alternates < MAX_OUT && retireUntil(a, n, MAX_OUT - a.prizes - a.alternates + n.rng.below(2), false),
  "los que quedan (18)": (a, n) => retireUntil(a, n, n.countAfter(a) - Math.max(2, a.prizes + a.alternates) + n.rng.below(2), a.pool === "everyone"),
  "más lugares que gente (18)": (a, n) => {
    const out = n.outAfter(a);
    const eligible = n.countAfter(a) - (a.pool === "everyone" ? out.retired : out.all).size;
    if (eligible < 1 || eligible >= MAX_PLACES) return false;
    const alternates = n.rng.chance(0.5) ? eligible : 0;
    return set(a, { alternates, prizes: eligible + 1 - alternates, program: n.rng.hex(32) });
  },
  "margen (19)": (a, n) => set(a, { when: { now: n.rng.pick([0, 29, 601, U32_MAX]) } }),
  "ronda escrita pronto (19)": (a, n) => set(a, { when: { at: n.rng.pick([0n, 1n, max(1n, (a.time + 29n - GENESIS) / 3n + 1n)]) } }),
  "ronda escrita lejos (19)": (a, n) => set(a, { when: { at: n.rng.pick([U64_MAX, LAST_ROUND, LAST_ROUND + 1n, max(1n, (a.time + LEAD - GENESIS) / 3n + 2n)]) } }),
};

/** El evento número `index` de una semilla. El mismo número y la misma semilla dan siempre el mismo evento. */
export function randomCase(seed: string, index: number, beacons: readonly Beacon[], options: { readonly small?: boolean; readonly tally?: Tally } = {}): RandomCase {
  const name = `azar-${seed}-${index}`;
  return new Night(name, beacons, options.small ?? false, options.tally ?? new Map<string, number>()).run(name);
}
