import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { repartir } from "./partes.mjs";

/**
 * Cómo se reparte la batería de Vitest entre las máquinas de la revisión (`--shard=2/6`). Vitest la corta por el nombre de cada archivo,
 * sin mirar cuánto tarda, y una parte terminaba en tres minutos y otra en doce. Acá cada archivo pesa los segundos que tardó en la
 * revisión de GitHub (`segundos-de-las-pruebas.json`, los de cinco o más), y adentro de cada parte lo más pesado sale primero.
 *
 * La tabla no hace falta tenerla al día: lo que no está pesa medio segundo, lo que ya no existe no molesta, y cada archivo cae siempre en
 * una sola parte. Si con el tiempo una parte vuelve a tardar mucho más que las otras, se rehace con los tiempos de una corrida.
 */
let segundos;
/** Se lee recién al repartir: `vite.config.ts` trae este archivo también para armar el sitio, y ahí no hace falta. */
const tabla = () => (segundos ??= JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "segundos-de-las-pruebas.json"), "utf8")));

/** Lo que tarda un archivo, por su dirección desde la raíz. */
export const pesoDe = (ruta) => tabla()[ruta] ?? 0.5;

export class PruebasParejas {
  constructor(vitest) {
    this.config = vitest.config;
  }

  #ruta(archivo) {
    return relative(this.config.root, archivo.moduleId).replaceAll("\\", "/");
  }

  shard(archivos) {
    const { index, count } = this.config.shard;
    const porRuta = new Map(archivos.map((a) => [this.#ruta(a), a]));
    return repartir([...porRuta.keys()], pesoDe, count)[index - 1].map((ruta) => porRuta.get(ruta));
  }

  sort(archivos) {
    const peso = new Map(archivos.map((a) => [a, pesoDe(this.#ruta(a))]));
    return [...archivos].sort((a, b) => peso.get(b) - peso.get(a));
  }
}
