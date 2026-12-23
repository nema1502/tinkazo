#!/usr/bin/env node
/**
 * Las imágenes de la gente de muestra de las páginas y del blog, en `public/gente/`. Quiénes son y de qué tamaño va cada una lo dice
 * `src/sitio/muestras.ts`. Se corre al cambiar ese archivo o los muñecos (`src/games/tres/gente/`), y no hace falta placa de video.
 *
 *   node scripts/retratos-del-sitio.mjs [--out public/gente]
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { launch } from "./lib/browser.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), ".."), args = process.argv.slice(2);
const salida = resolve(raiz, args.includes("--out") ? (args[args.indexOf("--out") + 1] ?? "public/gente") : "public/gente"), armado = join(raiz, ".video", "retratos");

await build({ root: raiz, configFile: false, logLevel: "warn", publicDir: false, build: { outDir: armado, emptyOutDir: true, target: "es2022", reportCompressedSize: false, rollupOptions: { input: join(raiz, "muestras/retratos.html") } } });
const servidor = await servirComoVercel({ dist: armado, vercel: {} }), chrome = await launch({ port: Number(process.env.CDP_PORT || 9357), width: 900, height: 600, exige3D: false });
try {
  const p = await chrome.open(`${servidor.base}/muestras/retratos.html`);
  if (!(await p.waitFor("window.muestraRetratos", 60_000)).ok) throw new Error(`la página no cargó: ${p.exceptions.join(" ")}`);
  mkdirSync(salida, { recursive: true });
  let total = 0;
  for (const [archivo, imagen] of await p.eval("muestraRetratos.todos()")) {
    const datos = Buffer.from(imagen.split(",")[1], "base64");
    writeFileSync(join(salida, basename(archivo)), datos);
    total += datos.length;
    console.log(`  ${basename(archivo)}: ${(datos.length / 1024).toFixed(1)} KB`);
  }
  console.log(`${(total / 1024).toFixed(0)} KB en total`);
} finally {
  await chrome.close();
  await servidor.cerrar();
  rmSync(armado, { recursive: true, force: true });
}
process.exit(0);
