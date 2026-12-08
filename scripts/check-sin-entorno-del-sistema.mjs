#!/usr/bin/env node
/**
 * Revisa que una carpeta construida no traiga el autor ni el mensaje del último commit (issue 341).
 *
 *   node scripts/check-sin-entorno-del-sistema.mjs dist
 *
 * Sale con 0 si la carpeta está limpia y con 1 si no. Sin Chrome ni red.
 */
import { resolve } from "node:path";
import { revisarCarpeta } from "./lib/sin-entorno-del-sistema.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
if (!dir) {
  console.error("Falta la carpeta construida: node scripts/check-sin-entorno-del-sistema.mjs <carpeta>");
  process.exit(2);
}
const r = revisarCarpeta(resolve(dir));
if (r.ok) {
  console.log(`${dir} no trae el autor ni el mensaje del último commit.`);
  process.exit(0);
}
console.error(`La carpeta ${dir} trae variables del sistema de publicación:`);
for (const p of r.problemas) console.error(`- ${p}`);
process.exit(1);
