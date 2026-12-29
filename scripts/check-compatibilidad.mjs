import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { audit, classify } from "./lib/compatibilidad.mjs";

// Deuda observada en el armado (#1006). Una fila cubre solo la cantidad
// indicada de ese contexto AST en esa página y fase. No regenerar al fallar:
// revisar el uso y quitar la fila al arreglarlo, sin excluir paquetes enteros.
const known = [
  // Solo el armado de prueba de la llave.
  ...["0e7cf5e63ed76c26", "49e6dac22a6cae0d", "28931b8bc86041b3", "9fe15669a4581992"]
    .map(hash => ["prueba/llave/index.html", "diferido", "AbortSignal.timeout", hash, 1]),
  ["prueba/llave/index.html", "diferido", "AbortSignal.timeout", "bba7329cedb0d0c2", 3],
  ...["crear-campana", "equipos", "evento", "index", "participar", "verificar", "vivo"].flatMap(page => [
    // Las dos ramas de la librería HTTP del SDK, con y sin AbortSignal.any.
    [`${page}.html`, "diferido", "AbortSignal.timeout", "28931b8bc86041b3", 1],
    [`${page}.html`, "diferido", "AbortSignal.timeout", "9fe15669a4581992", 1],
  ]),
  // Consulta de la cuenta y expresión regular de noche.
  ["index.html", "diferido", "AbortSignal.timeout", "bba7329cedb0d0c2", 1],
  ["vivo.html", "diferido", "AbortSignal.timeout", "bba7329cedb0d0c2", 1],
  ["evento.html", "diferido", "lookbehind", "70eb848d9b0d3859", 1],
  // También se llega al SDK al comprobar, sin pasar por el pago.
  ["participar.html", "diferido", ".at", "ddd63480ee926f0b", 1],
  ...["46e0272ba021cb99", "b88e4398e546a4da", "7e24bc0ef0ce0d91", "6b6ffbecd7b2cedd",
    "c2d681dd53056e38", "925fe2915e2657c6", "7b9aeeaea150b08b", "df8c8df8a0796ea5"]
    .map(hash => ["participar.html", "diferido", "Object.hasOwn", hash, 1]),
  ["participar.html", "diferido", "Object.hasOwn", "56f1810bef22db36", 2],
];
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
