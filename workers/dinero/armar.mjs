#!/usr/bin/env node
/**
 * Arma la página de `pagina/` en un solo HTML: el guion y el estilo van adentro, y la política de contenido lleva la huella
 * (SHA-256) de cada uno. Cualquier otro guion, aunque alguien lograra meterlo en la página, no corre.
 *
 * Lo corre wrangler antes de desplegar y de abrir en local (`[build]` de `wrangler.toml`) y deja `armado/pagina.js`. Las
 * pruebas usan `armar()` directo.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const aqui = dirname(fileURLToPath(import.meta.url));
const deLaPagina = (nombre) => join(aqui, "pagina", nombre);
/** El navegador lee los finales de línea como uno solo antes de sacar la huella: acá también. */
const conUnSoloFinal = (texto) => texto.replaceAll("\r\n", "\n");
const huella = (texto) => `'sha256-${createHash("sha256").update(texto, "utf8").digest("base64")}'`;

/** El guion de la página, en un solo archivo. */
async function guion() {
  const salida = await build({
    configFile: false,
    envDir: false,
    root: deLaPagina(""),
    logLevel: "warn",
    build: { write: false, minify: true, target: "es2020", lib: { entry: deLaPagina("entrada.ts"), formats: ["iife"], name: "pagina" } },
  });
  const trozos = [salida].flat().flatMap((s) => s.output);
  if (trozos.length !== 1 || trozos[0].type !== "chunk") throw new Error("la página tiene que salir en un solo guion");
  return conUnSoloFinal(trozos[0].code).trim();
}

/** Pone `texto` donde el molde dice `marca`, que tiene que estar una sola vez. */
function poner(molde, marca, texto) {
  const partes = molde.split(marca);
  if (partes.length !== 2) throw new Error(`el molde tiene que decir ${marca} una sola vez`);
  return partes.join(texto);
}

/** La página y su política de contenido. */
export async function armar() {
  const codigo = await guion();
  const estilo = conUnSoloFinal(readFileSync(deLaPagina("estilo.css"), "utf8")).trim();
  // Adentro del HTML, estas letras cerrarían el guion o el estilo antes de tiempo.
  for (const corte of ["</", "<!--"]) {
    if (codigo.includes(corte) || estilo.includes(corte)) throw new Error(`el guion o el estilo trae ${corte}`);
  }
  const molde = conUnSoloFinal(readFileSync(deLaPagina("pagina.html"), "utf8"));
  const html = poner(poner(molde, "/*ESTILO*/", estilo), "/*GUION*/", codigo);
  const politica = [
    "default-src 'none'",
    `script-src ${huella(codigo)}`,
    `style-src ${huella(estilo)}`,
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
  ].join("; ");
  return { html, politica };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { html, politica } = await armar();
  mkdirSync(join(aqui, "armado"), { recursive: true });
  writeFileSync(join(aqui, "armado", "pagina.js"), `export const PAGINA = ${JSON.stringify(html)};\nexport const POLITICA = ${JSON.stringify(politica)};\n`);
  console.log(`La página quedó armada: ${Buffer.byteLength(html)} bytes.`);
}
