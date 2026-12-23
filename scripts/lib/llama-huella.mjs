/** De qué salen las imágenes de la llama que acompaña: el modelo de la carrera, sus poses y cómo se arma cada imagen. Y dónde va escrita su silueta. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const FUENTES = ["src/games/llamas/carrera-3d-llama.ts", "src/muestra-llama-a-imagen.ts", "src/muestra-llama-piezas.ts", "scripts/llama-a-imagen.mjs", "scripts/lib/silueta-de-imagen.mjs"];

/** Las hojas que muestran la llama sin ningún código: cada una lleva escrita la silueta de la pose que muestra. */
export const CON_SILUETA = ["src/campana/cara/celular.css", "src/campana/campana.css", "public/verificado.html"];

/** La misma hoja con la silueta que tiene ahora cada pose: va después de la dirección de su imagen. */
export const conSiluetas = (hoja, siluetas) => hoja.replace(/(\/llama\/([a-z]+)\.webp\)[^]*?\bd=')M[^']*/g, (_todo, antes, pose) => antes + siluetas[pose]);

const enDisco = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../..", f), "utf8");

/** La huella de todo eso junto. `leer` es de dónde sale cada archivo. */
export function huellaDeLaFuente(leer = enDisco) {
  const s = createHash("sha256");
  for (const f of FUENTES) s.update(leer(f).replaceAll("\r\n", "\n"));
  return s.digest("hex").slice(0, 16);
}
