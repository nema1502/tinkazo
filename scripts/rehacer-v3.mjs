#!/usr/bin/env node
// Rehace los sorteos del protocolo v3 desde los argumentos de sus llamadas, sin nada del proyecto.
//
//   node scripts/rehacer-v3.mjs docs/vectors-v3.json contracts/raffle-v3/noches docs/vectors-v3-azar.jsonl
//
// Es la tercera cuenta: el contrato (Rust) y la referencia (src/protocol/v3) son las otras dos. Está escrita aparte, leyendo
// docs/protocolo-v3.md y no el código, y no importa nada del repositorio ni de afuera: solo lo que trae Node. Por eso sirve
// para notar un error que las otras dos compartan. Lee los pasos que pasaron, rehace el número del evento, la huella de cada
// tanda, quiénes quedaron afuera, la semilla y los elegidos, y los compara con lo que dicen los casos. No comprueba qué
// llamadas tenían que fallar ni verifica la firma de drand: eso lo hacen las otras dos.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const sha = (...parts) => createHash("sha256").update(Buffer.concat(parts)).digest();
const text = (s) => Buffer.from(s, "utf8");
const hex = (s) => Buffer.from(s, "hex");
const be32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/** §5.1: la dirección escrita (G o C) como valor de contrato, en XDR. */
export function addressXdr(address) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of address) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const raw = Buffer.from(Array.from({ length: 33 }, (_, i) => parseInt(bits.slice(8 * i, 8 * i + 8), 2)));
  const body = raw.subarray(1);
  if (raw[0] === 48) return Buffer.concat([be32(18), be32(0), be32(0), body]);
  if (raw[0] === 16) return Buffer.concat([be32(18), be32(1), body]);
  throw new Error(`una dirección que no es de cuenta ni de contrato: ${address}`);
}

/** §5.1: el número del evento. La bandera 2 es la de la clave durable. */
export const eventNumber = (organizer, key, flags) => sha(text((flags & 2) !== 0 ? "tinkazo-v3/durable" : "tinkazo-v3/evento"), addressXdr(organizer), hex(key));

/** §6: la huella de quienes llegan desde la tanda 2, con su sal. */
export const arrivalsHash = (names, salt) => sha(text("tinkazo-v3/llegan"), hex(salt), text(names.join("\n")));

/** §7.2: la huella con que se elige, distinta en cada evento y en cada tanda. */
export const drawHash = (id, batch, commitment) => sha(text("tinkazo-v3/cuenta"), id, be32(batch), commitment);

/** §7.2: los elegidos, escribiendo entera la lista de quienes pueden salir. */
export function choose(seed, id, batch, commitment, count, out, places) {
  const can = [];
  for (let line = 0; line < count; line++) if (!out.has(line)) can.push(line);
  const x = drawHash(id, batch, commitment);
  const chosen = new Set();
  for (let ctr = 0; chosen.size < places; ctr++) {
    const h = sha(seed, x, be32(ctr));
    chosen.add(can[Number(h.readBigUInt64BE(0) % BigInt(can.length))]);
  }
  return [...chosen];
}

/** Lo mismo cuando la lista es enorme: cuenta desde la posición, sin escribirla. */
function chooseLong(seed, id, batch, commitment, count, out, places) {
  const x = drawHash(id, batch, commitment);
  const sorted = [...out].sort((a, b) => a - b);
  const eligible = BigInt(count - sorted.length);
  const chosen = new Set();
  for (let ctr = 0; chosen.size < places; ctr++) {
    let line = Number(sha(seed, x, be32(ctr)).readBigUInt64BE(0) % eligible);
    for (const gone of sorted) if (gone <= line) line++;
    chosen.add(line);
  }
  return [...chosen];
}

/** §6 de la v2: la firma comprimida, y de ella la semilla. */
const HALF = BigInt("0x0d0088f51cbff34d258dd3db21a5d66bb23ba5c279c2895fb39869507b587b120f55ffff58a9ffffdcff7fffffffd555");
export function seedOf(signature96) {
  const s = hex(signature96);
  const short = Buffer.from(s.subarray(0, 48));
  short[0] |= 0x80 | (BigInt(`0x${s.subarray(48).toString("hex")}`) > HALF ? 0x20 : 0);
  return sha(short);
}

/** §8.2: cuántos suplentes se llamaron con esas ausencias. */
function calledWith(prizes, alternates, absent) {
  const holders = Array.from({ length: prizes }, (_, p) => p);
  let called = 0;
  for (const place of absent) {
    const prize = holders.indexOf(place);
    if (prize < 0) throw new Error("una ausencia que no vale");
    holders[prize] = called < alternates ? prizes + called++ : null;
  }
  return called;
}

/**
 * Rehace un evento desde sus pasos. `signatureOf(ronda)` da la firma de una ronda nombrada por su número. Devuelve cuántas
 * tandas comparó y lo que no dio.
 */
