#!/usr/bin/env node
/**
 * Las imágenes de las cosas del blog, `public/cosas/<cual>.webp`, sacadas de sus moldes en 3D (`src/games/tres/cosas/moldes.ts`) con la misma luz y
 * el mismo encuadre que los premios. No abre un navegador ni usa la placa: con los mismos moldes salen las mismas imágenes.
 *
 *   node scripts/cosas-a-imagen.mjs              todas
 *   node scripts/cosas-a-imagen.mjs lista lupa   esas nada más
 *
 * Escribe también `src/blog/cosas/dibujos.ts` (la silueta de cada una, que se ve mientras la imagen no llegó) y `src/blog/cosas/huellas.json`
 * (para la prueba que avisa si un molde cambió y su imagen no). Usa ffmpeg con libwebp.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { huellaDeLasCosas, huellaDelPintorDeCosas } from "./lib/cosas-huella.mjs";
import { pintar } from "./lib/pintor-de-vinilo.mjs";
import { huellasDe } from "./lib/premios-huella.mjs";
import { GRILLA, silueta } from "./lib/silueta-de-imagen.mjs";

const RAIZ = new URL("../", import.meta.url), HUELLAS = new URL("src/blog/cosas/huellas.json", RAIZ), DATOS = new URL("src/blog/cosas/dibujos.ts", RAIZ), SALIDA = new URL("public/cosas/", RAIZ);
/** Más detalle que un premio, porque en una escena se ven a 300 píxeles, y hasta 10 KB. */
const LADO = GRILLA * 3, TOPE = 10 * 1024;

const { moldear, COSAS } = await import("../src/games/tres/cosas/moldes.ts"), todas = Object.keys(COSAS), pedidas = process.argv.slice(2), van = pedidas.length ? pedidas : todas;
for (const c of van) if (!todas.includes(c)) throw new Error(`No hay una cosa ${c}. Hay: ${todas.join(", ")}`);
mkdirSync(SALIDA, { recursive: true });

/** Cuánto tapa la imagen en cada cuadrito de la grilla. */
function loQueTapa(rgba) {
  const k = LADO / GRILLA;
  return Array.from({ length: GRILLA * GRILLA }, (_, i) => {
    let suma = 0;
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) suma += rgba[4 * ((Math.floor(i / GRILLA) * k + y) * LADO + (i % GRILLA) * k + x) + 3];
    return suma / (k * k);
  });
}
/** La imagen más linda que entra. La transparencia va con menos escalones: a la vista es igual, y se guarda en la mitad. */
function comoWebp(rgba) {
  for (let o = 3; o < rgba.length; o += 4) { const paso = rgba[o] < 112 ? 4 : 16; if (rgba[o] < 250) rgba[o] = Math.round(rgba[o] / paso) * paso; }
  for (let calidad = 90; calidad >= 50; calidad -= 2) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${LADO}x${LADO}`, "-i", "-", "-frames:v", "1", "-c:v", "libwebp", "-quality", String(calidad), "-compression_level", "6", "-preset", "picture", "-f", "webp", "-"], { input: rgba, maxBuffer: 1 << 24 });
    if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`);
    if (r.stdout.length <= TOPE) return [r.stdout, calidad];
  }
  throw new Error(`no entra en ${TOPE} bytes`);
}

const leer = (f, no) => { try { return readFileSync(f, "utf8"); } catch { return no; } };
const huellas = JSON.parse(leer(HUELLAS, "{}")), siluetas = Object.fromEntries([...leer(DATOS, "").matchAll(/^ {2}(\w+): "([^"]+)",\r?$/gm)].map((m) => [m[1], m[2]]));
if (pedidas.length && huellas.pintor !== huellaDelPintorDeCosas()) throw new Error("Cambió cómo se pintan: hay que sacarlas todas, sin nombrar ninguna.");
huellas.pintor = huellaDelPintorDeCosas();
for (const cual of van) {
  const pieza = moldear(cual), rgba = pintar(pieza, LADO);
  siluetas[cual] = silueta(loQueTapa(rgba));
  const [webp, calidad] = comoWebp(rgba);
  writeFileSync(new URL(`${cual}.webp`, SALIDA), webp);
  huellas[cual] = huellasDe(pieza, moldear(cual, true));
  console.log(`${cual}: ${(webp.length / 1024).toFixed(1)} KB, calidad ${calidad}`);
}
const faltan = todas.filter((c) => !siluetas[c]);
if (faltan.length) throw new Error(`Faltan ${faltan.join(", ")}: la primera vez hay que sacarlas todas.`);
writeFileSync(HUELLAS, `${JSON.stringify(Object.fromEntries(["pintor", ...todas].map((c) => [c, huellas[c]]))).replace(/,"(?=\w+":)/g, ',\n"')}\n`);
writeFileSync(DATOS, `/**
 * Las cosas de vinilo que hay para el blog, con la silueta de cada una en un cuadro de 64 y la huella de sus imágenes, que va en la dirección
 * para que nadie siga con una vieja guardada. Lo escribe \`scripts/cosas-a-imagen.mjs\` a partir de \`games/tres/cosas/moldes.ts\`: no se edita a mano.
 */
export const SILUETAS = {
${todas.map((c) => `  ${c}: "${siluetas[c]}",\n`).join("")}} as const;

export const HUELLA = "${huellaDeLasCosas(todas)}";
`);
