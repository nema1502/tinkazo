import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { canonicalList, listHash } from "../canonical";
import vectorsRaw from "../../../docs/vectors-v3.json";
import {
  CLOSE_GRACE,
  ERRORS,
  EventV3,
  FLAG_DURABLE_KEY,
  FLAG_EVERYONE_ROUNDS,
  FLAG_FIXED_LIST,
  MAX_VALIDITY,
  MAX_OUT,
  MAX_PLACES,
  absenceNotices,
  addressScValXdr,
  checkSignature,
  closeTimeOfMs,
  commitmentsOf,
  eventId,
  everyoneNotices,
  fullOrder,
  groupOf,
  metaBytes,
  metaFits,
  onDemandRound,
  participationProblems,
  programHash,
  programNotices,
  resolveAbsences,
  roundTimeOf,
  selectEligible,
  type CloseArgs,
  type FirstSeal,
  type OpenArgs,
  type SealArgs,
} from "./index";

/** Un entero de 64 bits de los casos: un número, o texto decimal si pasa de 2^53 - 1. */
type U64 = number | string;
const u64 = (x: U64): bigint => {
  if (typeof x === "number" && !Number.isSafeInteger(x)) throw new RangeError(`${x} pierde precisión: va como texto`);
  return BigInt(x);
};

/**
 * docs/vectors-v3.json contra la referencia: son los mismos casos que tiene que pasar el contrato v3. Las firmas son de
 * drand, de verdad, y los eventos sin nadie afuera dan lo mismo que docs/vectors.json (compat-v2.test.ts).
 */

interface ListRule {
  v2?: boolean;
  prefix?: string;
  from?: number;
  to?: number;
  extra?: string[];
}
interface RawOpen {
  organizer: string;
  key: string;
  devices: string[];
  flags: number;
  max_batches: number;
  not_before: U64;
  ends_at: U64;
  tail_days: number;
  time: U64;
  valid_until: U64;
  meta: string;
  terms: string;
  list_lock: { hash: string; count: number } | null;
  first?: RawFirst;
}
interface RawFirst {
  add_count: number;
  add_hash: string;
  retire: number[];
  absent: number[];
  prizes: number;
  alternates: number;
  pool: "remaining" | "everyone";
  when: { now: number } | { at: U64 };
  program: string;
  meta: string;
}
interface RawSeal extends RawFirst {
  batch: number;
  by: string;
  time: U64;
  valid_until: U64;
  prev_signature?: string;
}
interface RawDraw {
  batch: number;
  time: U64;
  signature_uncompressed: string;
}
interface RawClose {
  by: string;
  time: U64;
  batches: number;
  absent: number[];
}
interface SealExpect {
  round?: U64;
  count?: number;
  commitment?: string;
  out?: number[];
  eligible?: number;
}
interface Expect {
  ok?: true;
  /** Rechazada: con el error 8, o con la llamada cortada. */
  rejected?: true;
  first?: SealExpect;
  error?: keyof typeof ERRORS;
  code?: number;
  round?: U64;
  count?: number;
  commitment?: string;
  out?: number[];
  eligible?: number;
  positions?: number[];
  selected?: number[];
}
interface RawStep {
  open?: RawOpen;
  seal?: RawSeal;
  close?: RawClose;
  draw?: RawDraw;
  randomness?: string;
  signature?: string;
  signature_uncompressed?: string;
  expect: Expect;
}
interface RawEvent {
  name: string;
  description: string;
  list_rule: ListRule;
  steps: RawStep[];
  final?: { batches: { batch: number; owners: (number | null)[]; used: number[]; vacant: number[] }[]; won: number[]; retired: number[]; closed: boolean };
  participation_problems?: unknown[];
}
interface Vectors {
  protocol: string;
  constants: Record<string, number | string>;
  errors: { code: number; name: string }[];
  beacons: { round: number; signature: string; signature_uncompressed: string; randomness: string }[];
  bad_signatures: { name: string; round: number; signature_uncompressed: string; expect: "error-8" | "rejected" }[];
  on_demand_round: { close_time_ms: U64; close_time: U64; margin: number; round: U64; born_after: number }[];
  event_id: { organizer: string; key: string; address_xdr: string; event_id: string }[];
  commitment: { batches: { added: number; add_hash: string; count: number; commitment: string }[]; final_list: string[] }[];
  eligible_select: { randomness: string; commitment: string; count: number; out: number[]; places: number; eligible: number; positions: number[]; selected: number[] }[];
  full_order: { list_rule: ListRule; randomness: string; commitment: string; count: number; digest: string; first: number[]; last: number[]; order?: number[] }[];
  absences: { prizes: number; alternates: number; absent: number[]; owners?: (number | null)[]; consumed?: number; vacant?: number[]; error?: string }[];
  participation_groups: { line: string; group: string | null }[];
  meta_bytes: { meta: string; bytes: number; ok: boolean }[];
  program: { labels: string[]; hash?: string; error?: "empty-label" | "line-break" }[];
  canonical: { text: string; list: string[] }[];
  events: RawEvent[];
}

