#!/usr/bin/env node
/**
 * Escribe los casos de prueba del libro numerado en docs/vectors-libro.json, con el módulo del sitio.
 *
 *   node scripts/vectores-libro.mjs && node scripts/rehacer-libro.mjs
 *
 * El segundo los rehace desde la norma, sin importar nada de `src/`. Sin su visto bueno, los casos no prueban nada.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cargarReferencia } from "./lib/ensayo-v3/cargar.mjs";

const { casos } = await cargarReferencia(fileURLToPath(new URL("lib/libro/casos.ts", import.meta.url)));
// Lo que no se ve va escrito con su código: quien lee el archivo tiene que notarlo, y un editor no lo puede perder.
const NO_SE_VE = /(?!\n)\p{C}|[\p{Zl}\p{Zp}\p{Mn}\u2800]|(?! )\p{Zs}/gu;
const escrito = (texto) => texto.replace(NO_SE_VE, (c) => Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""));
const salida = fileURLToPath(new URL("../docs/vectors-libro.json", import.meta.url));
writeFileSync(salida, `${escrito(JSON.stringify(casos(), null, 1))}\n`);
console.log(`${salida}: escrito`);
