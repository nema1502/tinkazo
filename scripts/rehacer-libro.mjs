#!/usr/bin/env node
// Rehace los casos del libro numerado desde la norma, sin nada del proyecto.
//
//   node scripts/rehacer-libro.mjs [docs/vectors-libro.json]
//
// Es la segunda cuenta: la primera es src/protocol/v3 (libro.ts y reglas.ts). Está escrita leyendo docs/libro-numerado.md y
// docs/protocolo-v3.md y no el código, y no importa nada del repositorio ni de afuera, solo lo que trae Node. No verifica la firma de
// drand: usa la semilla que sale de ella. Los números entre paréntesis son las secciones de la norma del libro.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const utf8 = (s) => Buffer.from(s, "utf8");
const sha = (...parts) => createHash("sha256").update(Buffer.concat(parts.map((p) => (typeof p === "string" ? utf8(p) : p)))).digest();
const hex = (b) => b.toString("hex");
const be32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

/* ---------------------------------------------------- (2) la clave */

const CONTROL = (c) => c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
const printable = (s) =>
  [...s].every((ch) => {
    const c = ch.codePointAt(0);
    return !CONTROL(c) && !(c >= 0xd800 && c <= 0xdfff);
  });
/** Lo que no se ve, con los números de la tabla de (3). */
const UNSEEN = [0xad, 0x34f, 0x61c, [0x115f, 0x1160], [0x17b4, 0x17b5], [0x180b, 0x180f], 0x200b, [0x200e, 0x200f], [0x202a, 0x202e], [0x2060, 0x206f], 0x2800, 0x3164, [0xfe00, 0xfe0d], 0xfeff, 0xffa0, [0xfff0, 0xfffc], [0x1bca0, 0x1bca3], [0x1d173, 0x1d17a], [0xe0000, 0xe0fff]].map((x) => (Array.isArray(x) ? x : [x, x]));
const SPACES = [0x20, 0xa0, 0x1680, 0x202f, 0x205f, 0x3000];
const isSpace = (c) => SPACES.includes(c) || (c >= 0x2000 && c <= 0x200a);
const JOINS = [0x200c, 0x200d, 0xfe0e, 0xfe0f];
const points = (s) => [...s].map((ch) => ch.codePointAt(0));
/** (3) Nada escondido: ni un carácter que no se ve, ni uno de los cuatro que unen después de uno de ASCII o al principio. */
const inSight = (s) => points(s).every((c, i, all) => !UNSEEN.some(([a, b]) => c >= a && c <= b) && !(JOINS.includes(c) && (i === 0 || all[i - 1] < 0x80)));
/** (3) El único espacio es el común, y de a uno. */
const oneSpace = (s) => points(s).every((c, i, all) => !isSpace(c) || (c === 0x20 && all[i - 1] !== 0x20));
/** (3) Cómo se ve una persona, una sala o un grupo. */
const look = (s) => String.fromCodePoint(...points(s).filter((c) => !JOINS.includes(c))).normalize("NFC");
/** (3) y (5) Si dos de estos nombres se ven iguales. */
const twins = (names) => new Set(names.map(look)).size < names.length;

function oneLine(raw, max, code) {
  if (typeof raw !== "string" || !printable(raw)) throw new Error(code);
  const clean = raw.normalize("NFC").trim();
  if (clean === "" || utf8(clean).length > max || !inSight(clean)) throw new Error(code);
  return clean;
}
function nameOf(raw, code) {
  const clean = oneLine(raw, 80, code);
  if (!oneSpace(clean)) throw new Error(code);
  return clean;
}
export const seriesOf = (raw) => nameOf(raw, "bad-series");
export const keyOf = (series, number) => sha(["tinkazo-series/1", seriesOf(series), String(number)].join("\n"));

/** El número durable (§5.1 del protocolo): la etiqueta, la dirección en XDR y la clave. */
export function eventOf(organizer, key) {
  let bits = "";
  for (const c of organizer) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0");
  const raw = Buffer.from(bits.slice(0, 33 * 8).match(/.{8}/g).map((x) => parseInt(x, 2)));
  const kind = organizer[0] === "G" ? [be32(18), be32(0), be32(0)] : [be32(18), be32(1)];
  return sha("tinkazo-v3/durable", ...kind, raw.subarray(1), key);
}

/* ---------------------------------------------------- (3) la lista */

