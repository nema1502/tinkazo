import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const P = "src/protocol/v3/", A = P + "auditoria-del-libro.ts", N = "src/stellar/v3/libro.ts", M = "scripts/rehacer-libro.mjs", D = "docs/libro-numerado.md";
const t = (f) => f.replace(".ts", ".test.ts"), V = "scripts/rehacer-libro.test.mjs";
const casos = [
  ["la nota que saltea cuenta", A, "x.loose === null", "true", t(A)],
  ["lo que se llena despues la revive", A, "if (b.openedAt !== null && b.openedAt <= at) continue;", "if (b.openedAt !== null) continue;", t(A)],
  ["el mismo bloque no vale", A, "b.openedAt <= at) continue", "b.openedAt < at) continue", t(A)],
  ["libre antes de la nota es libre", A, "b.time !== null && b.time >= at", "true", t(A)],
  ["sin saber es que cuenta", A, 'doubt ??= { why: "cannot-tell", between: b.number };', "void doubt;", t(A)],
  ["no muestra las que no cuentan", A, "(loose ? [{ ...x, ...loose }] : [])", "[] as LooseNote[]", t(A)],
  ["sin llegar a uno libre calla", A, "last === undefined || last.notes === null", "last?.notes === null", t(A)],
  ["no dice que falta seguir", A, 'alone.at(-1)?.state !== "free"', "false", t(A)],
  ["lo cortado se da por borrado", A, 'seen.cutShort ? "could-not-look" : "already-gone"', '"already-gone"', t(A)],
  ["sin la tanda pierde las notas", A, "bases: published.state, notes });", "bases: published.state });", t(A)],
  ["la hora mas nueva", A, "b < a ? b : a", "b > a ? b : a", t(A)],
  ["no mira el bloque", N, "if (respuesta.bloque >= desde) return respuesta;", "return respuesta;", t(N)],
  ["fallan los avisos y lanza", N, "return { time, used: true, event, cutShort: true };", 'throw new Error("x");', t(N)],
  ["la marca sin bloque", N, "usado === undefined || !esBloque(r.latestLedger)", "usado === undefined", t(N)],
  ["la segunda cuenta no mira antes del grupo", M, 'if (looksLikeEntries(groupOf(p.person)?.base ?? "")) return "bad-entries";', "", V],
  ["la segunda cuenta deja textos vacios", M, 'clean === "" || ', "", V],
  ["la norma sin la ronda", D, "**La ronda de su tanda**", "Nada", V],
];
let mal = 0;
for (const [que, archivo, de, a, prueba] of casos) {
  const crudo = readFileSync(archivo, "utf8");
  const antes = crudo.replaceAll("\r\n", "\n");
  if (antes.split(de).length !== 2) { console.log("NO ESTA", que, antes.split(de).length - 1); mal++; continue; }
  writeFileSync(archivo, antes.replace(de, () => a));
  const r = spawnSync("pnpm", ["exec", "vitest", "run", prueba], { encoding: "utf8", shell: true, timeout: 120_000 });
  writeFileSync(archivo, crudo);
  const fallan = /Tests\s+(\d+) failed/.exec(r.stdout)?.[1] ?? "0";
  console.log(`${r.status === 0 ? "NO SE NOTA" : "se nota"}  ${que}: ${fallan} fallan`);
  if (r.status === 0 || fallan === "0") mal++;
}
process.exit(mal ? 1 : 0);
