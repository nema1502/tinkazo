#!/usr/bin/env node
/**
 * Deja listas las pistas de música de los juegos para que el Worker las entregue. Dos caminos (ver README.md):
 *
 *   node subir.mjs --desde <carpeta con los mp3> --copiar [--seco]
 *     Copia las pistas a camas/ (junto a este guion, fuera del repositorio), que el Worker entrega como archivos
 *     propios: después se despliega con `wrangler deploy`.
 *   node subir.mjs --desde <carpeta con los mp3> [--seco] [--bucket tinkazo-musica]
 *     Las sube a R2 (cuando R2 esté habilitado en la cuenta).
 *   MUSICA_DIR=<carpeta> node subir.mjs ...
 *
 * La carpeta no está en el repositorio (la música no se versiona, ver README.md): se pasa con `--desde` o con la
 * variable `MUSICA_DIR`. Solo entran pistas por secciones, `<juego>-<versión>-<sección>.mp3` (por ejemplo
 * `race-d2-cuerpo.mp3`), y de cada juego y versión las cinco secciones. Cualquier otro archivo de la carpeta, una
 * pista sin alguna de sus secciones o un archivo que no parece mp3 frenan todo antes de copiar o subir nada.
 *
 * `--seco` no toca nada: revisa la carpeta y muestra qué copiaría o subiría y cuánto pesa. Sin `--seco` y sin
 * `--copiar`, usa `wrangler r2 object put --remote` con la sesión de `wrangler login` de la cuenta de Tinkazo.
 */
import { spawnSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { revisarNombres } from "./nombres-de-pistas.mjs";

const args = process.argv.slice(2);
const valor = (nombre) => {
  const i = args.indexOf(nombre);
  return i >= 0 ? args[i + 1] : undefined;
};
const seco = args.includes("--seco");
const copiar = args.includes("--copiar");
const destinoCamas = join(dirname(fileURLToPath(import.meta.url)), "camas");
const bucket = valor("--bucket") ?? "tinkazo-musica";
const carpeta = valor("--desde") ?? process.env.MUSICA_DIR;

const falla = (mensaje) => {
  console.error(`ERROR: ${mensaje}`);
  process.exit(1);
};
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

if (!carpeta) falla("falta la carpeta con los mp3: --desde <carpeta> o la variable MUSICA_DIR.");
const raiz = resolve(carpeta);
if (!existsSync(raiz)) falla(`la carpeta no existe: ${raiz}`);

/** Un mp3 empieza con una etiqueta ID3 o con un cuadro de audio (11 bits en 1). */
function pareceMp3(ruta) {
  const fd = openSync(ruta, "r");
  try {
    const b = Buffer.alloc(3);
    readSync(fd, b, 0, 3, 0);
    return b.toString("latin1") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
  } finally {
    closeSync(fd);
  }
}

// Primero se revisa todo: ninguna copia ni subida a medias por un archivo que sobraba o faltaba.
const nombres = readdirSync(raiz, { withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => e.name)
  .sort();
const { pistas, malos, incompletas } = revisarNombres(nombres);
if (malos.length) falla(`en ${raiz} hay archivos que no son pistas por secciones (<juego>-<versión>-<sección>.mp3): ${malos.join(", ")}. No se copió ni se subió nada.`);
if (incompletas.length) falla(`a estas pistas les faltan secciones: ${incompletas.join("; ")}. No se copió ni se subió nada.`);
if (!pistas.length) falla(`no hay ninguna pista en ${raiz}.`);

const archivos = pistas.map((nombre) => {
  const ruta = join(raiz, nombre);
  return { nombre, ruta, bytes: statSync(ruta).size };
});
const noMp3 = archivos.filter((a) => a.bytes === 0 || !pareceMp3(a.ruta)).map((a) => a.nombre);
if (noMp3.length) falla(`no parecen mp3 (vacíos o de otro formato): ${noMp3.join(", ")}. No se copió ni se subió nada.`);

let total = 0;
for (const [i, { nombre, ruta, bytes }] of archivos.entries()) {
  const destino = copiar ? join(destinoCamas, nombre) : `${bucket}/${nombre}`;
  if (seco) {
    console.log(`SECO  ${destino}  ${kb(bytes)}  (desde ${ruta})`);
  } else if (copiar) {
    mkdirSync(destinoCamas, { recursive: true });
    copyFileSync(ruta, destino);
    console.log(`COPIÓ ${nombre}  ${kb(bytes)}  (a camas/)`);
  } else {
    const r = spawnSync("npx", ["wrangler@4", "r2", "object", "put", destino, "--file", ruta, "--content-type", "audio/mpeg", "--remote"], {
      stdio: ["ignore", "inherit", "inherit"],
      shell: process.platform === "win32",
    });
    const subidos = archivos.slice(0, i).map((a) => a.nombre).join(", ") || "ninguno";
    if (r.status !== 0) falla(`wrangler falló al subir ${destino} (código ${r.status ?? "ninguno"}). Ya subidos: ${subidos}.`);
    console.log(`SUBIÓ ${destino}  ${kb(bytes)}`);
  }
  total += bytes;
}
const verbo = seco ? (copiar ? "Copiaría" : "Subiría") : copiar ? "Copió" : "Subió";
console.log(`${verbo} ${archivos.length} pistas, ${(total / 1048576).toFixed(2)} MB en total${seco ? " (en seco: no se copió ni se subió nada)." : "."}`);
