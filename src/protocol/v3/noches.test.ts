import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { canonicalList } from "../canonical";
import vectors from "../../../docs/vectors-v3.json";
import {
  ERRORS,
  EventV3,
  commitmentsOf,
  participationProblems,
  programNotices,
  roundTimeOf,
  selectEligible,
  type FirstSeal,
  type OpenArgs,
  type Pool,
} from "./index";

/**
 * Las noches enteras de contracts/raffle-v3/src/test_noches.rs, rehechas con la referencia. Cada archivo de
 * contracts/raffle-v3/noches lo escribe esa prueba, con las llamadas de la noche y lo que contestó el contrato. Acá se
 * mandan las mismas llamadas a la referencia, y tiene que contestar lo mismo, publicar los mismos avisos y terminar con
 * los mismos ganadores.
 *
 * Los números son de drand, con la firma de docs/vectors-v3.json, salvo los de ensayo (`trial`): una semilla inventada para
 * las noches que tienen más tandas que rondas hay en los casos.
 */

const FOLDER = "contracts/raffle-v3/noches";

interface RawFirst {
  add_count: number;
  add_hash: string;
  retire: number[];
  absent: number[];
  prizes: number;
  alternates: number;
  pool: Pool;
  when: { now: number } | { at: number };
  program: string;
  meta: string;
}
interface RawSeal extends RawFirst {
  batch: number;
  by: string;
  time: number;
  valid_until: number;
  prev_round?: number;
}
interface RawOpen {
  organizer: string;
  key: string;
  devices: string[];
  flags: number;
  max_batches: number;
  not_before: number;
  ends_at: number;
  tail_days: number;
  list_lock: { hash: string; count: number } | null;
  terms: string;
  meta: string;
  time: number;
  valid_until: number;
  first?: RawFirst;
}
interface Expect {
  ok?: true;
  error?: keyof typeof ERRORS;
  code?: number;
  room?: number;
  first?: Expect;
  round?: number;
  count?: number;
  commitment?: string;
  eligible?: number;
  selected?: number[];
}
interface Step {
  open?: RawOpen;
  seal?: RawSeal;
  draw?: { batch: number; time: number; round: number };
  trial?: { batch: number; time: number; randomness: string };
  close?: { by: string; time: number; opened_at: number; batches: number; absent: number[] };
  expect: Expect;
}
interface Night {
  name: string;
  /** Los nombres, y cada tramo de «Persona N» como [desde, hasta]. */
  list: (string | [number, number])[];
  steps: Step[];
  notices: string[];
  final: { batches: { batch: number; owners: (number | null)[]; used: number[] }[]; won: number[]; retired: number[]; closed: boolean };
}

const files = readdirSync(FOLDER).sort();
const nights = files.flatMap((f) => (JSON.parse(readFileSync(`${FOLDER}/${f}`, "utf8")) as Night[]).map((n) => ({ file: f, night: n })));

const listOf = (n: Night): string[] =>
  n.list.flatMap((x) => (typeof x === "string" ? [x] : Array.from({ length: x[1] - x[0] + 1 }, (_, i) => `Persona ${x[0] + i}`)));

const signatureOf = (round: number): Uint8Array => {
  const b = vectors.beacons.find((x) => x.round === round);
  if (!b) throw new Error(`no hay una firma de la ronda ${round}`);
  return hexToBytes(b.signature_uncompressed);
};

const toFirst = (f: RawFirst): FirstSeal => ({
  addCount: f.add_count,
  addHash: f.add_hash,
  retire: f.retire,
  absent: f.absent,
  prizes: f.prizes,
  alternates: f.alternates,
  pool: f.pool,
  when: "now" in f.when ? { now: f.when.now } : { at: BigInt(f.when.at) },
  program: f.program,
  meta: f.meta,
});
const toOpen = (o: RawOpen, room: number | undefined): OpenArgs => ({
  organizer: o.organizer,
  key: o.key,
  devices: o.devices,
  flags: o.flags,
  maxBatches: o.max_batches,
  notBefore: BigInt(o.not_before),
  endsAt: BigInt(o.ends_at),
  tailDays: o.tail_days,
  time: BigInt(o.time),
  validUntil: BigInt(o.valid_until),
  meta: o.meta,
  terms: o.terms,
  listLock: o.list_lock,
  first: o.first ? toFirst(o.first) : null,
  ...(room === undefined ? {} : { room: BigInt(room) }),
});

interface Sealed {
  readonly round: bigint;
  readonly count: number;
  readonly commitment: string;
  readonly eligible: number;
}
const sealed = (s: Sealed): Expect => ({ ok: true, round: Number(s.round), count: s.count, commitment: s.commitment, eligible: s.eligible });

