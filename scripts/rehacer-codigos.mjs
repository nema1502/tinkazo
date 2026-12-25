#!/usr/bin/env node
// Rehace los casos de la lista con códigos sin nada del proyecto.
//
//   node scripts/rehacer-codigos.mjs docs/vectors-codigos.json
//
// Es la segunda cuenta: la primera es src/protocol/codigos.ts. Está escrita aparte, leyendo docs/lista-con-codigos.md y no el
// código, y solo usa lo que trae Node. Sirve para notar un error de la primera, o algo que el documento no dice.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const sha = (...parts) => createHash("sha256").update(Buffer.concat(parts)).digest();
const text = (s) => Buffer.from(s, "utf8");
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Sección 1: lo que se saca de las puntas. */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const EDGES = new Set([...range(0x09, 0x0d), 0x20, 0xa0, 0x1680, ...range(0x2000, 0x200a), 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff]);

/** Sección 1: el nombre, o por qué no vale. */
export function nameOf(raw) {
  const points = [...raw].map((c) => c.codePointAt(0));
  if (points.some((p) => p === 0x0a || p === 0x0d)) return { reason: "line-break" };
  if (points.some((p) => p >= 0xd800 && p <= 0xdfff)) return { reason: "broken-text" };
  const letters = [...raw.normalize("NFC")];
  while (letters.length && EDGES.has(letters[0].codePointAt(0))) letters.shift();
  while (letters.length && EDGES.has(letters[letters.length - 1].codePointAt(0))) letters.pop();
  return letters.length ? { name: letters.join("") } : { reason: "empty-name" };
}

/** Sección 1: el código, leyendo los 160 bits como un texto de ceros y unos. */
export function codeOf(raw, salt) {
  const { name, reason } = nameOf(raw);
  if (reason) return { reason };
  if (salt.length !== 32 || [...salt].some((c) => !"0123456789abcdef".includes(c))) return { reason: "bad-salt" };
  const digest = sha(text("tinkazo-codigo/1"), Buffer.from([0x0a]), text(name), Buffer.from([0x0a]), Buffer.from(salt, "hex"));
  const bits = [...digest.subarray(0, 20)].map((b) => b.toString(2).padStart(8, "0")).join("");
  return { code: Array.from({ length: 32 }, (_, i) => LETTERS[parseInt(bits.slice(5 * i, 5 * i + 5), 2)]).join("") };
}

/** Secciones 2 y 3: los renglones de esas personas (un código o un nombre, y sus chances), en orden. */
export function linesOf(people) {
  const all = people.flatMap(({ who, chances }) =>
    chances === 1 ? [{ who, k: 0, m: 0, line: who }] : Array.from({ length: chances }, (_, i) => ({ who, k: i + 1, m: chances, line: `${who} (${i + 1}/${chances})` })),
  );
  return all.sort(inOrder).map((r) => r.line);
}

const inOrder = (a, b) => Buffer.compare(text(a.who), text(b.who)) || a.k - b.k || a.m - b.m;

const SELECTORS = new Set([...range(0xfe00, 0xfe0f), ...range(0xe0100, 0xe01ef)]);

/** Sección 2: con qué se comparan dos nombres para saber si son la misma persona. */
export function keyOf(raw) {
  // Primero salen los selectores que no se ven, y lo que queda se vuelve a pasar por la sección 1.
  const shown = [...raw].filter((c) => !SELECTORS.has(c.codePointAt(0))).join("");
  const name = nameOf(shown).name ?? "";
  const plain = [...name.normalize("NFKD")].filter((c) => (c < "\u0300" || c > "\u036f") && !/\p{Me}/u.test(c)).join("").toLowerCase().toUpperCase();
  if (![...plain].some((c) => /\p{L}|\p{Nd}/u.test(c))) return name;
  let key = "";
  let gap = false;
  for (const c of plain) {
    if (!/[\p{L}\p{M}\p{Nd}]/u.test(c)) gap = true;
    else {
      const last = [...key].at(-1) ?? "";
      key += gap && /\p{Nd}/u.test(last) && /\p{Nd}/u.test(c) ? ` ${c}` : c;
      gap = false;
    }
  }
  return key;
}

/** Sección 2: por qué no vale una lista con códigos, o undefined. */
export function rejects({ people, sameName, correcting }) {
  if (people.length < 2) return "too-few";
  for (const p of people) {
    if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10].includes(p.chances)) return "bad-chances";
    if (p.salt !== undefined && !correcting) return "salt-given";
    const { reason } = codeOf(p.name, p.salt);
    if (reason) return reason;
  }
  if (sameName !== "two-people" && new Set(people.map((p) => keyOf(p.name))).size < people.length) return "same-name";
  if (new Set(people.map((p) => p.salt)).size < people.length) return "same-salt";
  return undefined;
}

/** Un renglón leído: de quién es, y qué chance. */
function readLine(line) {
  for (let m = 1; m <= 10; m++) for (let k = 1; k <= m; k++) if (line.endsWith(` (${k}/${m})`)) return { line, k, m, who: line.slice(0, -` (${k}/${m})`.length) };
  return { line, k: 0, m: 0, who: line };
}
const looksLikeCode = (who) => who.length === 32 && [...who].every((c) => LETTERS.includes(c));

