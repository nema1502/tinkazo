#!/usr/bin/env node
/**
 * Lo que baja al abrirse la portada y cada página de lectura, y la herramienta, que la portada baja aparte, contra su tope. Mide el `dist/` que ya hay y sale con 1 si una
 * pasa. Los topes, su razón y qué hacer si uno no alcanza, en `scripts/lib/peso-paginas.mjs`.
 *
 * Uso, con el sitio ya armado:
 *   node scripts/peso-paginas.mjs [dist]
 *   node scripts/peso-paginas.mjs dist-cara-entera --cara-nueva   contra las medidas del sitio con la cara nueva entera
 *   pnpm check:peso-paginas
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  informeDeLaHerramienta,
  informeDePeso,
  MEDIDA_DE_LA_HERRAMIENTA,
  MEDIDA_DE_LA_HERRAMIENTA_CARA_NUEVA,
  MEDIDAS,
  MEDIDAS_CARA_NUEVA,
  medirPaginas,
  pesoDeLaHerramienta,
  problemasDeLaHerramienta,
  problemasDePeso,
} from "./lib/peso-paginas.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const conLaCara = args.includes("--cara-nueva");
const medidas = conLaCara ? MEDIDAS_CARA_NUEVA : MEDIDAS;
const suMedida = conLaCara ? MEDIDA_DE_LA_HERRAMIENTA_CARA_NUEVA : MEDIDA_DE_LA_HERRAMIENTA;
const dist = resolve(raiz, args.find((a) => !a.startsWith("--")) ?? "dist");
const pesos = medirPaginas(dist);
const herramienta = pesoDeLaHerramienta(dist);
console.log(informeDePeso(pesos, medidas));
console.log(informeDeLaHerramienta(herramienta, suMedida));
const problemas = [...problemasDePeso(pesos, medidas), ...problemasDeLaHerramienta(herramienta, suMedida)];
if (problemas.length) {
  console.error(`\nPASA EL TOPE:\n- ${problemas.join("\n- ")}`);
  process.exitCode = 1;
}