const vectors = vectorsRaw as unknown as Vectors;

const V2_LIST = [
  "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar",
  "Rodrigo Peña", "Valeria Torrez", "Miguel Arce", "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
];

function listOf(rule: ListRule): string[] {
  let list: string[] = rule.v2 ? [...V2_LIST] : [];
  if (rule.prefix !== undefined && rule.from !== undefined && rule.to !== undefined) {
    for (let i = rule.from; i <= rule.to; i++) list.push(`${rule.prefix}${i}`);
  }
  if (rule.extra) list = list.concat(rule.extra);
  return list;
}

const toFirst = (f: RawFirst): FirstSeal => ({
  addCount: f.add_count,
  addHash: f.add_hash,
  retire: f.retire,
  absent: f.absent,
  prizes: f.prizes,
  alternates: f.alternates,
  pool: f.pool,
  when: "now" in f.when ? { now: f.when.now } : { at: u64(f.when.at) },
  program: f.program,
  meta: f.meta,
});
const toOpen = (o: RawOpen): OpenArgs => ({
  organizer: o.organizer,
  key: o.key,
  devices: o.devices,
  flags: o.flags,
  maxBatches: o.max_batches,
  notBefore: u64(o.not_before),
  endsAt: u64(o.ends_at),
  tailDays: o.tail_days,
  time: u64(o.time),
  validUntil: u64(o.valid_until),
  meta: o.meta,
  terms: o.terms,
  listLock: o.list_lock,
  first: o.first ? toFirst(o.first) : null,
});
const toSeal = (s: RawSeal): SealArgs => ({
  ...toFirst(s),
  batch: s.batch,
  by: s.by,
  time: u64(s.time),
  validUntil: u64(s.valid_until),
  prevSignature: s.prev_signature ? hexToBytes(s.prev_signature) : null,
});
const toClose = (c: RawClose): CloseArgs => ({ by: c.by, time: u64(c.time), batches: c.batches, absent: c.absent });

interface SealFields {
  round?: bigint;
  count?: number;
  commitment?: string;
  out?: number[];
  eligible?: number;
}
const expectedSeal = (e: SealExpect): SealFields => ({ ...e, round: e.round === undefined ? undefined : u64(e.round) });
const sealFields = (got: Record<string, unknown> | undefined): SealFields => ({
  round: got?.round as bigint,
  count: got?.count as number,
  commitment: got?.commitment as string,
  out: got?.out as number[],
  eligible: got?.eligible as number,
});

/**
 * Rehace un evento de los casos con la referencia y compara cada paso con lo esperado. Un sello que trae la firma de su
 * ronda se graba enseguida, con la hora en que nace su número.
 */
