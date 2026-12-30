import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { audit, classify } from "./lib/compatibilidad.mjs";
import { known } from "./lib/compatibilidad-pendientes.mjs";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(`node scripts/check-compatibilidad.mjs [directorio=dist] [otros directorios...] [--ci]
Sin opciones falla ante cualquier uso por encima del piso de la página.
--ci informa también los pendientes conocidos pero solo falla por regresiones.`);
  process.exit(0);
}
const ci = args.includes("--ci");
const dirs = args.filter(a => a !== "--ci");
if (dirs.some(dir => dir.startsWith("-"))) throw Error("Consultá --help");
const shared = new Map();
for (const dir of dirs.length ? dirs : ["dist"]) {
  const paths = readdirSync(dir, { recursive: true }).map(p => p.replaceAll("\\", "/"));
  const rows = classify(audit(paths, p => readFileSync(join(dir, p), "utf8"), shared), known);
  for (const r of rows) console.error(`${r.pending ? "PENDIENTE" : "NUEVO"} ${r.page} ${r.phase} ${r.feature} ${r.fingerprint} ${r.file}:${r.offset}`);
  const added = rows.filter(r => !r.pending).length;
  console.log(`${dir}: ${paths.filter(p => p.endsWith(".html")).length} páginas: ${rows.length} infracciones, ${added} nuevas.`);
  if (ci ? added : rows.length) process.exitCode = 1;
}
if (ci && process.exitCode) console.error("NUEVO es un método o una sintaxis que falta en un navegador que decimos soportar. Qué se hace: docs/architecture.md, Navegadores que soportan cada página.");
