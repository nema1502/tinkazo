/**
 * Los casos de prueba del libro numerado (docs/vectors-libro.json), hechos con el módulo del sitio. Lo cargan scripts/vectores-libro.mjs, que
 * escribe el archivo, y una prueba, que comprueba que sigue igual. Quien prueba que están bien es scripts/rehacer-libro.mjs, que los rehace
 * desde la norma sin importar nada de acá.
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import v3 from "../../../docs/vectors-v3.json";
import { listHash } from "../../../src/protocol/canonical";
import { orderLines as inListOrder } from "../../../src/protocol/orden-de-la-lista";
import { basesText, bookId, bookKey, listTrouble, noteHash, noteText, openingOf, readBases, seriesName, type Bases, type Note } from "../../../src/protocol/v3/libro";
import { recount } from "../../../src/protocol/v3/rehacer-del-libro";
import { applyRule, onePerPersonWords, peopleByLine, ruleProblem, ruleWords, unreservedGroups, type Rule } from "../../../src/protocol/v3/reglas";
import { roundTimeOf } from "../../../src/protocol/v3/ronda";
import { drawHash } from "../../../src/protocol/v3/seleccion";

const ACCOUNT = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
const CONTRACT = "CDSBG27X4HTMX77XHXDIXIQYRX7IVPESHKOIRHN7ROUD3IB3D5KTWWAV";
const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const sha = (s: string): string => bytesToHex(sha256(text(s)));
/** El error, sin el resto del mensaje. */
const errorOf = (run: () => unknown): string => {
  try {
    run();
  } catch (e) {
    return (e as { code?: string }).code ?? "?";
  }
  throw new Error("tenía que fallar");
};