function replay(e: RawEvent): EventV3 {
  const event = new EventV3();
  e.steps.forEach((step, i) => {
    const where = `${e.name}, paso ${i}`;
    let got: { ok: boolean; error?: string; code?: number } & Record<string, unknown>;
    if (step.open) got = event.open(toOpen(step.open)) as typeof got;
    else if (step.seal) got = event.seal(toSeal(step.seal)) as typeof got;
    else if (step.close) got = event.close(toClose(step.close)) as typeof got;
    else if (step.draw) {
      const d = step.draw;
      got = event.draw({ batch: d.batch, time: u64(d.time), signature: hexToBytes(d.signature_uncompressed) }) as typeof got;
    } else throw new Error(`${where}: paso sin llamada`);
    if (step.expect.rejected) {
      expect(got.ok, where).toBe(false);
      expect(got.code, where).toBe(ERRORS.InvalidSignature);
      return;
    }
    if (step.expect.error) {
      expect({ error: got.error, code: got.code }, where).toEqual({ error: step.expect.error, code: step.expect.code });
      return;
    }
    expect(got.ok, `${where}: ${String(got.error)}`).toBe(true);
    if (step.open && step.expect.first) {
      expect(sealFields(got.first as Record<string, unknown>), where).toEqual(expectedSeal(step.expect.first));
    }
    if (step.draw) {
      expect({ positions: got.positions, selected: got.selected }, where).toEqual({ positions: step.expect.positions, selected: step.expect.selected });
    }
    if (step.seal) {
      const { round, count, commitment, out, eligible } = step.expect;
      expect(sealFields(got), where).toEqual(expectedSeal({ round, count, commitment, out, eligible }));
      if (step.signature_uncompressed) {
        const drawn = event.draw({ batch: step.seal.batch, time: roundTimeOf(u64(round as U64)), signature: hexToBytes(step.signature_uncompressed) });
        expect(drawn.ok, where).toBe(true);
        if (drawn.ok) expect({ positions: drawn.positions, selected: drawn.selected }, where).toEqual({ positions: step.expect.positions, selected: step.expect.selected });
      }
    }
  });
  return event;
}

