#!/usr/bin/env node
/**
 * Lo que baja al abrirse la portada y cada página de lectura, contra su tope. Mide el `dist/` que ya hay y sale con 1 si una
 * pasa. Los topes, su razón y qué hacer si uno no alcanza, en `scripts/lib/peso-paginas.mjs`.
 *
 * Uso, con el sitio ya armado:
 *   node scripts/peso-paginas.mjs [dist]
 *   pnpm check:peso-paginas
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { informeDePeso, medirPaginas, problemasDePeso } from "./lib/peso-paginas.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pesos = medirPaginas(resolve(raiz, process.argv[2] ?? "dist"));
console.log(informeDePeso(pesos));
const problemas = problemasDePeso(pesos);
if (problemas.length) {
  console.error(`\nPASA EL TOPE:\n- ${problemas.join("\n- ")}`);
  process.exitCode = 1;
}