/** La persona, su `k` y su `m`. Sin participaciones, `k` y `m` son 0. */
function parts(line) {
  const m = /^(.+) \(([1-9]|10)\/([1-9]|10)\)$/su.exec(line);
  return m && Number(m[2]) <= Number(m[3]) ? { person: m[1], k: Number(m[2]), m: Number(m[3]) } : { person: line, k: 0, m: 0 };
}
export const ordered = (lines) =>
  [...lines].sort((a, b) => {
    const [x, y] = [parts(a), parts(b)];
    return Buffer.compare(utf8(x.person), utf8(y.person)) || x.k - y.k;
  });
function groupOf(person) {
  const m = /^(.+) \[([^[\]]+)\]$/su.exec(person);
  return m && m[2] === m[2].trim() ? { base: m[1], group: m[2] } : null;
}
const looksLikeEntries = (s) => / \([0-9]+\/[0-9]+\)$/.test(s);

/** Qué le falta a una lista, en el orden en que la norma lo pide. */
export function trouble(lines) {
  if (lines.length < 2) return "too-few";
  if (lines.length > 100_000) return "too-many";
  if (new Set(lines).size !== lines.length || lines.some((l) => l.includes(",") || l.includes("\n") || l.length < 2 || l !== l.normalize("NFC").trim() || !printable(l) || !inSight(l) || !oneSpace(l))) return "not-clean";
  const people = new Map();
  for (const l of lines) {
    const p = parts(l);
    if (p.k === 0 && looksLikeEntries(l)) return "bad-entries";
    if (looksLikeEntries(groupOf(p.person)?.base ?? "")) return "bad-entries";
    people.set(p.person, [...(people.get(p.person) ?? []), p]);
  }
  if (twins([...people.keys()])) return "same-look";
  for (const all of people.values()) {
    const m = all.length;
    const alone = m === 1 && all[0].k === 0;
    const whole = m > 1 && all.every((p) => p.m === m) && new Set(all.map((p) => p.k)).size === m;
    if (!alone && !whole) return "missing-entries";
  }
  return ordered(lines).every((l, i) => l === lines[i]) ? null : "not-in-order";
}

/* ------------------------------------------- (4), (5) y (7) las bases */

const WORDS = {
  es: {
    pick: (n) => (n === 1 ? "Sale el primero del orden. Si no puede, entra el que sigue." : `Salen los primeros ${n} del orden. Si alguien no puede, entra el que sigue.`),
    split: (rooms) => `Todos se reparten por turno, siguiendo el orden, entre: ${rooms}. Quien tiene más participaciones suele salir antes en el orden, y por eso la chance de cada lugar puede no ser igual para todos. Si alguien no puede, nadie cambia de lugar.`,
    kept: "para",
    seats: (n, kept) => `Lugares: ${n}. Primero se llenan los reservados, siguiendo el orden: ${kept}. El resto es para los que siguen, tengan grupo o no. Un lugar reservado que sobra pasa al resto. Si alguien no puede, se lo saca y se lee el orden de nuevo. Un lugar reservado pasa al que sigue de su grupo, aunque ya tenga uno del resto. Un lugar del resto que queda libre pasa al que sigue del orden, tenga grupo o no.`,
    once: "Una persona sale una sola vez. Si vuelve a salir con otra de sus participaciones, se saltea y se sigue.",
    late: "Si el número público no sale en 7 días, este número del libro se anula con una nota en otro que se abra después. Con esa nota sigue anulado aunque el número público aparezca más tarde.",
    order: "El comprobante muestra el orden completo de la lista, y ese orden todavía no es el resultado. El resultado sale de leerlo con la regla.",
  },
  en: {
    pick: (n) => (n === 1 ? "The first in the order is selected. If they cannot, the next one steps in." : `The first ${n} in the order are selected. If someone cannot, the next one steps in.`),
    split: (rooms) => `Everyone is shared out in turn, following the order, among: ${rooms}. Someone with more entries usually comes up earlier in the order, so the chance of each place may not be the same for everyone. If someone cannot, nobody changes place.`,
    kept: "for",
    seats: (n, kept) => `Places: ${n}. The reserved ones are filled first, following the order: ${kept}. The rest go to whoever comes next, with or without a group. A reserved place left over joins the rest. If someone cannot, they are taken out and the order is read again. A reserved place passes to the next one of that group, even if they already have one of the rest. One of the rest that becomes free passes to the next one in the order, with or without a group.`,
    once: "A person is selected only once. If another of their entries comes up, it is skipped and the draw goes on.",
    late: "If the public number does not come out within 7 days, this number of the book is voided with a note in another one opened later. With that note it stays void even if the public number appears afterwards.",
    order: "The receipt shows the full order of the list, and that order is not the result yet. The result comes from reading it with the rule.",
  },
};
const write = (o) => JSON.stringify(o, null, 2);