describe("protocolo v3: los casos de docs/vectors-v3.json", () => {
  it("las constantes y los errores son los del documento", () => {
    expect(vectors.protocol).toBe("tinkazo-v3");
    expect(vectors.constants.max_places).toBe(MAX_PLACES);
    expect(vectors.constants.max_out).toBe(MAX_OUT);
    expect(vectors.constants.max_validity).toBe(MAX_VALIDITY);
    expect(vectors.constants.close_grace).toBe(CLOSE_GRACE);
    expect([vectors.constants.flag_fixed_list, vectors.constants.flag_durable_key, vectors.constants.flag_everyone_rounds]).toEqual([
      FLAG_FIXED_LIST,
      FLAG_DURABLE_KEY,
      FLAG_EVERYONE_ROUNDS,
    ]);
    expect(vectors.errors).toEqual(Object.entries(ERRORS).map(([name, code]) => ({ code, name })));
    // Los nueve errores de la v2 conservan su número.
    expect(vectors.errors.slice(0, 9).map((e) => e.name)).toEqual([
      "NotFound", "AlreadyDrawn", "TooFewEntries", "BadWinnerCount", "RoundTooSoon", "RoundTooFar", "RoundNotReady", "InvalidSignature", "MetaTooLong",
    ]);
  });

  it("la ronda a pedido: la hora se trunca al segundo y nace entre el margen y el margen más 2 segundos", () => {
    expect(vectors.on_demand_round.length).toBeGreaterThan(5);
    for (const c of vectors.on_demand_round) {
      expect(closeTimeOfMs(u64(c.close_time_ms))).toBe(u64(c.close_time));
      expect(onDemandRound(u64(c.close_time), c.margin), JSON.stringify(c)).toBe(u64(c.round));
      expect(roundTimeOf(u64(c.round)) - u64(c.close_time)).toBe(BigInt(c.born_after));
    }
    // También por encima de 2^53, sin perder precisión.
    expect(vectors.on_demand_round.some((c) => u64(c.close_time) > BigInt(Number.MAX_SAFE_INTEGER))).toBe(true);
    // Los tres restos de la cuenta, con margen 30: uno de cada tres segundos cambia la ronda.
    expect(new Set(vectors.on_demand_round.filter((c) => c.margin === 30).map((c) => c.born_after))).toEqual(new Set([30, 31, 32]));
    const t = u64(vectors.on_demand_round[0]?.close_time ?? 0);
    expect(() => onDemandRound(t, 29)).toThrow(RangeError);
    expect(() => onDemandRound(t, 601)).toThrow(RangeError);
  });

  it("el número del evento sale de la cuenta y la clave", () => {
    for (const c of vectors.event_id) {
      expect(bytesToHex(addressScValXdr(c.organizer)), c.organizer).toBe(c.address_xdr);
      expect(eventId(c.organizer, c.key)).toBe(c.event_id);
    }
    expect(new Set(vectors.event_id.map((c) => c.event_id)).size).toBe(vectors.event_id.length);
  });

  it("la huella encadenada: la primera es la de la v2 y sin nombres nuevos no cambia", () => {
    for (const c of vectors.commitment) {
      const got = commitmentsOf(c.final_list, c.batches.map((b) => b.count)).map(bytesToHex);
      expect(got).toEqual(c.batches.map((b) => b.commitment));
      expect(c.batches[0]?.commitment).toBe(bytesToHex(listHash(c.final_list.slice(0, c.batches[0]?.count))));
    }
  });

  it("la cuenta con gente afuera numera de nuevo a quienes pueden salir", () => {
    for (const c of vectors.eligible_select) {
      const s = selectEligible(hexToBytes(c.randomness), hexToBytes(c.commitment), c.count, c.out, c.places);
      expect({ eligible: s.eligible, positions: s.positions, selected: s.selected }).toEqual({ eligible: c.eligible, positions: c.positions, selected: c.selected });
      for (const x of s.selected) expect(c.out.includes(x)).toBe(false);
    }
  });

  it("el orden completo de listas de más de 300", () => {
    for (const c of vectors.full_order) {
      const list = listOf(c.list_rule);
      expect(bytesToHex(listHash(list))).toBe(c.commitment);
      const order = fullOrder(hexToBytes(c.randomness), hexToBytes(c.commitment), c.count);
      const bytes = new Uint8Array(4 * order.length);
      order.forEach((x, i) => new DataView(bytes.buffer).setUint32(4 * i, x));
      expect(bytesToHex(sha256(bytes))).toBe(c.digest);
      expect(order.slice(0, 10)).toEqual(c.first);
      expect(order.slice(-10)).toEqual(c.last);
      if (c.order) expect(order).toEqual(c.order);
      expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: c.count }, (_, i) => i));
    }
  });

  it("las ausencias van en el orden del toque", () => {
    for (const c of vectors.absences) {
      const r = resolveAbsences(c.prizes, c.alternates, c.absent);
      if (c.error) expect(r, JSON.stringify(c)).toBeNull();
      else expect(r, JSON.stringify(c)).toEqual({ owners: c.owners, consumed: c.consumed, vacant: c.vacant });
    }
  });

  it("el sufijo de las participaciones", () => {
    for (const c of vectors.participation_groups) expect(groupOf(c.line), c.line).toBe(c.group);
  });

  it("el texto corto se cuenta en bytes", () => {
    for (const c of vectors.meta_bytes) {
      expect(metaBytes(c.meta)).toBe(c.bytes);
      expect(metaFits(c.meta)).toBe(c.ok);
    }
  });

  it("la huella del programa", () => {
    for (const c of vectors.program) {
      if (c.error) expect(() => programHash(c.labels), JSON.stringify(c.labels)).toThrow(c.error);
      else expect(bytesToHex(programHash(c.labels)), JSON.stringify(c.labels)).toBe(c.hash);
    }
    // Repetidos y en el orden de los premios: tres iguales valen, y otro orden es otra huella.
    expect(vectors.program.some((c) => c.hash && new Set(c.labels).size < c.labels.length)).toBe(true);
    expect(programHash(["Taza", "Polera"])).not.toEqual(programHash(["Polera", "Taza"]));
  });

  it("la lista canónica no cambia: la longitud mínima se cuenta como siempre", () => {
    for (const c of vectors.canonical) expect(canonicalList(c.text)).toEqual(c.list);
  });

  it("hay eventos para cada error de la tabla, también al grabar", () => {
    expect(vectors.events.length).toBeGreaterThan(40);
    const errors = new Set(vectors.events.flatMap((e) => e.steps.map((s) => s.expect.error).filter((x) => x !== undefined)));
    expect([...errors].sort()).toEqual(Object.keys(ERRORS).sort());
    expect(vectors.events.some((e) => e.steps.some((s) => s.draw))).toBe(true);
    expect(vectors.events.some((e) => e.steps.some((s) => s.seal?.prev_signature))).toBe(true);
    expect(vectors.events.some((e) => e.steps.some((s) => s.open?.first))).toBe(true);
    expect(vectors.events.some((e) => e.steps.some((s) => s.expect.rejected))).toBe(true);
  });

  it.each(vectors.events.map((e) => [e.name, e] as const))("el evento %s da lo mismo paso por paso", (_name, e) => {
    const event = replay(e);
    if (!e.final) return;
    expect(event.results(), e.name).toEqual(e.final.batches);
    expect(event.summary(), e.name).toEqual({ won: e.final.won, retired: e.final.retired });
    expect(event.isClosed, e.name).toBe(e.final.closed);
    expect(participationProblems(listOf(e.list_rule), event), e.name).toEqual(e.participation_problems);
  });

  it("cada huella de tanda es la del comienzo de la lista final", () => {
    for (const e of vectors.events.filter((x) => x.final)) {
      const list = listOf(e.list_rule);
      const seals = e.steps.flatMap((s) => (s.seal && s.expect.ok ? [s.expect] : s.open?.first && s.expect.first ? [s.expect.first] : []));
      const counts = seals.map((s) => s.count as number);
      expect(commitmentsOf(list, counts).map(bytesToHex), e.name).toEqual(seals.map((s) => s.commitment));
      expect(canonicalList(list.join("\n")), e.name).toEqual(list);
    }
  });
});