/** Lo que contesta la referencia a un paso, como lo escribe la prueba del contrato. */
function answer(event: EventV3, step: Step): Expect {
  const failed = (r: { error: string; code: number }): Expect => ({ error: r.error as keyof typeof ERRORS, code: r.code });
  if (step.open) {
    const r = event.open(toOpen(step.open, step.expect.room));
    if (!r.ok) return failed(r);
    return { ok: true, room: Number(r.room), ...(r.first ? { first: sealed(r.first) } : {}) };
  }
  if (step.seal) {
    const s = step.seal;
    const r = event.seal({
      ...toFirst(s),
      batch: s.batch,
      by: s.by,
      time: BigInt(s.time),
      validUntil: BigInt(s.valid_until),
      prevSignature: s.prev_round === undefined ? null : signatureOf(s.prev_round),
    });
    return r.ok ? sealed(r) : failed(r);
  }
  if (step.draw) {
    const d = step.draw;
    const r = event.draw({ batch: d.batch, time: BigInt(d.time), signature: signatureOf(d.round) });
    return r.ok ? { ok: true, selected: [...r.selected] } : failed(r);
  }
  if (step.close) {
    const c = step.close;
    const r = event.close({ by: c.by, time: BigInt(c.time), openedAt: BigInt(c.opened_at), batches: c.batches, absent: c.absent });
    return r.ok ? { ok: true } : failed(r);
  }
  if (step.trial) {
    // Un número de ensayo: la misma semilla, y elige la referencia con quienes ella dejó afuera.
    const t = step.trial;
    const b = event.batches[t.batch - 1];
    if (!b || b.selected !== null || t.batch !== event.batches.length) throw new Error("un número de ensayo para una tanda que no lo espera");
    expect(BigInt(t.time)).toBeGreaterThanOrEqual(roundTimeOf(b.round));
    const s = selectEligible(hexToBytes(t.randomness), b.commitment, b.count, b.out, b.prizes + b.alternates);
    b.positions = s.positions;
    b.selected = s.selected;
    return { ok: true, selected: s.selected };
  }
  throw new Error("un paso sin llamada");
}

function replay(n: Night): EventV3 {
  const event = new EventV3();
  n.steps.forEach((step, i) => expect(answer(event, step), `${n.name}, paso ${i}`).toEqual(step.expect));
  return event;
}

describe("protocolo v3: las noches enteras dan lo mismo en la referencia que en el contrato", () => {
  it("están todas las noches", () => {
    expect(files).toEqual(
      [
        "charla", "el-mas-grande", "feria", "institucion", "lista-corregida", "noche-que-sale-mal", "nombre-corregido-tarde", "otra-vuelta-con-todos",
        "participaciones", "sigue-el-celular", "sin-internet", "sin-suplentes", "turnos", "un-sorteo-por-dia",
      ].map((f) => `${f}.json`),
    );
    expect(nights.filter((n) => n.file === "un-sorteo-por-dia.json")).toHaveLength(30);
  });

  it.each(nights.map(({ night }) => [night.name, night] as const))("la noche %s", (_name, n) => {
    const event = replay(n);
    // Quién ganó qué y quién quedó afuera.
    expect(event.results().map(({ batch, owners, used }) => ({ batch, owners, used }))).toEqual(n.final.batches);
    expect({ ...event.summary(), closed: event.isClosed }).toEqual({ won: n.final.won, retired: n.final.retired, closed: n.final.closed });
    // Los avisos, en orden. Un número de ensayo no publica ninguno.
    expect(event.published.map((p) => (p.topics.batch === undefined ? p.name : `${p.name}:${p.topics.batch}`))).toEqual(n.notices);
    // La lista final da la huella de cada tanda.
    const list = listOf(n);
    expect(canonicalList(list.join("\n"))).toEqual(list);
    expect(commitmentsOf(list, event.batches.map((b) => b.count)).map(bytesToHex)).toEqual(event.batches.map((b) => bytesToHex(b.commitment)));
    // Las etiquetas de cada tanda dan su programa, y nadie gana con dos participaciones a la vez.
    const labels = event.batches.map((b) => [b.batch, Array.from({ length: b.prizes }, (_, i) => `Premio ${i + 1}`)] as const);
    expect(programNotices(event, new Map(labels))).toEqual([]);
    expect(participationProblems(list, event)).toEqual([]);
  });

  it("la clave de cada día es la huella de su nombre", () => {
    for (const { night } of nights.filter((n) => n.file === "un-sorteo-por-dia.json")) {
      expect(night.steps[0]?.open?.key).toBe(bytesToHex(sha256(new TextEncoder().encode(night.name))));
    }
  });
});