/** Una lista larga, como regla: de `from` a `to`, con tantas cifras, tantas participaciones y un grupo. */
interface Run {
  readonly prefix: string;
  readonly from: number;
  readonly to: number;
  readonly width: number;
  readonly entries: number;
  readonly group: string | null;
}
const run = (prefix: string, from: number, to: number, entries = 1, group: string | null = null): Run => ({ prefix, from, to, width: 4, entries, group });
const expand = (r: Run): string[] =>
  Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.prefix}${String(r.from + i).padStart(r.width, "0")}${r.group === null ? "" : ` [${r.group}]`}`).flatMap((p) =>
    r.entries === 1 ? [p] : Array.from({ length: r.entries }, (_, k) => `${p} (${k + 1}/${r.entries})`),
  );

interface Draw {
  readonly name: string;
  readonly organizer?: string;
  readonly list: readonly string[] | { readonly runs: readonly Run[] };
  readonly rule: Rule;
  readonly beacon: number;
  readonly lang?: "es" | "en";
  readonly unable?: readonly string[];
  readonly leftOut?: readonly { readonly why: string; readonly count: number }[];
  readonly notes?: readonly Note[];
}
const SMALL = ["0417 [hermanos] (1/2)", "0417 [hermanos] (2/2)", "0418 [hermanos]", "0419", "0420 (1/3)", "0420 (2/3)", "0420 (3/3)", "0421 [traslado]", "0422", "Ñandú 😀"];
const DRAWS: readonly Draw[] = [
  { name: "dos personas, sale una", list: ["Ana", "Beto"], rule: { name: "pick", places: 1 }, beacon: 0 },
  { name: "dos personas, una por sala", list: ["Ana", "Beto"], rule: { name: "split", into: ["Sala 1", "Sala 2"] }, beacon: 1, lang: "en" },
  { name: "dos personas, un lugar reservado", list: ["Ana [hermanos]", "Beto"], rule: { name: "seats", places: 1, reserved: [{ group: "hermanos", places: 1 }] }, beacon: 2 },
  { name: "pick con participaciones", list: SMALL, rule: { name: "pick", places: 3 }, beacon: 0, leftOut: [{ why: "Fuera de plazo", count: 4 }, { why: "Repetidos en el registro", count: 1 }] },
  { name: "pick con dos que no pueden", list: SMALL, rule: { name: "pick", places: 3 }, beacon: 0, unable: ["0420", "0419"] },
  { name: "split con participaciones", list: SMALL, rule: { name: "split", into: ["Sala A", "Sala B", "Sala C"] }, beacon: 3 },
  { name: "split con una que no puede", list: SMALL, rule: { name: "split", into: ["Sala A", "Sala B", "Sala C"] }, beacon: 3, unable: ["0422"] },
  { name: "seats con dos grupos", list: SMALL, rule: { name: "seats", places: 4, reserved: [{ group: "hermanos", places: 1 }, { group: "traslado", places: 1 }] }, beacon: 4, lang: "en" },
  { name: "seats con una reserva que sobra", list: SMALL, rule: { name: "seats", places: 5, reserved: [{ group: "traslado", places: 3 }] }, beacon: 4 },
  { name: "seats con quien entró por la reserva y no puede", list: SMALL, rule: { name: "seats", places: 4, reserved: [{ group: "hermanos", places: 1 }] }, beacon: 4, unable: ["0418 [hermanos]"] },
  { name: "organiza un contrato, y anula y corrige", organizer: CONTRACT, list: ["Ana", "Beto", "Carla"], rule: { name: "pick", places: 1 }, beacon: 2, notes: [{ kind: "void", number: 1, reason: "Faltaba gente en la lista", replacedBy: 3 }, { kind: "correction", number: 2, reason: "Decía dos bonos y era uno", replacedBy: null }] },
  { name: "300 renglones, pick", list: { runs: [run("P-", 1, 240), run("Q-", 1, 6, 10)] }, rule: { name: "pick", places: 25 }, beacon: 1 },
  { name: "300 renglones, split", list: { runs: [run("P-", 1, 300)] }, rule: { name: "split", into: ["1", "2", "3", "4", "5", "6", "7"] }, beacon: 2 },
  { name: "300 renglones, seats", list: { runs: [run("P-", 1, 150), run("R-", 1, 50, 2, "hermanos"), run("S-", 1, 50, 1, "traslado")] }, rule: { name: "seats", places: 60, reserved: [{ group: "hermanos", places: 20 }, { group: "traslado", places: 5 }] }, beacon: 3 },
  { name: "301 renglones, pick con todos", list: { runs: [run("P-", 1, 301)] }, rule: { name: "pick", places: 301 }, beacon: 4 },
  { name: "1.000 renglones, pick", list: { runs: [run("P-", 1, 400), run("Q-", 1, 200, 3)] }, rule: { name: "pick", places: 100 }, beacon: 0, unable: ["P-0001", "Q-0007"] },
  { name: "1.000 renglones, split", list: { runs: [run("P-", 1, 1_000)] }, rule: { name: "split", into: Array.from({ length: 12 }, (_, i) => `Mesa ${i + 1}`) }, beacon: 3, lang: "en" },
  { name: "1.000 renglones, seats", list: { runs: [run("P-", 1, 600), run("R-", 1, 150, 2, "hermanos"), run("S-", 1, 20, 5, "traslado")] }, rule: { name: "seats", places: 200, reserved: [{ group: "traslado", places: 30 }, { group: "hermanos", places: 40 }] }, beacon: 1 },
  { name: "seats con un lugar del grupo que pasa al que ya tenía, y entra otro", list: ["0417 [hermanos]", "0418 [hermanos]", "0419 [hermanos]", "0420", "0421"], rule: { name: "seats", places: 2, reserved: [{ group: "hermanos", places: 1 }] }, beacon: 2, unable: ["0417 [hermanos]"] },
  { name: "no alcanza la gente y queda un lugar vacío", list: ["Ana (1/2)", "Ana (2/2)", "Beto", "Carla"], rule: { name: "pick", places: 3 }, beacon: 1, unable: ["Ana"] },
  { name: "seats con dos grupos sin reserva", list: ["0417 [traslado]", "0418 [hermanos]", "0419 [becas]", "0420 [traslado]", "0421"], rule: { name: "seats", places: 2, reserved: [{ group: "becas", places: 1 }] }, beacon: 3 },
];

/** Una lista corta va entera. Una larga, como la huella de sus renglones unidos por comas, con las puntas. */
const numbers = (xs: readonly number[]): object => (xs.length <= 20 ? { all: xs } : { count: xs.length, first: xs.slice(0, 5), last: xs.slice(-5), sha256: sha(xs.join(",")) });
/** Unas bases ya escritas, para cambiarles algo. */
interface Written {
  lang: string;
  series: string;
  number: number;
  what: string;
  register: { total: number; left_out: { why: string; count: number }[] };
  people: number;
  lines: number;
  rule: object;
  repeats: { words: string };
  notes: object[];
}
/** Las bases como van en los casos: los mismos nombres que en su texto. */
const ruleOut = (r: Rule): object => ({ ...r });
const noteOut = (n: Note): object => ({ kind: n.kind, number: n.number, reason: n.reason, replaced_by: n.replacedBy });

function draw(d: Draw, i: number): object {
  const lines = inListOrder("runs" in d.list ? d.list.runs.flatMap(expand) : [...(d.list as readonly string[])]);
  const people = new Set(peopleByLine(lines)).size;
  const leftOut = d.leftOut ?? [];
  const bases: Bases = { lang: d.lang ?? "es", series: "Bonos 2027", number: i + 1, what: `Caso ${i + 1}: ${d.name}`, register: { total: people + leftOut.reduce((n, l) => n + l.count, 0), leftOut }, lines: lines.length, rule: d.rule, notes: d.notes ?? [] };
  const beacon = v3.beacons[d.beacon] as (typeof v3.beacons)[number];
  const sealedAt = roundTimeOf(BigInt(beacon.round)) - 60n;
  const organizer = d.organizer ?? ACCOUNT;
  const withoutReserve = unreservedGroups(d.rule, lines);
  const opening = openingOf({ organizer, bases, lines, now: sealedAt, withoutReserve });
  const published = basesText(bases);
  const got = recount({ bases: published, lines, opening, claimedSealedAt: sealedAt, signature: beacon.signature });
  if (got.says !== "adds-up") throw new Error(`${d.name}: ${JSON.stringify(got.problems)}`);
  const o = applyRule(d.rule, lines, got.order, d.unable ?? []);
  const short = o.assigned.length <= 20;
  return {
    name: d.name,
    organizer,
    list: "runs" in d.list ? d.list : lines,
    bases: { lang: bases.lang, series: bases.series, number: bases.number, what: bases.what, register: { total: bases.register.total, left_out: leftOut }, lines: lines.length, rule: ruleOut(d.rule), notes: (d.notes ?? []).map(noteOut) },
    sealed_at: Number(sealedAt),
    round: beacon.round,
    signature: beacon.signature,
    ...(d.unable ? { unable: d.unable } : {}),
    expect: {
      ...(lines.length <= 20 ? { bases_text: published } : {}),
      terms: opening.terms,
      key: opening.key,
      event_id: got.id,
      meta: opening.meta,
      list_hash: opening.listLock?.hash,
      count: lines.length,
      people,
      groups_without_reserve: withoutReserve,
      prizes: opening.first?.prizes,
      program: opening.first?.program,
      draw_hash: bytesToHex(drawHash(got.id, 1, listHash([...lines]))),
      order: numbers(got.order),
      assigned: short ? { all: o.assigned.map((a) => ({ line: a.line, person: a.person, to: a.to })) } : { count: o.assigned.length, sha256: sha(o.assigned.map((a) => `${a.line},${a.person},${a.to ?? ""}`).join("\n")) },
      waiting: numbers(o.waiting),
      repeated: numbers(o.repeated),
      vacant: o.vacant,
    },
  };
}

const ORDERS: readonly (readonly string[])[] = [
  ["Ana (10/10)", "Ana (2/10)", "Ana (1/10)", "Ana (3/10)", "Ana (4/10)", "Ana (5/10)", "Ana (6/10)", "Ana (7/10)", "Ana (8/10)", "Ana (9/10)"],
  ["Ana B", "Ana (2/2)", "Ana !", "Ana (1/2)"],
  ["😀n", "ﬁn", "Zoe", "ana", "Ñandú", "Óscar", "zoe"],
  ["07 [b] (2/2)", "07 [a]", "07 [b] (1/2)", "07"],
];
const BAD_LISTS: readonly (readonly string[])[] = [
  ["Ana"],
  ["Ana", "Ana"],
  ["Ana, La Paz", "Beto"],
  ["Ana ", "Beto"],
  ["Ana\u0301", "Beto"],
  ["A", "Beto"],
  ["07 (1/2) [h]", "07 (2/2) [h]"],
  ["Ana (1/11)", "Beto"],
  ["Ana (3/2)", "Beto"],
  ["Ana (01/2)", "Beto"],
  ["Ana (0/2)", "Beto"],
  ["Ana (2/20)", "Beto"],
  ["07 (3/2) [h]", "Beto"],
  ["07 (3/2) [h] (1/2)", "07 (3/2) [h] (2/2)"],
  ["Ana (1/2)", "Beto"],
  ["Ana (1/1)", "Beto"],
  ["Ana", "Ana (1/2)", "Ana (2/2)"],
  ["Ana\tBeto", "Carla"],
  ["Ana\u0085Beto", "Carla"],
  ["Ana\u2028Beto", "Carla"],
  ["Beto", "Ana"],
  ["Ana (2/2)", "Ana (1/2)"],
  ["Ana", "Ana\u200b"],
  ["Ana", "An\u00ada"],
  ["Ana", "Ana\u2060"],
  ["Ana", "\u202eAna"],
  ["Ana", "Ana\u2800"],
  ["Ana", "Ana\u{e0041}"],
  ["Ana", "Ana  (1/2)", "Ana  (2/2)"],
  ["Ana (1/2)", "Ana (2/2)", "Ana\u00a0(1/2)"],
  ["Ana  Quispe", "Ana Quispe"],
  ["Ana Quispe", "Ana\u3000Quispe"],
  ["Ana", "Ana\u200d"],
  ["Ana", "\ufe0fAna"],
  ["Ana (1/2)", "Ana (2/2)", "Ana \u200d(1/2)"],
  ["José", "José\u200d"],
  ["José", "José\u200d (1/2)"],
  ["Ana ❤", "Ana ❤\ufe0f"],
  ["Zoe \u00e9\u200c\u0323", "Zoe \u1eb9\u0301"],
  ["Ana (3/2)", "José", "José\u200d"],
];
/** Un paréntesis con dos números que no está al final es parte del nombre, y vale. */
const GOOD_LISTS: readonly (readonly string[])[] = [
  ["Ana (3/2) La Paz", "Beto"],
  ["Ana (1/2) y Beto", "Carla"],
  ["Ana(3/2)", "Beto"],
  ["Ana (3-2)", "Beto"],
  ["Ana [h] y (3/2) [h ]", "Beto"],
  ["Ana 👩\u200d🚀", "Beto ❤\ufe0f\u200d🔥"],
  ["Ana", "\u0dc1\u0dca\u200d\u0dbb\u0dd3"],
];
const NOTES: readonly Note[] = [
  { kind: "void", number: 3, reason: "La lista no tenía a todos", replacedBy: 4 },
  { kind: "correction", number: 12, reason: "El nombre de la sala estaba mal escrito: decía \"Sala 1\"", replacedBy: null },
];

const seats = (places: number, ...reserved: readonly (readonly [string, number])[]): Rule => ({ name: "seats", places, reserved: reserved.map(([group, n]) => ({ group, places: n })) });
const BAD_RULES: readonly (readonly [Rule, readonly string[]])[] = [
  [{ name: "pick", places: 0 }, ["Ana", "Beto"]],
  [{ name: "pick", places: 3 }, ["Ana (1/2)", "Ana (2/2)", "Beto"]],
  [{ name: "split", into: ["Sala 1"] }, ["Ana", "Beto"]],
  [{ name: "split", into: ["Sala 1", "Sala 1"] }, ["Ana", "Beto"]],
  [{ name: "split", into: ["Sala 1, Sala 2", "Sala 3"] }, ["Ana", "Beto", "Carla"]],
  [{ name: "split", into: ["1", "2", "3"] }, ["Ana", "Beto"]],
  [seats(1), ["Ana [h]", "Beto"]],
  [seats(1, ["h", 2]), ["Ana [h]", "Beto"]],
  [seats(2, ["h", 1], ["h", 1]), ["Ana [h]", "Beto"]],
  [seats(1, ["h", 1]), ["Ana [h]", "Beto[h]"]],
  [seats(1, ["h", 1]), ["Ana [h]", "Beto [h ]"]],
  [seats(1, ["h", 1]), ["Ana  [h]", "Ana [h]"]],
  [seats(1, ["h", 1]), ["Ana [h]", "Ana [z] [h]"]],
  [seats(1, ["h", 1]), ["Ana [h]", "Ana [z]"]],
  [seats(1, ["h", 1]), ["Ana", "Ana [h]"]],
  [seats(1, ["h", 1]), ["Ana [H]", "Beto"]],
  // Lo que se ve igual no vale como distinto.
  [{ name: "split", into: ["Sala ❤", "Sala ❤\ufe0f"] }, ["Ana", "Beto"]],
  [seats(2, ["❤", 1], ["❤\ufe0f", 1]), ["Ana [❤]", "Beto [❤\ufe0f]"]],
  [seats(1, ["❤", 1]), ["Ana [❤]", "Beto [❤\ufe0f]"]],
  [seats(1, ["❤", 1]), ["Ana [❤\ufe0f]", "Beto"]],
  [seats(1, ["h", 1]), ["Ana [h]", "Beto [❤]", "Carla [❤\ufe0f]"]],
  [seats(1, ["h", 1]), ["José [h]", "José\u200d [z]"]],
  [seats(1, ["h", 1]), ["José [h]", "José\u200d"]],
];

export function casos(): object {
  const good = basesText({ lang: "es", series: "Bonos 2027", number: 3, what: "Un bono", register: { total: 2, leftOut: [] }, lines: 2, rule: { name: "pick", places: 1 } });
  // Bien escritas y con algo que no vale adentro: con las mismas palabras que habría puesto el módulo.
  const changed = (change: (b: Written) => void): string => {
    const b = JSON.parse(good) as Written;
    change(b);
    b.people = b.register.left_out.reduce((n, l) => n - l.count, b.register.total);
    return JSON.stringify(b, null, 2);
  };
  const withRule = (rule: Rule) => (b: Written): void => {
    b.rule = { ...rule, words: ruleWords(rule, "es") };
  };
  const withNote = (n: Note) => (b: Written): void => {
    b.notes = [{ ...noteOut(n), hash: sha(JSON.stringify({ tag: "tinkazo-book-note/1", kind: n.kind, series: "Bonos 2027", number: n.number, reason: n.reason, replaced_by: n.replacedBy }, null, 2)) }];
  };
  const wrong: { readonly [what: string]: (b: Written) => void } = {
    "un idioma que no es": (b) => { b.lang = "pt"; b.repeats.words = onePerPersonWords("en"); },
    "el número cero": (b) => { b.number = 0; },
    "un motivo con cero personas": (b) => { b.register.left_out = [{ why: "Fuera de plazo", count: 0 }]; },
    "un motivo de más de 1.000 bytes": (b) => { b.register = { total: 3, left_out: [{ why: "ñ".repeat(501), count: 1 }] }; },
    "una sola persona": (b) => { b.register.total = 1; },
    "menos renglones que personas": (b) => { b.lines = 1; },
    "lo que se reparte vacío": (b) => { b.what = ""; },
    "la serie sin recortar": (b) => { b.series = "Bonos 2027 "; },
    "lo que se reparte con un carácter que no se ve": (b) => { b.what = "Un bo\u200bno"; },
    "un motivo con un carácter que no se ve": (b) => { b.register = { total: 3, left_out: [{ why: "Fuera de\u2060 plazo", count: 1 }] }; },
    "dos salas que se ven iguales": withRule({ name: "split", into: ["Sala 1", "Sala  1"] }),
    "un motivo vacío": (b) => { b.register = { total: 3, left_out: [{ why: "", count: 1 }] }; },
    "una sala con el nombre vacío": withRule({ name: "split", into: ["Sala 1", ""] }),
    "un grupo con el nombre vacío": withRule(seats(1, ["", 1])),
    "una nota con el motivo vacío": withNote({ kind: "void", number: 1, reason: "", replacedBy: null }),
    "una sala con una coma": withRule({ name: "split", into: ["Sala 1, Sala 2", "Sala 3"] }),
    "seats sin ninguna reserva": withRule(seats(1)),
    "dos salas con el mismo corazón": withRule({ name: "split", into: ["Sala ❤", "Sala ❤\ufe0f"] }),
    "una corrección con reemplazo": withNote({ kind: "correction", number: 1, reason: "Era uno", replacedBy: 2 }),
    "una nota de un número posterior": withNote({ kind: "void", number: 5, reason: "Faltaba gente", replacedBy: null }),
    "una nota con el motivo de más de 1.000 bytes": withNote({ kind: "void", number: 1, reason: "ñ".repeat(501), replacedBy: null }),
    "más notas que las que entran en el anuncio": (b) => {
      b.number = 2_000_000;
      b.notes = Array.from({ length: 19 }, (_, i) => {
        const n: Note = { kind: "void", number: 1_000_000 + i, reason: "x", replacedBy: null };
        return { ...noteOut(n), hash: noteHash("Bonos 2027", n) };
      });
    },
  };
  const twoReasons = basesText({ lang: "es", series: "Bonos 2027", number: 3, what: "Un bono", register: { total: 4, leftOut: ["ñ", "ó"].map((l) => ({ why: l.repeat(500), count: 1 })) }, lines: 2, rule: { name: "pick", places: 1 } });
  const bad: { readonly [what: string]: string } = {
    "un renglón de más al final": `${good}\n`,
    "sin espacios": JSON.stringify(JSON.parse(good)),
    "un campo repetido": good.replace('"number": 3,', '"number": 9,\n  "number": 3,'),
    "un campo de más": good.replace('"v": 1,', '"v": 1,\n  "x": 1,'),
    "palabras que dicen otra cosa que la regla": good.replace("Sale el primero", "Sale el último"),
    "otra cantidad de personas": good.replace('"people": 2', '"people": 3'),
    ...Object.fromEntries(Object.entries(wrong).map(([what, change]) => [what, changed(change)])),
  };
  return {
    description: "Casos del libro numerado (docs/libro-numerado.md). Los escribe scripts/vectores-libro.mjs y los rehace scripts/rehacer-libro.mjs, hecho aparte desde la norma. Una lista larga va como reglas: de `from` a `to`, con `width` cifras, su grupo y sus participaciones, y después en el orden único. Un resultado largo va como el SHA-256 de sus renglones unidos por comas, o de `renglón,persona,destino` unidos por saltos de línea, con el destino vacío si no tiene.",
    series: ["Bonos 2027", " Bonos 2027 ", "Atencio\u0301n 2027", "\ufeffBonos 2027\u00a0", "Premios 🎁", "Premios ❤\ufe0f", "ñ".repeat(40)].flatMap((raw) => [1, 10, 4_294_967_295].map((number) => ({ raw, name: seriesName(raw), number, key: bookKey(raw, number) }))),
    bad_series: ["", " ", "a\nb", "a\rb", "a\u2028b", "a\u0085b", "a\tb", "\ufeff\u00a0", "ñ".repeat(41), "a\u200bb", "a\u00adb", "\u202eab", "a\u2800b", "a\u200db", "a  b", "a\u00a0b"].map((raw) => ({ raw, error: errorOf(() => bookKey(raw, 1)) })),
    event_id: [ACCOUNT, CONTRACT].flatMap((organizer) => [1, 2].map((number) => ({ organizer, series: "Bonos 2027", number, event_id: bookId(organizer, "Bonos 2027", number) }))),
    list_order: ORDERS.map((lines) => ({ lines, ordered: inListOrder(lines) })),
    bad_lists: BAD_LISTS.map((lines) => ({ lines, trouble: listTrouble(lines) })),
    good_lists: GOOD_LISTS.map((lines) => ({ lines, trouble: listTrouble(lines) })),
    bad_rules: BAD_RULES.map(([rule, lines]) => ({ rule: ruleOut(rule), lines, problem: ruleProblem(rule, lines) })),
    notes: NOTES.map((n) => ({ series: "Bonos 2027", ...noteOut(n), text: noteText("Bonos 2027", n), hash: noteHash("Bonos 2027", n) })),
    good_bases: [
      { name: "dos motivos de 1.000 bytes cada uno", text: twoReasons, error: null },
      { name: "dos espacios en lo que se reparte", text: basesText({ lang: "es", series: "Bonos 2027", number: 3, what: "Un bono.  Vale un año", register: { total: 2, leftOut: [] }, lines: 2, rule: { name: "pick", places: 1 } }), error: null },
    ],
    bad_bases: Object.entries(bad).map(([name, t]) => ({ name, text: t, error: errorOf(() => readBases(t)) })),
    draws: DRAWS.map(draw),
  };
}