describe("protocolo v3: las firmas", () => {
  it("las firmas de verdad dan la semilla de drand", () => {
    for (const b of vectors.beacons) {
      const r = checkSignature(b.round, hexToBytes(b.signature_uncompressed));
      expect(r.status, String(b.round)).toBe("valid");
      if (r.status === "valid") {
        expect(bytesToHex(r.signature48)).toBe(b.signature);
        expect(bytesToHex(r.randomness)).toBe(b.randomness);
      }
    }
  });

  it("las firmas malas fallan todas, y las que el contrato puede decir con su error, con el error 8", () => {
    expect(vectors.bad_signatures.length).toBeGreaterThanOrEqual(12);
    for (const b of vectors.bad_signatures) expect(checkSignature(b.round, hexToBytes(b.signature_uncompressed)).status, b.name).toBe(b.expect);
  });

  it("cada semilla de los eventos es la de una firma de verdad de esa ronda", () => {
    const byRound = new Map(vectors.beacons.map((b) => [b.round, b]));
    for (const e of vectors.events) {
      for (const s of e.steps) {
        if (!s.randomness) continue;
        const b = byRound.get(s.expect.round as number);
        expect(b, `${e.name}: ronda ${String(s.expect.round)}`).toBeDefined();
        expect({ signature: s.signature, randomness: s.randomness }).toEqual({ signature: b?.signature, randomness: b?.randomness });
      }
    }
  });
});

describe("protocolo v3: las ausencias quedan a la vista", () => {
  it("cada ausencia declarada sale con su lugar, su línea y quién recibió el premio", () => {
    const e = vectors.events.find((x) => x.name === "two-batches-absent-in-tap-order");
    expect(e).toBeDefined();
    if (!e) return;
    expect(absenceNotices(replay(e))).toEqual([
      { batch: 1, place: 1, line: 11, prize: 1, to: 17 },
      { batch: 1, place: 0, line: 4, prize: 0, to: 0 },
      { batch: 2, place: 0, line: 13, prize: 0, to: 9 },
    ]);
  });

  it("en cada evento, las ausencias en orden llevan cada premio a su dueño final, también al que queda sin dueño", () => {
    let vacantSeen = false;
    for (const e of vectors.events.filter((x) => x.final)) {
      const event = replay(e);
      const notices = absenceNotices(event);
      for (const r of event.results()) {
        const owners: (number | null)[] = r.owners.map((_, p) => event.batches[r.batch - 1]?.selected?.[p] ?? null);
        for (const n of notices.filter((x) => x.batch === r.batch)) {
          expect(owners[n.prize], `${e.name}, tanda ${r.batch}`).toBe(n.line);
          owners[n.prize] = n.to;
          if (n.to === null) vacantSeen = true;
        }
        expect(owners, `${e.name}, tanda ${r.batch}`).toEqual(r.owners);
      }
    }
    expect(vacantSeen).toBe(true);
  });
});