export const noteText = (series, n) => write({ tag: "tinkazo-book-note/1", kind: n.kind, series, number: n.number, reason: n.reason, replaced_by: n.replaced_by });

/** El texto de unas bases, a partir de lo que decide quien organiza. */
export function basesText(b) {
  const w = WORDS[b.lang];
  const rule = {
    pick: (r) => ({ name: "pick", places: r.places, words: w.pick(r.places) }),
    split: (r) => ({ name: "split", into: r.into, words: w.split(r.into.join(", ")) }),
    seats: (r) => ({ name: "seats", places: r.places, reserved: r.reserved.map(({ group, places }) => ({ group, places })), words: w.seats(r.places, r.reserved.map((x) => `${x.places} ${w.kept} ${x.group}`).join(", ")) }),
  }[b.rule.name](b.rule);
  return write({
    v: 1,
    lang: b.lang,
    series: seriesOf(b.series),
    number: b.number,
    what: b.what,
    register: { total: b.register.total, left_out: b.register.left_out.map(({ why, count }) => ({ why, count })) },
    people: b.register.left_out.reduce((n, l) => n - l.count, b.register.total),
    lines: b.lines,
    order: { name: "whole-order", words: w.order },
    rule,
    repeats: { name: "one-per-person", words: w.once },
    if_no_number: { name: "void", wait_days: 7, words: w.late },
    notes: b.notes.map((n) => ({ kind: n.kind, number: n.number, reason: n.reason, replaced_by: n.replaced_by, hash: hex(sha(noteText(seriesOf(b.series), n))) })),
  });
}

/** (6) y (7) El texto con que se abre: la serie, el número, y a cuáles anula o corrige. */
export function metaOf(b) {
  const numbers = (kind) => b.notes.filter((n) => n.kind === kind).map((n) => n.number).sort((x, y) => x - y).join(",");
  const [voids, corrects] = [numbers("void"), numbers("correction")];
  return `${seriesOf(b.series)} #${b.number}${voids && ` anula ${voids}`}${corrects && ` corrige ${corrects}`}`;
}

const whole = (n, from = 1, to = Number.MAX_SAFE_INTEGER) => Number.isInteger(n) && n >= from && n <= to;
/** Un nombre de sala o de grupo: ya limpio, de 80 bytes como mucho. */
const isName = (s) => {
  try {
    return nameOf(s, "") === s;
  } catch {
    return false;
  }
};

/** (5) Por qué no vale una regla sola, o null. */
function ruleAlone(r) {
  if (r.name === "split") return r.into.length < 2 || twins(r.into) || r.into.some((s) => s.includes(",")) ? "bad-rooms" : null;
  if (!whole(r.places)) return "bad-places";
  if (r.name === "pick") return null;
  const groups = r.reserved.map((x) => x.group);
  const wrong = groups.length === 0 || twins(groups) || groups.some((g) => /[[\]]/.test(g) || g !== g.trim() || g === "") || r.reserved.some((x) => !whole(x.places));
  return wrong || r.reserved.reduce((n, x) => n + x.places, 0) > r.places ? "bad-reserves" : null;
}
/** (5) Por qué no vale para esa lista, en el orden de la norma, o null. */
export function ruleTrouble(r, lines) {
  const alone = ruleAlone(r);
  if (alone) return alone;
  const people = [...new Set(lines.map((l) => parts(l).person))];
  if ((r.name === "split" ? r.into.length : r.places) > people.length) return "more-places-than-people";
  if (r.name !== "seats") return null;
  const split = people.map((p) => (/[[\]]/.test(p) ? groupOf(p) : { base: p, group: null }));
  if (split.some((s) => s === null || /[[\]]/.test(s.base) || s.base !== s.base.trim())) return "bad-group-on-the-list";
  if (twins([...new Set([...split.map((s) => s.group), ...r.reserved.map((x) => x.group)])].filter((g) => g !== null))) return "bad-group-on-the-list";
  if (twins(split.map((s) => s.base))) return "person-in-two-groups";
  return r.reserved.every((x) => split.some((s) => s.group === x.group)) ? null : "group-not-on-the-list";
}
/** (5) Los grupos de la lista sin reserva, que quien organiza confirma antes de abrir. */
const withoutReserve = (r, lines) =>
  r.name !== "seats" ? [] : [...new Set(lines.map((l) => groupOf(parts(l).person)?.group).filter((g) => g !== undefined))].filter((g) => !r.reserved.some((x) => x.group === g));

