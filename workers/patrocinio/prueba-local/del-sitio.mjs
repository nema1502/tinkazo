/**
 * Los módulos del sitio escritos en TypeScript (`src/...`), importados desde Node tal como los usa el sitio: la prueba de la
 * llave comprueba el sobre de la creación con `comprobarCreacion` de `src/llave/nacimiento.ts`, el mismo código que corre en el
 * navegador. Node ya quita los tipos solo. Lo que falta es lo que hace el empaquetador del sitio, y es lo único que se suma: un
 * import relativo sin extensión dentro de un módulo `.ts` de `src/` se resuelve al `.ts`, y un JSON que importa uno de ellos
 * lleva su atributo de tipo. Fuera de `src/` la resolución de Node no cambia. Se prueba en `del-sitio.test.mjs`, en un Node
 * aparte (el de las pruebas trae su propio cargador).
 */
import { registerHooks } from "node:module";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SRC = resolve(RAIZ, "src");
const SRC_URL = `${pathToFileURL(SRC).href}/`;

let puesta = false;

/** La resolución de los módulos del sitio, una vez por proceso. */
function ponerResolucion() {
  if (puesta) return;
  puesta = true;
  registerHooks({
    resolve(especificador, contexto, siguiente) {
      const padre = contexto.parentURL;
      const delSitio = typeof padre === "string" && padre.startsWith(SRC_URL) && padre.endsWith(".ts") && /^\.\.?\//.test(especificador);
      if (!delSitio) return siguiente(especificador, contexto);
      let r;
      try {
        r = siguiente(especificador, contexto);
      } catch {
        r = siguiente(`${especificador}.ts`, contexto);
      }
      if (r.url.endsWith(".json") && contexto.importAttributes?.type === undefined) return { ...r, importAttributes: { ...contexto.importAttributes, type: "json" } };
      return r;
    },
  });
}

/** Importa el módulo `.ts` de `src/` en `ruta` (relativa a la raíz del repositorio). Lanza con cualquier otra cosa. */
export async function importarDelSitio(ruta) {
  const archivo = resolve(RAIZ, String(ruta));
  if (!archivo.startsWith(SRC + sep) || !archivo.endsWith(".ts")) throw new Error(`importarDelSitio: ${ruta} no es un módulo .ts de src/`);
  ponerResolucion();
  return import(pathToFileURL(archivo).href);
}
