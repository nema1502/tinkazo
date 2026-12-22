#!/usr/bin/env node
// Compara dos versiones de los casos del protocolo v3 y frena si se movió algo que ya estaba fijado.
//
//   git show <commit>:docs/vectors-v3.json > antes.json
//   node scripts/comparar-vectores-v3.mjs antes.json docs/vectors-v3.json
//   node scripts/comparar-vectores-v3.mjs <carpeta de noches de antes> contracts/raffle-v3/noches
//
// Los casos se pueden rehacer cuando cambia la forma de una llamada, pero un paso que pasaba tiene que seguir pasando, con
// la misma ronda, la misma semilla, la misma huella, la misma cantidad y los mismos elegidos. Los argumentos que cambiaron
// de forma (la hora de la apertura en un cierre, el programa) no cuentan: cuenta lo que dio.
//
// --otra-cuenta es para un cambio a propósito de la elección: deja que se muevan los elegidos y lo que sale de ellos
// (quiénes están afuera, quién ganó, qué línea se declara), y exige todo lo demás igual. La clave de un evento puede cambiar:
// los que cuentan una historia con una ganadora buscan una que la dé. --nombre viejo=nuevo sigue a un evento que cambió de
// nombre, y se puede repetir.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Lo que da un paso y no se mueve nunca, y lo que sale de la elección. */
const FIXED = ["round", "count", "commitment", "room"];
const CHOSEN = ["positions", "selected", "out", "eligible"];
/** Las secciones de los casos que no son eventos: cada caso de antes tiene que estar igual. */
const SECTIONS = ["beacons", "bad_signatures", "on_demand_round", "commitment", "eligible_select", "full_order", "absences", "participation_groups", "meta_bytes", "program", "canonical", "encoding"];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CALLS = ["open", "seal", "draw", "trial", "close", "expire"];
const callOf = (step) => CALLS.find((c) => step[c] !== undefined);

/** Qué llamada es, para encontrarla en la otra versión: su clase, su hora, su tanda y quién la hace. */
function identity(step, chosenMoves) {
  const call = callOf(step);
  const a = step[call];
  return JSON.stringify([call, a.time ?? null, a.batch ?? null, a.by ?? a.organizer ?? null, (!chosenMoves && a.key) || null, a.batches ?? null, a.add_count ?? null, a.prizes ?? null, a.alternates ?? null, a.pool ?? null]);
}

/** Las diferencias entre dos eventos, y cuántos pasos que pasaban se compararon. */
export function compareEvents(before, after, { chosenMoves = false } = {}) {
  const problems = [];
  let passed = 0;
  let moved = 0;
  const check = (where, a, b) => {
    for (const field of FIXED) if (a[field] !== undefined && !same(a[field], b[field])) problems.push(`${where}: ${field} era ${JSON.stringify(a[field])} y es ${JSON.stringify(b[field])}`);
    for (const field of CHOSEN) {
      if (a[field] === undefined || same(a[field], b[field])) continue;
      if (!chosenMoves) problems.push(`${where}: ${field} era ${JSON.stringify(a[field])} y es ${JSON.stringify(b[field])}`);
      else if (field === "eligible" || (field !== "out" && a[field].length !== b[field]?.length)) problems.push(`${where}: ${field} cambió de tamaño`);
      else moved++;
    }
  };
  let next = 0;
  before.steps.forEach((step, i) => {
    if (step.expect.ok !== true) return;
    const where = `${before.name}, paso ${i}`;
    const at = after.steps.findIndex((s, j) => j >= next && s.expect.ok === true && identity(s, chosenMoves) === identity(step, chosenMoves));
    if (at < 0) {
      problems.push(`${where}: pasaba y ya no está, o ya no pasa`);
      return;
    }
    next = at + 1;
    passed++;
    const now = after.steps[at];
    check(where, step.expect, now.expect);
    if (step.expect.first) check(`${where}, tanda 1`, step.expect.first, now.expect.first ?? {});
    for (const field of ["randomness", "signature", "signature_uncompressed"]) if (step[field] !== undefined && step[field] !== now[field]) problems.push(`${where}: cambió ${field}`);
  });
  if (!chosenMoves) {
    for (const field of ["batches", "won", "retired", "closed", "sealed"]) {
      if (before.final?.[field] !== undefined && !same(before.final[field], after.final?.[field])) problems.push(`${before.name}, al final: cambió ${field}`);
    }
  }
  return { problems, passed, moved };
}

/** Compara dos listas de eventos por su nombre. Un evento de más está bien: uno que falta, no. */
export function compareLists(before, after, options = {}) {
  const problems = [];
  let passed = 0;
  let moved = 0;
  for (const e of before) {
    const now = after.find((x) => x.name === (options.names?.get(e.name) ?? e.name));
    if (!now) {
      problems.push(`falta ${e.name}`);
      continue;
    }
    const r = compareEvents(e, now, options);
    problems.push(...r.problems);
    passed += r.passed;
    moved += r.moved;
  }
  return { problems, passed, moved, events: before.length };
}

/** Compara dos versiones enteras de docs/vectors-v3.json. */
export function compareVectors(before, after, options) {
  const r = compareLists(before.events, after.events, options);
  const contracts = compareLists(before.contracts ?? [], after.contracts ?? [], options);
  const problems = [...r.problems, ...contracts.problems];
  let cases = 0;
  for (const section of SECTIONS) {
    const now = new Set((after[section] ?? []).map((x) => JSON.stringify(x)));
    for (const x of before[section] ?? []) {
      cases++;
      if (!now.has(JSON.stringify(x))) problems.push(`${section}: un caso de antes ya no está igual: ${JSON.stringify(x).slice(0, 160)}`);
    }
  }
  for (const x of before.event_id ?? []) {
    cases++;
    if (!(after.event_id ?? []).some((y) => y.organizer === x.organizer && y.key === x.key && y.event_id === x.event_id)) problems.push(`event_id: cambió el número ${x.event_id}`);
  }
  return { problems, passed: r.passed + contracts.passed, moved: r.moved, events: r.events + contracts.events, cases };
}

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const nights = (folder) => readdirSync(folder).sort().flatMap((f) => read(join(folder, f)));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const chosenMoves = process.argv.includes("--otra-cuenta");
  const names = new Map(process.argv.flatMap((a, i) => (a === "--nombre" ? [process.argv[i + 1].split("=")] : [])));
  const [before, after] = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--nombre");
  if (!before || !after) {
    console.error("Uso: node scripts/comparar-vectores-v3.mjs <antes> <después> [--otra-cuenta] [--nombre viejo=nuevo]");
    process.exit(2);
  }
  const folder = statSync(before).isDirectory();
  const r = folder ? compareLists(nights(before), nights(after), { chosenMoves, names }) : compareVectors(read(before), read(after), { chosenMoves, names });
  console.log(`${r.events} eventos de antes, ${r.passed} pasos que pasaban${folder ? "" : ` y ${r.cases} casos sueltos`}, comparados.`);
  if (chosenMoves) console.log(`${r.moved} listas de elegidos o de afuera cambiaron, como se pidió.`);
  for (const p of r.problems.slice(0, 40)) console.log(`SE MOVIÓ ${p}`);
  console.log(r.problems.length === 0 ? (chosenMoves ? "No se movió ninguna semilla, ronda, huella ni cantidad." : "No se movió ningún elegido, semilla, ronda, huella ni cantidad.") : `${r.problems.length} cosas se movieron.`);
  process.exit(r.problems.length === 0 ? 0 : 1);
}
