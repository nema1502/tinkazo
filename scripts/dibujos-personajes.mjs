#!/usr/bin/env node
/**
 * Los dibujos de las figuras viven comprimidos en `src/personajes/dibujos.ts`. Este guion los saca a un texto con una letra por celda
 * y los vuelve a guardar.
 *
 *   node scripts/dibujos-personajes.mjs sacar dibujos.txt
 *   node scripts/dibujos-personajes.mjs guardar dibujos.txt
 *
 * Una pieza nueva se suma antes a `NOMBRES`. Con las figuras ya a la vista, cambiar un dibujo se lo cambia a todos los que lo llevan, y
 * sumar una pieza le cambia la figura a cualquiera: `vectores.json` avisa.
 */
import { readFileSync, writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { aTexto, codificar, comoSeEscribe, deTexto } from "./lib/dibujos-personajes.mjs";

const [que, archivo] = process.argv.slice(2), DIBUJOS = new URL("../src/personajes/dibujos.ts", import.meta.url);
if (!["sacar", "guardar"].includes(que) || !archivo) {
  console.error("Uso: node scripts/dibujos-personajes.mjs sacar|guardar <archivo>");
  process.exit(2);
}
const { NOMBRES } = await import("../src/personajes/dibujos.ts");
if (que === "sacar") {
  const { dibujoDe } = await import("../src/personajes/piezas.ts");
  writeFileSync(archivo, aTexto(NOMBRES, dibujoDe));
} else {
  const celdas = comoSeEscribe(codificar(NOMBRES, deTexto(readFileSync(archivo, "utf8")))), codigo = readFileSync(DIBUJOS, "utf8");
  writeFileSync(DIBUJOS, codigo.replace(/(?<=export const CELDAS = `)(?:[^`\\]|\\.)*(?=`)/, () => celdas));
}
console.log(que === "sacar" ? `Los dibujos quedaron en ${archivo}` : "Los dibujos quedaron guardados en src/personajes/dibujos.ts");
