import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Las fotos de los juegos (`public/juegos/`) se piden con una marca de lo que traen, `?v=`. Su nombre no cambia y el navegador las guarda
 * un día: así, cuando se sacan otra vez, quien ya había entrado ve las nuevas y no las que tenía. La marca es una sola para toda la
 * carpeta, porque el código arma el nombre de cada foto recién al mostrarla. La página la recibe acá y el código, en
 * `import.meta.env.VITE_FOTOS`, que solo existe en el sitio armado.
 */
export function marcaDeLasFotos(carpeta: string): string {
  const suma = createHash("sha256"), fotos = (readdirSync(carpeta, { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".webp")).sort();
  for (const f of fotos) if (statSync(join(carpeta, f)).isFile()) suma.update(f).update(readFileSync(join(carpeta, f)));
  return `?v=${suma.digest("hex").slice(0, 8)}`;
}

/** La página con esa marca en cada foto de los juegos, también en las que elige el navegador por tamaño o por tema. */
export const conLaMarcaDeLasFotos = (html: string, marca: string): string => html.replace(/\/juegos\/[\w/-]+\.webp(?![\w?])/g, (foto) => foto + marca);
