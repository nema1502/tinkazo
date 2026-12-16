#!/usr/bin/env node
/**
 * Revisa que una carpeta construida no traiga la prueba de la llave (issue 301), o con `--presente`, que la traiga entera.
 *
 *   node scripts/check-sin-prueba-de-llave.mjs dist
 *   node scripts/check-sin-prueba-de-llave.mjs dist-llave --presente
 *   node scripts/check-sin-prueba-de-llave.mjs dist-con-llave --con-llave            (armado con VITE_LLAVE=1)
 *   node scripts/check-sin-prueba-de-llave.mjs dist-llave-local --con-llave=prueba   (armado con VITE_LLAVE=prueba)
 *
 * Con `--con-llave`, el módulo de la llave tiene que estar y lo suyo (el código de la cuenta y el verificador de la red del
 * armado) se tolera solo adentro de sus trozos; los mapas nombran la fila de su red y nunca la de la otra. En todos los casos,
 * nada de las corridas locales del portero (su audiencia de Google y su ruta de imitaciones). Sale con 0 si la carpeta es lo
 * que se espera y con 1 si no. Sin Chrome ni red.
 */
import { resolve } from "node:path";
import { revisarCarpeta } from "./lib/sin-prueba-de-llave.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--"));
if (!dir) {
  console.error("Falta la carpeta construida: node scripts/check-sin-prueba-de-llave.mjs <carpeta> [--presente | --con-llave[=prueba]]");
  process.exit(2);
}
const presente = args.includes("--presente");
const opcionLlave = args.find((a) => a === "--con-llave" || a.startsWith("--con-llave="));
const conLlave = opcionLlave === undefined ? null : opcionLlave === "--con-llave" ? "1" : opcionLlave.slice("--con-llave=".length);
if (conLlave !== null && conLlave !== "1" && conLlave !== "prueba") {
  console.error("--con-llave vale sola (VITE_LLAVE=1) o --con-llave=prueba.");
  process.exit(2);
}
const r = revisarCarpeta(resolve(dir), { presente, conLlave });
if (r.ok) {
  console.log(presente ? `La prueba de la llave está entera en ${dir}.` : conLlave ? `${dir} trae el módulo de la llave y nada de la prueba fuera de lugar.` : `${dir} no trae nada de la prueba de la llave.`);
  process.exit(0);
}
console.error(presente ? `La carpeta ${dir} no trae la prueba entera:` : `La carpeta ${dir} trae algo de la prueba de la llave:`);
for (const p of r.problemas) console.error(`- ${p}`);
process.exit(1);