/** (4) Qué tiene de malo un texto que dice ser unas bases, o null. */
export function basesTrouble(text) {
  if (utf8(text).length > 20_000) return "bases-too-long";
  let b;
  try {
    b = JSON.parse(text);
    if (b.lang !== "es" && b.lang !== "en") return "bad-text";
    if (!whole(b.number, 1, 0xffff_ffff)) return "bad-number";
    const { total, left_out: out } = b.register;
    if (!whole(total) || out.some((l) => !whole(l.count))) return "bad-register";
    for (const l of out) oneLine(l.why, 1_000, "bad-register");
    const people = out.reduce((n, l) => n - l.count, total);
    if (people < 2 || !whole(b.lines) || b.lines < people) return "bad-register";
    for (const n of b.notes) {
      oneLine(n.reason, 1_000, "bad-note");
      if (!["void", "correction"].includes(n.kind) || !whole(n.number, 1, b.number - 1)) return "bad-note";
      if (n.replaced_by !== null && (n.kind !== "void" || !whole(n.replaced_by, n.number + 1, b.number))) return "bad-note";
    }
    if (b.notes.length > 50 || new Set(b.notes.map((n) => `${n.kind} ${n.number}`)).size < b.notes.length) return "bad-note";
    if (utf8(metaOf(b)).length > 160) return "bad-note";
    oneLine(b.what, 1_000, "bad-text");
    if (!["pick", "split", "seats"].includes(b.rule.name)) return "bad-rule";
    if (!(b.rule.into ?? (b.rule.reserved ?? []).map((x) => x.group)).every(isName) || ruleAlone(b.rule)) return "bad-rule";
    return basesText(b) === text ? null : "bases-not-as-written";
  } catch (e) {
    return /^bad-[a-z]+$/.test(e.message) ? e.message : "bases-not-as-written";
  }
}

/* ---------------------------------------------- (5) leer el orden */

/** El orden completo (§7.2 y §7.3 del protocolo), con todos adentro. */
export function wholeOrder(seed, id, commitment, count) {
  const x = sha("tinkazo-v3/cuenta", id, be32(1), commitment);
  const order = new Set();
  for (let ctr = 0; order.size < count; ctr++) order.add(Number(sha(seed, x, be32(ctr)).readBigUInt64BE(0) % BigInt(count)));
  return { x, order: [...order] };
}

export function read(rule, lines, order, unable = []) {
  const person = (line) => parts(lines[line]).person;
  const came = new Map();
  const repeated = [];
  for (const line of order) came.has(person(line)) ? repeated.push(line) : came.set(person(line), line);
  const queue = [...came.values()];
  const can = (line) => !unable.includes(person(line));
  if (rule.name === "split") {
    const assigned = queue.map((line, i) => ({ line, person: person(line), to: rule.into[i % rule.into.length] })).filter((a) => can(a.line));
    return { assigned, waiting: [], repeated, vacant: 0 };
  }
  const left = queue.filter(can);
  const given = new Map();
  for (const { group, places } of rule.reserved ?? []) {
    let free = places;
    for (const line of left) if (free > 0 && groupOf(person(line))?.group === group) free -= given.set(line, group) && 1;
  }
  for (const line of left) if (given.size < rule.places && !given.has(line)) given.set(line, null);
  return {
    assigned: left.filter((l) => given.has(l)).map((line) => ({ line, person: person(line), to: given.get(line) })),
    waiting: left.filter((l) => !given.has(l)),
    repeated,
    vacant: rule.places - given.size,
  };
}

/* ------------------------------------------------------ comparar */

const short = (xs) => (xs.length <= 20 ? { all: xs } : { count: xs.length, first: xs.slice(0, 5), last: xs.slice(-5), sha256: hex(sha(xs.join(","))) });
const linesOf = (list) =>
  Array.isArray(list)
    ? list
    : ordered(
        list.runs.flatMap((r) => {
          const out = [];
          for (let n = r.from; n <= r.to; n++) {
            const p = `${r.prefix}${String(n).padStart(r.width, "0")}${r.group === null ? "" : ` [${r.group}]`}`;
            if (r.entries === 1) out.push(p);
            else for (let k = 1; k <= r.entries; k++) out.push(`${p} (${k}/${r.entries})`);
          }
          return out;
        }),
      );