export function replay(event, signatureOf = () => undefined) {
  const problems = [];
  const batches = [];
  const won = new Set();
  const retired = new Set();
  let id = null;
  let compared = 0;
  const same = (what, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${event.name}, ${what}: da ${JSON.stringify(got)?.slice(0, 120)} y los casos dicen ${JSON.stringify(want)?.slice(0, 120)}`);
  };
  const draw = (b, seed) => {
    const places = b.prizes + b.alternates;
    b.selected = (b.count > 100_000 ? chooseLong : choose)(seed, id, b.number, b.commitment, b.count, b.out, places);
  };
  const seal = (a, number, expect) => {
    const last = batches.at(-1);
    if (last) {
      if (!last.selected) draw(last, seedOf(a.prev_signature ?? signatureOf(a.prev_round)));
      for (const line of last.selected.slice(0, last.prizes + calledWith(last.prizes, last.alternates, a.absent))) won.add(line);
      for (const line of a.retire) retired.add(line);
    }
    const count = (last?.count ?? 0) + a.add_count;
    const commitment = !last ? hex(a.add_hash) : a.add_count === 0 ? last.commitment : sha(text("tinkazo-v3/suma"), last.commitment, hex(a.add_hash), be32(count));
    const out = new Set(a.pool === "everyone" ? retired : [...won, ...retired]);
    batches.push({ number, prizes: a.prizes, alternates: a.alternates, count, commitment, out, selected: null });
    same(`tanda ${number}, cantidad`, count, expect.count ?? count);
    same(`tanda ${number}, huella`, commitment.toString("hex"), expect.commitment ?? commitment.toString("hex"));
    if (expect.out) same(`tanda ${number}, afuera`, [...out].sort((x, y) => x - y), expect.out);
  };
  const drawn = (number, seed, selected) => {
    const b = batches[number - 1];
    draw(b, seed);
    compared++;
    same(`tanda ${number}, elegidos`, b.selected, selected);
  };
  for (const step of event.steps) {
    if (step.expect.ok !== true) continue;
    if (step.open) {
      id = eventNumber(step.open.organizer, step.open.key, step.open.flags);
      if (step.published) same("número del evento", id.toString("hex"), step.published[0].topics.id);
      if (step.open.first) seal(step.open.first, 1, step.expect.first ?? {});
    } else if (step.seal) {
      seal(step.seal, step.seal.batch, step.expect);
      if (step.signature_uncompressed) drawn(step.seal.batch, seedOf(step.signature_uncompressed), step.expect.selected);
    } else if (step.draw) drawn(step.draw.batch, seedOf(step.draw.signature_uncompressed ?? signatureOf(step.draw.round)), step.expect.selected);
    else if (step.trial) drawn(step.trial.batch, hex(step.trial.randomness), step.expect.selected);
  }
  // Lo que quedó escrito al final: las tandas grabadas con la firma que trae el sello siguiente se comparan acá.
  for (const b of event.final?.batches ?? []) {
    const mine = batches[b.batch - 1]?.selected ?? [];
    same(`tanda ${b.batch}, lugares usados`, mine.slice(0, b.used.length), b.used);
  }
  return { problems, compared };
}

/** Los eventos de un archivo o una carpeta: los casos, las noches o los eventos al azar. */
function eventsOf(path) {
  if (statSync(path).isDirectory()) return readdirSync(path).sort().flatMap((f) => JSON.parse(readFileSync(join(path, f), "utf8")));
  const raw = readFileSync(path, "utf8");
  if (path.endsWith(".jsonl")) return raw.split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l));
  return JSON.parse(raw);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  if (paths.length === 0) {
    console.error("Uso: node scripts/rehacer-v3.mjs <docs/vectors-v3.json> [carpeta de noches] [eventos.jsonl]");
    process.exit(2);
  }
  let bad = 0;
  const signatures = new Map();
  for (const path of paths) {
    let events = eventsOf(path);
    let extra = 0;
    if (!Array.isArray(events)) {
      const v = events;
      for (const b of v.beacons) signatures.set(b.round, b.signature_uncompressed);
      for (const c of v.event_id) if (eventNumber(c.organizer, c.key, c.durable ? 2 : 0).toString("hex") !== c.event_id) bad++;
      for (const c of v.draw_hash ?? []) {
        extra++;
        if (drawHash(hex(c.event_id), c.batch, hex(c.commitment)).toString("hex") !== c.draw_hash) {
          bad++;
          console.log(`NO DA draw_hash, tanda ${c.batch} de ${c.event_id}`);
        }
      }
      for (const c of v.arrivals ?? []) {
        extra++;
        if (arrivalsHash(c.names, c.salt).toString("hex") !== c.add_hash) {
          bad++;
          console.log(`NO DA arrivals: ${c.names.join(", ")}`);
        }
      }
      events = v.events;
    }
    let compared = 0;
    for (const e of events) {
      const r = replay(e, (round) => signatures.get(round));
      compared += r.compared;
      bad += r.problems.length;
      for (const p of r.problems.slice(0, 5)) console.log(`NO DA ${p}`);
    }
    console.log(`${path}: ${events.length} eventos, ${compared} tandas rehechas${extra ? ` y ${extra} huellas sueltas` : ""}.`);
  }
  console.log(bad === 0 ? "Todo da lo mismo." : `${bad} cosas no dan.`);
  process.exit(bad === 0 ? 0 : 1);
}
