#!/usr/bin/env node
/**
 * Lo que baja al abrirse la portada y cada página de lectura, contra su tope. Mide el `dist/` que ya hay y sale con 1 si una
 * pasa. Los topes, su razón y qué hacer si uno no alcanza, en `scripts/lib/peso-paginas.mjs`.
 *
 * Uso, con el sitio ya armado:
 *   node scripts/peso-paginas.mjs [dist]
 *   node scripts/peso-paginas.mjs dist-cara-entera --cara-nueva   contra las medidas del sitio con la cara nueva entera
 *   pnpm check:peso-paginas
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { informeDePeso, MEDIDAS, MEDIDAS_CARA_NUEVA, medirPaginas, problemasDePeso } from "./lib/peso-paginas.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const medidas = args.includes("--cara-nueva") ? MEDIDAS_CARA_NUEVA : MEDIDAS;
const pesos = medirPaginas(resolve(raiz, args.find((a) => !a.startsWith("--")) ?? "dist"));
console.log(informeDePeso(pesos, medidas));
const problemas = problemasDePeso(pesos, medidas);
if (problemas.length) {
  console.error(`\nPASA EL TOPE:\n- ${problemas.join("\n- ")}`);
  process.exitCode = 1;
}
