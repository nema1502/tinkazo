#!/usr/bin/env node
/**
 * Las imágenes de los iconos, `public/iconos/<cual>.webp`, sacadas de sus moldes en 3D (`src/games/tres/iconos/`) con la misma luz y el
 * mismo encuadre que los premios. No abre un navegador ni usa la placa: con los mismos moldes salen las mismas imágenes.
 *
 *   node scripts/iconos-a-imagen.mjs                todos
 *   node scripts/iconos-a-imagen.mjs candado llave  esos nada más
 *
 * Escribe también `src/iconos-vivos/dibujos.ts` (el color, los ojos y la silueta de cada uno) y `src/games/tres/iconos/huellas.json` (para la
 * prueba que avisa si un molde cambió y su imagen no). Usa ffmpeg con libwebp.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import "./lib/importar-ts.mjs";
import { huellaDeLosIconos, huellaDelPintorDeIconos } from "./lib/iconos-huella.mjs";
import { imagenDeMolde } from "./lib/imagen-de-vinilo.mjs";
import { huellasDe } from "./lib/premios-huella.mjs";

const RAIZ = new URL("../", import.meta.url), HUELLAS = new URL("src/games/tres/iconos/huellas.json", RAIZ), DATOS = new URL("src/iconos-vivos/dibujos.ts", RAIZ), SALIDA = new URL("public/iconos/", RAIZ);
/** Con más detalle que un premio, porque alguno se ve a 300 píxeles, y hasta 9 KB. */
const LADO = 384, TOPE = 9 * 1024;

const { ICONOS, moldearIcono } = await import("../src/games/tres/iconos/iconos.ts");
const todos = Object.keys(ICONOS), pedidos = process.argv.slice(2), van = pedidos.length ? pedidos : todos;
for (const p of van) if (!todos.includes(p)) throw new Error(`No hay un icono ${p}. Hay: ${todos.join(", ")}`);
mkdirSync(SALIDA, { recursive: true });

const leer = (f, no) => { try { return readFileSync(f, "utf8"); } catch { return no; } };
const huellas = JSON.parse(leer(HUELLAS, "{}")), datos = Object.fromEntries([...leer(DATOS, "").matchAll(/^ {2}(\w+): "([^"]+\|[^"]+)",\r?$/gm)].map((m) => [m[1], m[2]]));
if (pedidos.length && huellas.pintor !== huellaDelPintorDeIconos()) throw new Error("Cambió cómo se pintan: hay que sacarlos todos, sin nombrar ninguno.");
huellas.pintor = huellaDelPintorDeIconos();
for (const cual of van) {
  const abierto = moldearIcono(cual), cerrado = moldearIcono(cual, true), { webp, calidad, datos: suyos } = imagenDeMolde(abierto, cerrado, { lado: LADO, tope: TOPE });
  writeFileSync(new URL(`${cual}.webp`, SALIDA), webp);
  datos[cual] = suyos;
  huellas[cual] = huellasDe(abierto, cerrado);
  console.log(`${cual}: ${webp.length} bytes, calidad ${calidad}`);
}
const faltan = todos.filter((c) => !datos[c]);
if (faltan.length) throw new Error(`Faltan ${faltan.join(", ")}: la primera vez hay que sacarlos todos.`);
writeFileSync(HUELLAS, `${JSON.stringify(Object.fromEntries(["pintor", ...todos].map((c) => [c, huellas[c]]))).replace(/,"(?=\w+":)/g, ',\n"')}\n`);
writeFileSync(DATOS, `/**
 * Los iconos de vinilo que hay, y lo que hace falta para mostrar la imagen de cada uno. Lo escribe \`scripts/iconos-a-imagen.mjs\` a partir de
 * los moldes de \`src/games/tres/iconos/\`: no se edita a mano. Cada renglón se lee como los de los premios (\`src/premios-vivos/dibujos.ts\`).
 */
export const ICONOS_DE_VINILO = {
${todos.map((c) => `  ${c}: ${JSON.stringify(datos[c])},\n`).join("")}} as const;

/** La huella de las imágenes. Va en su dirección: si se rehace alguna, nadie sigue con la que tenía guardada. */
export const HUELLA_DE_LOS_ICONOS = "${huellaDeLosIconos(todos)}";

export type IconoDeVinilo = keyof typeof ICONOS_DE_VINILO;
`);
