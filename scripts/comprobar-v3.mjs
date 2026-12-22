#!/usr/bin/env node
/**
 * Arma el contrato v3 desde este código, con la orden del release, y dice si sale el archivo que se despliega
 * (scripts/lib/huella-v3.mjs). Sirve para rearmarlo en otra máquina y para que la integración continua note un cambio que lo mueve.
 *
 * Uso:
 *   node scripts/comprobar-v3.mjs [archivo.wasm]
 *
 *   archivo.wasm   también se compara este, por ejemplo el que se bajó del release.
 *
 * Hacen falta Linux x86_64, Rust 1.98.1 (lo fija rust-toolchain.toml) y la herramienta de Stellar que dice huella-v3.mjs. En otro
 * sistema el archivo puede salir distinto sin que haya nada mal. No necesita instalar nada del repositorio y no usa la red.
 *
 * Salidas: 0 es ese archivo, 1 no lo es o no se pudo armar.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ARMAR_EL_V3, BYTES_DEL_V3, CARPETA_DEL_CONTRATO, CLI_DEL_V3, DONDE_QUEDA_EL_WASM, HUELLA_DEL_V3 } from "./lib/huella-v3.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Compara un archivo con el que se despliega. Devuelve si es ese, y lo dice con su tamaño y su huella. */
export function comparar(nombre, contenido, { decir = console.log, huella: esperada = HUELLA_DEL_V3 } = {}) {
  const huella = createHash("sha256").update(contenido).digest("hex");
  const es = huella === esperada;
  decir(`${es ? "ok " : "mal"}  ${nombre}: ${contenido.length} bytes, sha256 ${huella}`);
  return es;
}

/** Arma el contrato y devuelve sus bytes. Lanza si falta la herramienta, si es otra versión o si no se pudo armar. */
function armar() {
  const version = spawnSync("stellar", ["--version"], { encoding: "utf8" });
  if (version.error) throw new Error("no encontré la herramienta de Stellar en esta máquina");
  const tiene = /^stellar (\S+)/m.exec(version.stdout)?.[1] ?? "sin versión";
  if (tiene !== CLI_DEL_V3) throw new Error(`hace falta la herramienta de Stellar ${CLI_DEL_V3} y esta máquina tiene la ${tiene}: con otra el archivo es otro`);
  const armado = spawnSync("stellar", ARMAR_EL_V3, { cwd: join(RAIZ, CARPETA_DEL_CONTRATO), stdio: ["ignore", "ignore", "inherit"] });
  if (armado.status !== 0) throw new Error("no se pudo armar (el error está arriba)");
  return readFileSync(join(RAIZ, DONDE_QUEDA_EL_WASM));
}

/** El rearmado y, si vino, el archivo que se dio: los dos tienen que ser el que se despliega. Devuelve el código de salida. */
export function comprobar(dado, { arma = armar, decir = console.log, quejarse = console.error, huella = HUELLA_DEL_V3 } = {}) {
  decir(`     el que se despliega: ${BYTES_DEL_V3} bytes, sha256 ${huella}`);
  const rearmado = comparar("rearmado acá", arma(), { decir, huella });
  const elDado = dado ? comparar(dado, readFileSync(resolve(dado)), { decir, huella }) : true;
  if (rearmado && elDado) return 0;
  quejarse("No es el archivo que se despliega. Si el contrato cambió a propósito, su huella se cambia en scripts/lib/huella-v3.mjs después de revisarlo de nuevo.");
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = comprobar(process.argv[2]);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