describe("protocolo v3: otra vuelta con todos, anunciada y marcada", () => {
  const find = (name: string): RawEvent => {
    const e = vectors.events.find((x) => x.name === name);
    if (!e) throw new Error(`falta el evento ${name}`);
    return e;
  };

  it("solo la pide un evento que la anunció al abrir", () => {
    for (const e of vectors.events) {
      const open = e.steps.find((s) => s.open && s.expect.ok)?.open;
      const asked = e.steps.some((s) => (s.seal?.pool ?? s.open?.first?.pool) === "everyone" && (s.expect.ok || s.expect.first));
      if (asked) expect((open?.flags ?? 0) & FLAG_EVERYONE_ROUNDS, e.name).toBe(FLAG_EVERYONE_ROUNDS);
    }
    const e = find("err-everyone-without-flag");
    expect(e.steps.map((s) => s.expect.error ?? "ok")).toEqual(["BadArguments", "ok", "ok", "BadArguments"]);
  });

  it("vuelven quienes ganaron y quien no estaba, no quien se retiró, y cada tanda así queda marcada", () => {
    const event = replay(find("everyone-round-brings-back-absent"));
    expect(everyoneNotices(event)).toEqual([{ batch: 2, returned: [1, 4, 6] }]);
    expect(event.batches.map((b) => b.pool)).toEqual(["remaining", "everyone", "remaining"]);
    // La tanda siguiente deja afuera otra vez a todos los que ganaron, también a quien no estaba.
    expect(event.batches[2]?.out).toEqual([0, 1, 2, 4, 6, 11]);
    expect(absenceNotices(event)).toEqual([{ batch: 1, place: 0, line: 4, prize: 0, to: null }]);
  });

  it("sin otra vuelta con todos no hay marca", () => {
    expect(everyoneNotices(replay(find("two-batches-absent-in-tap-order")))).toEqual([]);
  });
});

describe("protocolo v3: el programa compromete el orden de los premios", () => {
  const event = (): EventV3 => {
    const e = vectors.events.find((x) => x.name === "two-batches-absent-in-tap-order");
    if (!e) throw new Error("falta el evento");
    return replay(e);
  };

  it("una tanda de varios premios sin su texto queda en amarillo, y con un texto que no da, en rojo", () => {
    const ev = event();
    const prizes = ev.batches.map((b) => b.prizes);
    expect(prizes.every((p) => p >= 2)).toBe(true);
    const labels = (p: number): string[] => Array.from({ length: p }, (_, i) => `Premio ${i + 1}`);
    // El texto de cada tanda da su huella: nada que avisar.
    expect(programNotices(ev, new Map(ev.batches.map((b) => [b.batch, labels(b.prizes)])))).toEqual([]);
    // Sin el texto de la tanda 2: amarillo.
    expect(programNotices(ev, new Map([[1, labels(prizes[0] ?? 0)]]))).toEqual([{ batch: 2, status: "missing" }]);
    // Otro orden, otra cantidad o una etiqueta que no vale: rojo.
    const swapped = labels(prizes[0] ?? 0).reverse();
    const notices = programNotices(
      ev,
      new Map([
        [1, swapped],
        [2, ["Premio 1"]],
      ]),
    );
    expect(notices).toEqual([
      { batch: 1, status: "mismatch" },
      { batch: 2, status: "mismatch" },
    ]);
    expect(programNotices(ev, new Map([[1, ["Premio 1", ""]], [2, labels(prizes[1] ?? 0)]]))).toEqual([{ batch: 1, status: "mismatch" }]);
  });

  it("una tanda de un premio sin texto no avisa nada", () => {
    const e = vectors.events.find((x) => x.name === "same-as-v2-k1-s0");
    if (!e) throw new Error("falta el evento");
    expect(programNotices(replay(e), new Map())).toEqual([]);
  });
});

