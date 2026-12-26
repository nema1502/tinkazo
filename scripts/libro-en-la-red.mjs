#!/usr/bin/env node
/**
 * El libro numerado (docs/libro-numerado.md) en la red de prueba pública: una serie con un número en cada estado, abierta con cuentas
 * nuevas y números de drand de verdad, y la auditoría que los tiene que nombrar bien.
 *
 *   node scripts/libro-en-la-red.mjs [--media-hora] [--salida carpeta]
 *
 *   --media-hora   espera además a que un número lo pueda cerrar cualquiera, y lo cierra otra cuenta. Suma unos 35 minutos.
 *   --salida       deja ahí el resumen y los números de cada transacción. Nada de eso es secreto.
 *
 * Usa el contrato de src/stellar/deployments.json y ninguna otra red. Las llaves de las cuentas viven en la memoria de la corrida: no se
 * escriben ni se muestran. Sin `--media-hora` tarda unos tres minutos.
 *
 * Salidas: 0 todo dio, 1 algo no dio o no se pudo mirar, 2 una opción mal escrita.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { elLibroEnLaRed } from "./lib/libro/en-la-red.mjs";

let opciones;
try {
  ({ values: opciones } = parseArgs({ options: { "media-hora": { type: "boolean" }, salida: { type: "string" } } }));
} catch (e) {
  console.error(`${e.message}\nuso: node scripts/libro-en-la-red.mjs [--media-hora] [--salida carpeta]`);
  process.exit(2);
}
const empezo = Date.now();
const decir = (texto) => console.log(`${String(Math.round((Date.now() - empezo) / 1000)).padStart(5)} s  ${texto}`);
try {
  const fin = await elLibroEnLaRed({ decir, mediaHora: opciones["media-hora"] === true });
  console.log(`\n${fin.texto}\n`);
  if (opciones.salida) {
    const carpeta = resolve(opciones.salida);
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(join(carpeta, "libro.md"), `${fin.texto}\n`);
    writeFileSync(join(carpeta, "libro.json"), `${JSON.stringify(fin, (_, v) => (typeof v === "bigint" ? String(v) : v), 1)}\n`);
  }
} catch (e) {
  if (process.env.LIBRO_TRAZA) console.error(e);
  console.error(`No dio: ${e.message}`);
  process.exitCode = 1;
}