/** Lo que da un sorteo entero, con los mismos campos que `expect`. */
export function redraw(d) {
  const lines = linesOf(d.list);
  const text = basesText(d.bases);
  const key = keyOf(d.bases.series, d.bases.number);
  const id = eventOf(d.organizer, key);
  const commitment = sha(lines.join("\n"));
  // La ronda que elige el contrato, con un margen de 60 segundos (§4.1 del protocolo).
  const round = Math.ceil((d.sealed_at + 60 - 1692803367) / 3) + 1;
  if (round !== d.round) throw new Error(`la ronda es ${round}`);
  const { x, order } = wholeOrder(sha(Buffer.from(d.signature, "hex")), id, commitment, lines.length);
  const out = read(d.bases.rule, lines, order, d.unable);
  const labels = ["Orden completo"];
  return {
    ...(lines.length <= 20 ? { bases_text: text } : {}),
    terms: hex(sha(text)),
    key: hex(key),
    event_id: hex(id),
    meta: metaOf(d.bases),
    list_hash: hex(commitment),
    count: lines.length,
    people: new Set(lines.map((l) => parts(l).person)).size,
    groups_without_reserve: withoutReserve(d.bases.rule, lines),
    prizes: labels.length,
    program: hex(sha(labels.join("\n"))),
    draw_hash: hex(x),
    order: short(order),
    assigned: out.assigned.length <= 20 ? { all: out.assigned } : { count: out.assigned.length, sha256: hex(sha(out.assigned.map((a) => `${a.line},${a.person},${a.to ?? ""}`).join("\n"))) },
    waiting: short(out.waiting),
    repeated: short(out.repeated),
    vacant: out.vacant,
  };
}

/** Compara todos los casos. Devuelve cuántos miró y lo que no da. */
export function check(v) {
  const problems = [];
  let compared = 0;
  const same = (what, got, want) => {
    compared++;
    if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${what}: da ${JSON.stringify(got)?.slice(0, 160)} y los casos dicen ${JSON.stringify(want)?.slice(0, 160)}`);
  };
  for (const c of v.series) same(`serie ${JSON.stringify(c.raw)} ${c.number}`, [seriesOf(c.raw), hex(keyOf(c.raw, c.number))], [c.name, c.key]);
  for (const c of v.bad_series) {
    let error = null;
    try {
      seriesOf(c.raw);
    } catch (e) {
      error = e.message;
    }
    same(`serie mala ${JSON.stringify(c.raw)}`, error, c.error);
  }
  for (const c of v.event_id) same(`evento ${c.organizer} ${c.number}`, hex(eventOf(c.organizer, keyOf(c.series, c.number))), c.event_id);
  for (const c of v.list_order) same(`orden de ${c.lines[0]}`, ordered(c.lines), c.ordered);
  for (const c of v.bad_lists) same(`lista ${c.lines.join("|")}`, trouble(c.lines), c.trouble);
  for (const c of v.good_lists) same(`lista ${c.lines.join("|")}`, [trouble(c.lines), c.trouble], [null, null]);
  for (const c of v.bad_rules) same(`regla ${JSON.stringify(c.rule)} con ${c.lines.join("|")}`, ruleTrouble(c.rule, c.lines), c.problem);
  for (const c of v.notes) same(`nota del ${c.number}`, [noteText(c.series, c), hex(sha(noteText(c.series, c)))], [c.text, c.hash]);
  for (const c of v.good_bases) same(`bases con ${c.name}`, [basesTrouble(c.text), c.error], [null, null]);
  for (const c of v.bad_bases) same(`bases con ${c.name}`, basesTrouble(c.text), c.error);
  for (const d of v.draws) {
    same(`${d.name}, la lista`, trouble(linesOf(d.list)), null);
    same(`${d.name}, la regla`, ruleTrouble(d.bases.rule, linesOf(d.list)), null);
    same(`${d.name}, las bases`, basesTrouble(basesText(d.bases)), null);
    const got = redraw(d);
    for (const field of new Set([...Object.keys(got), ...Object.keys(d.expect)])) same(`${d.name}, ${field}`, got[field], d.expect[field]);
  }
  return { compared, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] ?? fileURLToPath(new URL("../docs/vectors-libro.json", import.meta.url));
  const { compared, problems } = check(JSON.parse(readFileSync(path, "utf8")));
  for (const p of problems) console.log(`NO DA ${p}`);
  console.log(problems.length === 0 ? `${compared} cosas rehechas, y todas dan lo mismo.` : `${problems.length} de ${compared} no dan.`);
  process.exit(problems.length === 0 ? 0 : 1);
}
