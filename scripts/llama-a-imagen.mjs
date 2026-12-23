#!/usr/bin/env node
/**
 * Las imágenes de la llama que acompaña, en `public/llama/`: la llama lanuda de la carrera en sus cinco poses, con la luz de los retratos de
 * los muñecos, y sin fondo. Cada una va en dos tamaños: la grande para el blog y las páginas, y la chica para las ventanas.
 * Las poses están en `src/muestra-llama-a-imagen.ts`. Se corre al cambiar ese archivo o la llama de la carrera, y no hace falta placa de video.
 *
 *   node scripts/llama-a-imagen.mjs [--out carpeta]
 *
 * Escribe también `src/ui/llama-lanuda-datos.ts`: la silueta y la sombra de cada pose, y la huella que va en la dirección. Y la silueta y la huella en las hojas que
 * muestran la llama sin código (`CON_SILUETA`). Con `--out`, las imágenes y ese archivo quedan en la carpeta, para mirarlos antes, y lo demás no se toca.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { enLaPagina, launch } from "./lib/browser.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";
import { CON_SILUETA, conSiluetas, huellaDeLaFuente } from "./lib/llama-huella.mjs";
import { GRILLA, silueta } from "./lib/silueta-de-imagen.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), ".."), args = process.argv.slice(2), aparte = args.includes("--out") ? args[args.indexOf("--out") + 1] : undefined;
const salida = resolve(raiz, aparte ?? "public/llama"), datos = aparte ? join(salida, "llama-lanuda-datos.ts") : join(raiz, "src/ui/llama-lanuda-datos.ts"), armado = join(raiz, ".video", "llama");
/** Cómo termina el nombre, cuántos píxeles mide y cuántos bytes puede ocupar. */
const TAMANOS = [["", 480, 22 * 1024], ["-chica", 200, 8 * 1024]];

await build({ root: raiz, configFile: false, logLevel: "warn", publicDir: false, build: { outDir: armado, emptyOutDir: true, target: "es2022", reportCompressedSize: false, rollupOptions: { input: join(raiz, "muestras/llama-a-imagen.html") } } });
const servidor = await servirComoVercel({ dist: armado, vercel: {} }), chrome = await launch({ port: Number(process.env.CDP_PORT || 9357), width: 900, height: 600, exige3D: false });
try {
  const p = await chrome.open(`${servidor.base}/muestras/llama-a-imagen.html`);
  if (!(await p.waitFor("window.muestraLlama", 60_000)).ok) throw new Error(`la página no cargó: ${p.exceptions.join(" ")}`);
  mkdirSync(salida, { recursive: true });
  const huella = createHash("sha256"), siluetas = {}, sombras = [];
  for (const pose of (await p.eval("muestraLlama.poses")).sort()) {
    for (const [fin, lado, tope] of TAMANOS) {
      const url = await enLaPagina(p, (...pide) => window.muestraLlama.imagen(...pide), pose, lado, tope), imagen = Buffer.from(url.split(",")[1], "base64");
      writeFileSync(join(salida, `${pose}${fin}.webp`), imagen);
      huella.update(imagen);
      console.log(`  ${pose}${fin}: ${(imagen.length / 1024).toFixed(1)} KB`);
    }
    siluetas[pose] = silueta(await enLaPagina(p, (...pide) => window.muestraLlama.tapa(...pide), pose, GRILLA), true);
    sombras.push(`  ${pose}: [${(await enLaPagina(p, (cual) => window.muestraLlama.sombra(cual), pose)).join(", ")}],\n`);
  }
  const version = huella.digest("hex").slice(0, 6);
  writeFileSync(datos, `/**
 * La silueta de cada pose de la llama que acompaña, en un cuadro de 128, su sombra, en uno de 64, y la huella de sus imágenes, que va en la
 * dirección para que nadie siga con una vieja guardada. Lo escribe \`scripts/llama-a-imagen.mjs\`: no se edita a mano.
 */
export const SILUETAS = {
${Object.entries(siluetas).map(([pose, linea]) => `  ${pose}: "${linea}",\n`).join("")}} as const;

/** El medio de la sombra, su ancho y su alto a cada lado, y cuánto se nota. */
export const SOMBRAS = {
${sombras.join("")}} as const;

export const HUELLA = "${version}";

/** La del modelo, las poses y el guion con que se hicieron: si algo de eso cambia, una prueba pide sacarlas de nuevo. */
export const FUENTE = "${huellaDeLaFuente()}";
`);
  if (!aparte) for (const f of CON_SILUETA) writeFileSync(join(raiz, f), conSiluetas(readFileSync(join(raiz, f), "utf8"), siluetas, version));
} finally {
  await chrome.close();
  await servidor.cerrar();
  rmSync(armado, { recursive: true, force: true });
}
process.exit(0);
