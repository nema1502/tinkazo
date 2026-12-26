import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import vectors from "../../../docs/vectors-v3.json";
import { orderLines as inListOrder } from "../orden-de-la-lista";
import type { Seen, SeenEvent } from "./auditoria-del-libro";
import { ContractV3 } from "./contrato";
import type { OpenArgs } from "./evento";
import { uncompressG1 } from "./firma";
import { basesText, bookId, closingOf, openingOf, type Bases, type Opening } from "./libro";
import { peopleByLine, type Rule } from "./reglas";
import { roundTimeOf } from "./ronda";

/** Para las pruebas del libro: un contrato en memoria, con números públicos de verdad, y quien lo mira como si fuera la red. */
export const ORGANIZER = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
export const CLOSER = "CAYUHUWWY7XWHGFPRL7767YN44DBK2YGQFCMRZZZ3TR3YZMYMA5QFZDW";
export const SERIES = "Bonos 2027";

const [beacon] = vectors.beacons as [(typeof vectors.beacons)[number]];
export const ROUND = BigInt(beacon.round);
export const SIGNATURE_96 = hexToBytes(beacon.signature_uncompressed);
export const NUMBER_AT = roundTimeOf(ROUND);
/** A esta hora, con un minuto de margen, el contrato elige justo esa ronda. */
export const SEALED_AT = NUMBER_AT - 60n;

export const PICK: Rule = { name: "pick", places: 2 };
export const FOUR = ["A-0001", "A-0002", "A-0003", "A-0004"];

/** Unas bases que cuadran con esa lista. */
export const basesOf = (number: number, lines: readonly string[] = FOUR, more: Partial<Bases> = {}): Bases => {
  const people = new Set(peopleByLine(lines)).size;
  return { lang: "es", series: SERIES, number, what: "Un bono para cada persona que salga", register: { total: people + 3, leftOut: [{ why: "Sin el formulario firmado", count: 3 }] }, lines: lines.length, rule: PICK, ...more };
};

export class BookInMemory {
  readonly contract = new ContractV3(100_001n);
  now = SEALED_AT;
  readonly papers = new Map<number, { bases: string; lines: readonly string[] }>();

  /** Abre un número con la receta, o cambiada en lo que diga `change`. */
  open(number: number, { lines = FOUR, bases = {}, change = {}, papers = true, ...rest }: { lines?: readonly string[]; bases?: Partial<Bases>; change?: Partial<OpenArgs>; papers?: boolean } & Pick<Opening, "closer" | "margin"> = {}): ReturnType<ContractV3["open"]> {
    const b = basesOf(number, inListOrder(lines), bases);
    const args = openingOf({ organizer: ORGANIZER, bases: b, lines: inListOrder(lines), now: this.now, ...rest });
    const got = this.contract.open({ ...args, ...change, time: this.now });
    if (got.ok && papers) this.papers.set(number, { bases: basesText(b), lines: inListOrder(lines) });
    return got;
  }
  id = (number: number): string => bookId(ORGANIZER, SERIES, number);
  record(number: number): void {
    const got = this.contract.draw(this.id(number), { batch: 1, time: this.now, signature: SIGNATURE_96 });
    if (!got.ok) throw new Error(got.error);
  }
  close(number: number, by = ORGANIZER, absent: readonly number[] = []): void {
    const opened = this.contract.event(this.id(number))?.published[0];
    if (opened?.name !== "opened") throw new Error("no está abierto");
    const got = this.contract.close(this.id(number), { ...closingOf(by, opened.data.opened_at), batches: this.contract.event(this.id(number))?.batches.length ?? 0, absent, time: this.now });
    if (!got.ok) throw new Error(got.error);
  }

  look = async (id: string): Promise<Seen> => {
    const used = this.contract.durableKeyUsed(id);
    const event = this.contract.event(id);
    const opened = event?.published[0];
    if (!event || opened?.name !== "opened") return { time: this.now, used, event: null };
    const [b] = event.batches;
    const shut = event.published.find((p) => p.name === "closed");
    const d = opened.data;
    const seen: SeenEvent = {
      openedAt: d.opened_at, flags: d.flags, maxBatches: d.max_batches, devices: d.devices, notBefore: d.not_before, endsAt: d.ends_at, tailDays: d.tail_days, meta: d.meta, terms: d.terms, listLock: d.list_lock,
      batches: event.batches.length, closed: event.isClosed, absent: shut?.name === "closed" ? shut.data.absent : null,
      first: b
        ? { round: b.round, count: b.count, commitment: bytesToHex(b.commitment), prizes: b.prizes, alternates: b.alternates, selected: b.selected, randomness: b.selected ? bytesToHex(sha256(hexToBytes(beacon.signature))) : null }
        : null,
    };
    return { time: this.now, used, event: seen };
  };
  signatureOf = async (round: bigint): Promise<string | null> => (round === ROUND ? beacon.signature : null);
  papersOf = async (number: number): Promise<{ bases: string; lines: readonly string[] } | null> => this.papers.get(number) ?? null;
  audit = { organizer: ORGANIZER, series: SERIES, look: this.look, signatureOf: this.signatureOf, papersOf: this.papersOf } as const;
}

export const SIGNATURE_48 = beacon.signature;
if (bytesToHex(uncompressG1(hexToBytes(SIGNATURE_48)) ?? new Uint8Array()) !== beacon.signature_uncompressed) throw new Error("la firma de los casos no es la misma en sus dos formas");
