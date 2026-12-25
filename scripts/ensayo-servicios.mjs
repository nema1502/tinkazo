#!/usr/bin/env node
/**
 * El ensayo entero del portero y de la sala antes de publicarlos, en la red de prueba y con cuentas creadas en el momento. No
 * publica nada, no usa ninguna clave nuestra y no toca la red principal. Cómo se corre con un botón: docs/operacion.md, El ensayo
 * antes de publicar el portero o la sala.
 *
 *   node scripts/ensayo-servicios.mjs [parte...] [--sala <commit de la sala publicada>] [--salida carpeta] [--minutos 45]
 *   node scripts/ensayo-servicios.mjs --elegir      (lo usa GitHub: pasa VERSION y SALA_PUBLICADA a commits enteros)
 *
 * Sin partes corre todas, y solo así puede decir que se puede publicar: el portero, o el portero y la sala si se le dio el commit
 * de la que está publicada. Mira la copia después de cada parte, y si cambió ya no lo dice. Deja el registro de cada parte y
 * resumen.md en la carpeta de salida (por defecto .wrangler/ensayo-servicios, que git ignora), con las claves tapadas. Sale con 0
 * si todo lo que corrió salió bien, con 1 si algo falló y con 2 si se lo llamó mal.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { crearRedactor, secretosParaRedactar } from "../workers/patrocinio/prueba-local/redactar.mjs";
import { correrPartes, correrPrograma, elegirVersiones, partesDelEnsayo, porQueNoAlcanza, resumenDelEnsayo, salioBien } from "./lib/ensayo-servicios.mjs";
import { buscarWrangler, versionDe } from "./lib/wrangler-local.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const git = (args) => {
  const r = spawnSync("git", args, { cwd: RAIZ, encoding: "utf8" });
  return r.status === 0 ? r.stdout : null;
};
const mal = (mensaje) => {
  console.error(mensaje);
  process.exit(2);
};

let leido;
try {
  leido = parseArgs({ allowPositionals: true, options: { elegir: { type: "boolean" }, sala: { type: "string", default: "" }, salida: { type: "string" }, minutos: { type: "string", default: "45" } } });
} catch (e) {
  mal(String(e.message));
}
const { values, positionals } = leido;

if (values.elegir) {
  try {
    const elegido = elegirVersiones({ version: process.env.VERSION, sala: process.env.SALA_PUBLICADA, git });
    console.log(`Se ensaya ${elegido.commit}${elegido.sala ? `, contra la sala publicada ${elegido.sala}` : ""}`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `commit=${elegido.commit}\nsala=${elegido.sala}\n`);
    process.exit(0);
  } catch (e) {
    console.error(e.message);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `# No se puede publicar todavía\n\n${e.message}\n`);
    process.exit(1);
  }
}

const minutos = Number(values.minutos);
if (!(minutos > 0)) mal("--minutos: un número mayor que 0");
if (values.sala && !/^[0-9A-Za-z][\w./+-]*$/.test(values.sala)) mal("--sala: una rama, una etiqueta o un commit");
const todas = partesDelEnsayo({ salaPublicada: values.sala });
const desconocida = positionals.find((x) => !todas.some((p) => p.clave === x));
if (desconocida !== undefined) mal(`No hay una parte ${desconocida}. Las partes: ${todas.map((p) => p.clave).join(", ")}`);
if (positionals.includes("sala-vieja") && !values.sala) mal("sala-vieja pide --sala <commit de la sala publicada>");
const partes = positionals.length ? todas.filter((p) => positionals.includes(p.clave)) : todas;

const salida = resolve(values.salida ?? join(RAIZ, ".wrangler", "ensayo-servicios"));
mkdirSync(salida, { recursive: true });
const mirarLaCopia = () => ({ commit: git(["rev-parse", "HEAD"])?.trim() ?? "desconocido", cambios: git(["status", "--porcelain"]) !== "" });
const { commit } = mirarLaCopia();
let incompleto = null;

const redactor = crearRedactor();
/** Lo que se muestra y se guarda, tapado con las claves de prueba que existan en ese momento. */
const tapar = (texto) => {
  redactor.sumar(secretosParaRedactar(join(RAIZ, "workers", "patrocinio")));
  return redactor.texto(texto);
};

let vivo = null;
for (const senal of ["SIGINT", "SIGTERM"]) {
  process.once(senal, () => {
    if (!vivo) process.exit(130);
    vivo.once("exit", () => process.exit(130));
    vivo.kill("SIGTERM");
  });
}

/** Una parte, con su registro tapado en la carpeta de salida. */
async function correr(parte, tope) {
  console.log(`\n== ${parte.nombre} (${parte.clave})`);
  const alNacer = (hijo) => (vivo = hijo);
  const r = parte.npx
    ? await correrPrograma("npx", parte.npx, { tope, cwd: RAIZ, shell: process.platform === "win32", alNacer })
    : await correrPrograma(process.execPath, parte.orden, { tope, cwd: RAIZ, alNacer });
  vivo = null;
  const texto = tapar(r.texto);
  writeFileSync(join(salida, `${parte.clave}.txt`), texto);
  return { ...r, texto };
}

/** El resumen se escribe entero después de cada parte: si algo corta la corrida, queda lo que ya se sabe. */
function anotar(resultados, r) {
  if (r) {
    console.log(`   ${r.estado}: ${r.bien} bien, ${r.mal} mal, ${Math.round(r.ms / 1000)} s${r.razon ? `. ${r.razon}` : ""}`);
    for (const linea of r.detalle) console.log(`   | ${linea.slice(0, 260)}`);
  }
  const js = buscarWrangler();
  const wrangler = js && (versionDe(js) ?? "desconocida");
  incompleto ??= porQueNoAlcanza({ soloUnas: positionals.length > 0, commit, ahora: mirarLaCopia(), wrangler });
  const resumen = resumenDelEnsayo({ commit, salaPublicada: values.sala, wrangler, resultados, incompleto });
  writeFileSync(join(salida, "resumen.md"), resumen);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, resumen);
  return resumen;
}

console.log(`El ensayo de ${commit}`);
const resultados = await correrPartes(partes, { correr, alTerminar: anotar, hasta: Date.now() + minutos * 60_000 });
console.log(`\n${anotar(resultados)}`);
process.exit(salioBien(resultados) ? 0 : 1);