/** Sección 5: cada renglón de un comprobante con su estado, y lo que no cierra. */
export function readReceipt({ names, opened, drawn }) {
  const lines = names.map(readLine);
  const codes = [...new Set(lines.map((l) => l.who).filter(looksLikeCode))];
  const problems = [];
  const tried = [];
  const whole = opened === undefined ? undefined : !Array.isArray(opened) ? "malformed" : opened.length > names.length ? "too-many" : undefined;
  if (whole) problems.push({ kind: whole, at: null, line: null });
  for (const [at, o] of (whole ? [] : (opened ?? [])).entries()) {
    if (["line", "name", "salt"].some((part) => typeof o?.[part] !== "string")) {
      problems.push({ kind: "malformed", at, line: null });
      continue;
    }
    const { who } = readLine(o.line);
    const { code, reason } = codeOf(o.name, o.salt);
    if (!names.includes(o.line) || !looksLikeCode(who)) problems.push({ kind: "not-in-list", at, line: o.line });
    else {
      if (code !== who) problems.push({ kind: reason ?? "name-does-not-match", at, line: o.line });
      tried.push({ who, line: o.line, name: code === who ? nameOf(o.name).name : null });
    }
  }
  const stateOf = ({ who, line }) => {
    if (!looksLikeCode(who)) return { state: "name", name: line };
    const own = tried.filter((t) => t.who === who);
    if (!own.length) return { state: "closed", name: null };
    return own.some((t) => t.name === null) ? { state: "wrong", name: null } : { state: "open", name: own[0].name };
  };
  const states = lines.map(stateOf);
  const notices = [];
  const note = (kind, line) => notices.push({ kind, line });
  if (codes.length) {
    if (drawn) {
      for (const t of tried) if (!drawn.some((i) => lines[i].who === t.who)) note("did-not-come-out", t.line);
      for (const i of drawn) if (states[i].state === "closed") note("still-closed", names[i]);
    }
    const keys = new Set();
    for (const who of new Set(tried.map((t) => t.who))) {
      const { state, name } = stateOf({ who });
      if (state !== "open") continue;
      if (keys.has(keyOf(name))) note("same-name", who);
      keys.add(keyOf(name));
    }
    if ([...lines].sort(inOrder).some((l, i) => l.line !== names[i])) note("out-of-order", null);
    for (const who of codes) {
      const own = lines.filter((l) => l.who === who).map((l) => l.line);
      const { m } = readLine(own[0]);
      if (JSON.stringify([...own].sort()) !== JSON.stringify(linesOf([{ who, chances: m || 1 }]).sort())) note("odd-chances", who);
    }
    for (const [i, s] of states.entries()) if (s.state === "name") note("name-in-sight", names[i]);
  }
  return { lines: states, problems, notices };
}

export const hashOf = (lines) => sha(text(lines.join("\n"))).toString("hex");

/** Compara cada caso y devuelve lo que no da. */
export function check(vectors) {
  const problems = [];
  let compared = 0;
  const same = (what, got, expected) => {
    compared++;
    if (JSON.stringify(got) !== JSON.stringify(expected)) problems.push(`${what}: da ${JSON.stringify(got)?.slice(0, 200)} y el caso dice ${JSON.stringify(expected)?.slice(0, 200)}`);
  };
  for (const c of vectors.codes) same(c.what, codeOf(c.name, c.salt).code, c.code);
  for (const c of vectors.invalid) same(c.what, codeOf(c.name_utf16 ? String.fromCharCode(...c.name_utf16) : c.name, c.salt).reason, c.reason);
  for (const c of vectors.openings) same(c.what, codeOf(c.name, c.salt).code === c.code, c.opens);
  for (const c of vectors.rejected) same(c.what, rejects(c), c.reason);
  for (const c of vectors.receipts) {
    const read = readReceipt(c);
    for (const part of ["lines", "problems", "notices"]) same(`${c.what}, ${part}`, read[part], c[part]);
  }
  for (const c of vectors.lists) {
    if (c.coded) same(`${c.what}, si vale`, rejects(c), undefined);
    const lines = linesOf(c.people.map((p) => ({ who: c.coded ? codeOf(p.name, p.salt).code : p.name, chances: p.chances })));
    same(`${c.what}, los renglones`, lines, c.lines);
    same(`${c.what}, la huella`, hashOf(lines), c.hash);
  }
  for (const c of vectors.generated) {
    const people = Array.from({ length: c.people }, (_, i) => {
      const salt = sha(text(`${c.seed}\n${i + 1}`)).subarray(0, 16).toString("hex");
      return { who: codeOf(`Persona ${i + 1}`, salt).code, chances: 1 + (i % c.chances_up_to) };
    });
    const lines = linesOf(people);
    same(c.what, [lines.length, lines[0], lines[lines.length - 1], hashOf(lines)], [c.lines, c.first, c.last, c.hash]);
  }
  return { compared, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] ?? "docs/vectors-codigos.json";
  const { compared, problems } = check(JSON.parse(readFileSync(file, "utf8")));
  for (const p of problems) console.error(p);
  console.log(`${compared} comparaciones, ${problems.length} que no dan.`);
  if (problems.length || !compared) process.exitCode = 1;
}
