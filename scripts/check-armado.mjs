#!/usr/bin/env node
/**
 * Lee el sitio armado como lo lee un buscador, sin correr JavaScript, y sale con 1 si a una página pública le falta algo: su
 * título, su descripción, su dirección, un solo h1, sus datos estructurados, su texto o sus enlaces, o si le quedó un texto a
 * medio llenar. Qué se mira y por qué, en `scripts/lib/lo-armado.mjs`.
 *
 * Uso, con el sitio ya armado:
 *   node scripts/check-armado.mjs [dist]
 *   pnpm check:armado
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { palabrasPorPagina, pisoDe, problemasDeLoArmado } from "./lib/lo-armado.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(raiz, process.argv[2] ?? "dist");
const problemas = problemasDeLoArmado(dist);

if (problemas.length) {
  console.error(`Lo armado no está listo para que lo lea un buscador:\n- ${problemas.join("\n- ")}`);
  process.exit(1);
}
console.log("Palabras de lectura sin JavaScript, con su piso:");
for (const [pagina, n] of Object.entries(palabrasPorPagina(dist))) console.log(`  ${pagina.padEnd(28)} ${String(n).padStart(5)}  (${pisoDe(pagina)})`);
console.log("Cada página pública trae su cabecera, un solo h1, sus datos, su texto y sus enlaces.");
