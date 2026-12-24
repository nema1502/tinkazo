// Sirve el dist armado en esta misma orden y corre la revisión de las páginas de lectura contra él.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const cual = process.argv[2];
const servidor = await servirComoVercel({ dist: "dist", vercel: JSON.parse(readFileSync("vercel.json", "utf8")) });
let todo = "";
const codigo = await new Promise((fin) => {
  const p = spawn(process.execPath, ["scripts/check-paginas.mjs", "--base", servidor.base]);
  p.stdout.on("data", (d) => (todo += d)); p.stderr.on("data", (d) => (todo += d)); p.on("close", fin);
});
writeFileSync(`.tmp-agente/paginas-${cual}.txt`, todo);
const lineas = todo.split("\n");
let titulo = "";
for (const l of lineas) { if (/^\S/.test(l)) titulo = l; if (l.includes("✗")) console.log(titulo, "|", l.trim()); }
console.log(cual, "sale con", codigo, "bien:", lineas.filter((l) => l.includes("✓")).length, lineas.slice(-4).join(" "));
await servidor.cerrar();
process.exit(0);
