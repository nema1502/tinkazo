// Busca una semilla cuyos eventos chicos lleguen a todos los errores y a todas las comprobaciones vecinas.
import { copyFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { runnerImport } from "vite";
const [desde, paso, eventos, tope] = process.argv.slice(2).map(Number);
if (process.argv[2] === undefined) {
  const EV = 34;
  // Primero la de siempre: si alcanza, no se busca otra.
  await new Promise((ok) => spawn(process.execPath, [".tmp-agente/semilla.mjs", "3", "1", String(EV), "-1996"], { stdio: "inherit" }).on("exit", ok));
  if (existsSync(".tmp-agente/chicos-383.jsonl") && statSync(".tmp-agente/chicos-383.jsonl").mtimeMs > Date.now() - 120_000) {
    copyFileSync(".tmp-agente/chicos-383.jsonl", "docs/vectors-v3-azar.jsonl");
    process.exit(0);
  }
  await Promise.all([0, 1, 2, 3].map((k) => new Promise((ok) => {
    const h = spawn(process.execPath, [".tmp-agente/semilla.mjs", String(k), "4", String(EV), "400"], { stdio: "inherit" });
    h.on("exit", ok);
  })));
  process.exit(0);
}
const { module: m } = await runnerImport("./src/protocol/v3/azar.ts", { configFile: false, logLevel: "error" });
const { module: k } = await runnerImport("./src/protocol/v3/constantes.ts", { configFile: false, logLevel: "error" });
const beacons = m.readBeacons(JSON.parse(readFileSync("docs/firmas-v3.json", "utf8")));
const pares = ["2 y 3", "3 y 4", "4 y 5", "5 y 6", "7 y 8", "8 y 9", "9 y 10", "10 y 11", "11 y 12", "14 y 15", "15 y 16", "16 y 17", "18 y 19"];
let mejor = 99;
const fin = Date.now() + 9 * 60_000;
for (let s = desde + 380; s < tope + 380 + 2000 && Date.now() < fin; s += paso) {
  const tally = new Map();
  const L = [];
  for (let i = 0; i < eventos; i++) L.push(m.caseLine(m.randomCase(String(s), i, beacons, { small: true, tally })));
  const faltan = [
    ...Object.keys(k.ERRORS).filter((n) => ![...tally.keys()].some((x) => x.endsWith(`: ${n}`))),
    ...pares.filter((p) => !tally.has(`orden del sello: ${p}`)),
    ...["orden del cierre: 0 y 1", "orden del cierre: 1 y 2"].filter((p) => !tally.has(p)),
  ];
  if (faltan.length < mejor) { mejor = faltan.length; console.log(s, "faltan", faltan.join(", "), L.join("\n").length); }
  if (faltan.length === 0) { writeFileSync(`.tmp-agente/chicos-${s}.jsonl`, `${L.join("\n")}\n`); console.log("SEMILLA", s, L.join("\n").length); break; }
}
