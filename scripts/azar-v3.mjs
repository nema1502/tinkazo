#!/usr/bin/env node
// Eventos al azar para comparar el contrato v3 con la referencia (docs/protocolo-v3.md §14).
//
//   node scripts/azar-v3.mjs --semilla 1 --eventos 4000 --salida azar.jsonl
//   ( cd contracts/raffle-v3 && TINKAZO_V3_AZAR=../../azar.jsonl cargo test --locked azar -- --nocapture )
//
// Escribe un evento por línea, con lo que la referencia dice que tiene que dar cada paso, y cuenta cuántas veces salió
// cada error y cada camino. La misma semilla da siempre el mismo archivo. No usa la red.
//
// Con --chicos --salida docs/vectors-v3-azar.jsonl se rehacen los eventos que corren en las pruebas de siempre: la
// semilla y la cantidad son las de src/protocol/v3/azar.test.ts, que exige que el archivo sea ese.
import { closeSync, openSync, readFileSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const option = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const seed = option("semilla", "1");
const total = Number(option("eventos", "1000"));
const output = option("salida", "");
const small = process.argv.includes("--chicos");
if (!output || !Number.isInteger(total) || total < 1) {
  console.error("Uso: node scripts/azar-v3.mjs --semilla <texto> --eventos <cantidad> --salida <archivo> [--chicos] [--cuentas <archivo>]");
  process.exit(2);
}

const { module } = await runnerImport(join(root, "src/protocol/v3/azar.ts"), { root, configFile: false, logLevel: "error" });
const beacons = module.readBeacons(JSON.parse(readFileSync(join(root, "docs/firmas-v3.json"), "utf8")));
const tally = new Map();
const file = openSync(output, "w");
let steps = 0;
for (let i = 0; i < total; i++) {
  const c = module.randomCase(seed, i, beacons, { small, tally });
  steps += c.steps.length;
  writeSync(file, `${module.caseLine(c)}\n`);
}
closeSync(file);

const counts = Object.fromEntries([...tally].sort(([a], [b]) => (a < b ? -1 : 1)));
const where = option("cuentas", "");
if (where) writeFileSync(where, `${JSON.stringify({ seed, events: total, steps, counts }, null, 1)}\n`);
else for (const [name, n] of Object.entries(counts)) console.log(String(n).padStart(8), name);
console.log(`semilla ${seed}: ${total} eventos, ${steps} pasos`);
