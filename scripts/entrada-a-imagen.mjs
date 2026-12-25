#!/usr/bin/env node
/**
 * Las imágenes de la ventana de entrar, en `public/entrada/`: la gente que se turna en el círculo (`src/ingreso/escena/elenco-datos.ts`) y las dos
 * cosas de vinilo que solo se ven ahí (`src/games/tres/entrada/moldes.ts`). Se corre al cambiar uno de esos archivos o los muñecos
 * (`src/games/tres/gente/`). No hace falta placa de video. La gente pide un Chrome, y las cosas, ffmpeg con libwebp.
 *
 *   node scripts/entrada-a-imagen.mjs [--out public/entrada] [--solo gente|cosas]
 *
 * El salar (`salar.webp` y `salar-light.webp`) es un fondo hecho aparte: este guion no lo toca.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import "./lib/importar-ts.mjs";
import { launch } from "./lib/browser.mjs";
import { imagenDeMolde } from "./lib/imagen-de-vinilo.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), ".."), args = process.argv.slice(2);
const salida = resolve(raiz, args.includes("--out") ? (args[args.indexOf("--out") + 1] ?? "public/entrada") : "public/entrada"), armado = join(raiz, ".video", "entrada");
const guardar = (nombre, datos) => {
  writeFileSync(join(salida, basename(nombre)), datos);
  console.log(`  ${basename(nombre)}: ${(datos.length / 1024).toFixed(1)} KB`);
};
mkdirSync(salida, { recursive: true });

const solo = args.includes("--solo") ? args[args.indexOf("--solo") + 1] : "";

const { COSAS_DE_ENTRAR, moldearCosaDeEntrar } = await import("../src/games/tres/entrada/moldes.ts");
if (solo !== "gente") for (const cual of Object.keys(COSAS_DE_ENTRAR)) guardar(`${cual}.webp`, imagenDeMolde(moldearCosaDeEntrar(cual), moldearCosaDeEntrar(cual, true), { lado: 384, tope: 10 * 1024 }).webp);
if (solo === "cosas") process.exit(0);

const { build } = await import("vite");
await build({ root: raiz, configFile: false, logLevel: "warn", publicDir: false, build: { outDir: armado, emptyOutDir: true, target: "es2022", reportCompressedSize: false, rollupOptions: { input: join(raiz, "muestras/entrada.html") } } });
const servidor = await servirComoVercel({ dist: armado, vercel: {} }), chrome = await launch({ port: Number(process.env.CDP_PORT || 9358), width: 900, height: 600, exige3D: false });
try {
  const p = await chrome.open(`${servidor.base}/muestras/entrada.html`);
  if (!(await p.waitFor("window.muestraEntrada", 60_000)).ok) throw new Error(`la página no cargó: ${p.exceptions.join(" ")}`);
  for (const [archivo, imagen] of await p.eval("muestraEntrada.todos()")) guardar(archivo, Buffer.from(imagen.split(",")[1], "base64"));
} finally {
  await chrome.close();
  await servidor.cerrar();
  rmSync(armado, { recursive: true, force: true });
}
process.exit(0);
