/** Las huellas del micro de la espera: la de su molde, que cambia si cambia algo de lo que se pinta, y la de sus imágenes. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PINTURAS } from "../../src/ui/espera-viva/micro/medidas.ts";

const de = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");
const lee = (url) => readFileSync(url, "utf8").replaceAll("\r\n", "\n");
/** Lo que un archivo trae de otro del proyecto, y los dibujos que lee. Un tipo no cambia una imagen. */
const TRAE = /(?:^|[\s;,])(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?"(\.[^"]+)"|import\("(\.[^"]+)"\)|new URL\("(\.[^"]+\.svg)"/g;
/** Estos no deciden cómo sale una imagen: calculan la huella, y dejan que un guion lea TypeScript. */
const APARTE = /\/(?:micro-huella|importar-ts)\.mjs$/;

/** Todo lo que decide cómo sale una imagen: el guion que las saca y lo que usa, hasta el final. Se arma solo, así no se olvida ninguno. */
export function fuentesDelMolde(desde = new URL("../micro-a-imagen.mjs", import.meta.url)) {
  const van = new Map(), faltan = [desde];
  for (let url = faltan.pop(); url; url = faltan.pop()) {
    if (van.has(url.href) || APARTE.test(url.pathname)) continue;
    const texto = lee(url);
    van.set(url.href, texto);
    if (url.pathname.endsWith(".svg")) continue;
    for (const [, a, b, c] of texto.matchAll(TRAE)) {
      const cual = a ?? b ?? c;
      faltan.push(new URL(/\.\w+$/.test(cual) ? cual : `${cual}.ts`, url));
    }
  }
  return van;
}

export const huellaDelMolde = () => de([...fuentesDelMolde()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, texto]) => texto)).slice(0, 16);
export const HOJAS = [...PINTURAS.keys(), "comun", "placas"].flatMap((h) => [`${h}`, `${h}-g`]);
export const huellaDeLasImagenes = () => de(HOJAS.map((h) => readFileSync(new URL(`../../public/micro/${h}.webp`, import.meta.url)))).slice(0, 6);
