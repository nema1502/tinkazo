#!/usr/bin/env node
/**
 * El ensayo del contrato v3 en una red de Stellar propia, armada en esta máquina con Docker. No habla con la red de prueba ni con la
 * principal: afuera solo pide los números de drand y los archivos firmados del release.
 *
 *   node scripts/ensayo-v3.mjs <hoy|archivos|durable|al-reves> [--noches a,b] [--salida carpeta]
 *
 *   hoy        despliega con el guion de verdad, corre las noches que entran en minutos con la hora de verdad y los casos que salen mal
 *   archivos   las 14 noches enteras a la hora exacta de los archivos, con el reloj de los bloques puesto por el ensayo
 *   durable    una clave durable con su marca archivada de verdad
 *   al-reves   el ensayo tiene que dar rojo: un archivo cambiado, un ganador cambiado, un paso que no falla, la red apagada
 *
 * Hace falta Docker, gcc, la herramienta de Stellar de la versión de scripts/lib/huella-v3.mjs y `gh` con una sesión. Lo corre
 * .github/workflows/ensayo-v3.yml. Sale con 0 si todo dio, y con 1 si algo quedó en rojo o no se pudo mirar.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { PARTES } from "./lib/ensayo-v3/partes.mjs";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { noches: { type: "string" }, salida: { type: "string" } } });
const [parte, ...sobran] = positionals;
if (!Object.hasOwn(PARTES, parte ?? "") || sobran.length) {
  console.error(`uso: node scripts/ensayo-v3.mjs <${Object.keys(PARTES).join("|")}> [--noches a,b] [--salida carpeta]`);
  process.exit(2);
}

const empezo = Date.now();
const decir = (texto) => console.log(`${String(Math.round((Date.now() - empezo) / 1000)).padStart(5)} s  ${texto}`);
let fin;
try {
  fin = await PARTES[parte]({ decir, solo: values.noches?.split(",") ?? null });
} catch (e) {
  fin = { titulo: `El ensayo del contrato v3: ${parte}`, bien: false, texto: `Se cortó: ${e.message}`, datos: { corte: String(e.message) } };
}
const minutos = ((Date.now() - empezo) / 60_000).toFixed(1).replace(".", ",");
const resumen = `## ${fin.titulo}\n\n**${fin.bien ? "En verde" : "En rojo"}**, en ${minutos} minutos.\n\n${fin.texto}\n`;
console.log(`\n${resumen}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumen);
if (values.salida) {
  mkdirSync(resolve(values.salida), { recursive: true });
  writeFileSync(join(resolve(values.salida), `${parte}.md`), resumen);
  writeFileSync(join(resolve(values.salida), `${parte}.json`), `${JSON.stringify(fin.datos, (_, v) => (typeof v === "bigint" ? String(v) : v), 1)}\n`);
}
process.exit(fin.bien ? 0 : 1);