describe("protocolo v3: la media hora del cierre", () => {
  it("una cuenta ajena cierra a la media hora justa del número de la última tanda, no un segundo antes", () => {
    const e = vectors.events.find((x) => x.name === "close-grace-stranger-borders");
    if (!e) throw new Error("falta el evento");
    const seal = e.steps[1]?.expect.round;
    const born = roundTimeOf(u64(seal as U64));
    const closes = e.steps.filter((s) => s.close).map((s) => [u64(s.close?.time ?? 0) - born, s.expect.error ?? "ok"]);
    expect(closes).toEqual([
      [u64(e.steps[0]?.open?.ends_at ?? 0) + 1n - born, "NotOperator"],
      [BigInt(CLOSE_GRACE) - 1n, "NotOperator"],
      [BigInt(CLOSE_GRACE), "ok"],
    ]);
    expect(replay(e).isClosed).toBe(true);
  });
});

describe("protocolo v3: lo que publica el contrato", () => {
  const find = (name: string): EventV3 => {
    const e = vectors.events.find((x) => x.name === name);
    if (!e) throw new Error(`falta el evento ${name}`);
    return replay(e);
  };

  it("abrir, sellar y grabar, en orden, con el número del evento en los temas", () => {
    const event = find("everyone-round-brings-back-absent");
    const raw = vectors.events.find((x) => x.name === "everyone-round-brings-back-absent")?.steps[0]?.open;
    const id = eventId(raw?.organizer ?? "", raw?.key ?? "");
    expect(event.published.map((p) => [p.name, p.topics.batch ?? null])).toEqual([
      ["opened", null],
      ["sealed", 1],
      ["drawn", 1],
      ["sealed", 2],
      ["drawn", 2],
      ["sealed", 3],
      ["drawn", 3],
    ]);
    for (const p of event.published) expect(p.topics.id).toBe(id);
    const sealed2 = event.published[3];
    expect(sealed2?.name).toBe("sealed");
    if (sealed2?.name === "sealed") {
      expect(sealed2.data.everyone).toBe(true);
      expect(sealed2.data.absent).toEqual([0]);
      expect(sealed2.data.retire).toEqual([11]);
      expect(sealed2.data.round).toBe(event.batches[1]?.round);
    }
    const opened = event.published[0];
    if (opened?.name === "opened") {
      expect(opened.data.room).toBe(1n);
      expect(opened.data.flags & FLAG_EVERYONE_ROUNDS).toBe(FLAG_EVERYONE_ROUNDS);
    }
  });

  it("el sello que trae la firma de la anterior la graba antes de su propio aviso", () => {
    const names = find("prev-signature-in-seal").published.map((p) => `${p.name}:${String(p.topics.batch ?? "")}`);
    const sealed2 = names.indexOf("sealed:2");
    expect(sealed2).toBeGreaterThan(0);
    expect(names[sealed2 - 1]).toBe("drawn:1");
  });

  it("una llamada que falla no publica nada, y el cierre publica cuántas tandas hubo", () => {
    const failed = find("err-open-with-first-fails");
    expect(failed.published.filter((p) => p.name === "opened")).toHaveLength(1);
    const closed = find("two-batches-absent-in-tap-order").published.at(-1);
    expect(closed?.name).toBe("closed");
    if (closed?.name === "closed") expect(closed.data.batches).toBe(2);
  });

  it("el número de sala es el que le toca a la apertura", () => {
    const event = new EventV3();
    const raw = vectors.events.find((x) => x.name === "ok-open-tail-days-1")?.steps[0]?.open;
    if (!raw) throw new Error("falta el evento");
    const got = event.open({ ...toOpen(raw), room: 172n });
    expect(got).toEqual({ ok: true, room: 172n });
    expect(event.published[0]?.name === "opened" && event.published[0].data.room).toBe(172n);
  });
});
