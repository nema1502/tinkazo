#!/usr/bin/env node
/**
 * Escribe docs/errores.md desde el catálogo de errores (`workers/enlaces/src/errores.ts` y `errores-catalogo.ts`).
 *
 *   node scripts/errores-tabla.mjs            escribe el documento
 *   node scripts/errores-tabla.mjs --comprobar  sale con 1 si el documento no es el que corresponde
 *
 * El documento no se edita a mano: se cambia el catálogo y se vuelve a correr esto. Una prueba los compara.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CODIGOS } from "../workers/enlaces/src/errores.ts";
import { CATALOGO } from "../workers/enlaces/src/errores-catalogo.ts";
import { documentoDeErrores } from "./lib/errores-documento.mjs";

const destino = resolve(import.meta.dirname, "../docs/errores.md");
const texto = documentoDeErrores(CODIGOS, CATALOGO);
if (process.argv.includes("--comprobar")) {
  const bien = readFileSync(destino, "utf8").replace(/\r\n/g, "\n") === texto;
  console.log(bien ? "docs/errores.md está al día." : "docs/errores.md no coincide con el catálogo: corré node scripts/errores-tabla.mjs");
  process.exit(bien ? 0 : 1);
}
writeFileSync(destino, texto);
console.log("Escrito docs/errores.md");
