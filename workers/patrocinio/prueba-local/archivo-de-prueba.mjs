/**
 * `.prueba.json` del portero y su archivo de anteriores: ninguna semilla de la red de prueba se pierde. Lo usa
 * `preparar-testnet.mjs`, con y sin `--llave`.
 *
 * - Las semillas van primero, siempre: se anotan en `.prueba.json` antes de pedirle fondos al grifo o de mandar nada a la
 *   red, y lo que se deriva de ellas (`.dev.vars`) se escribe al final.
 * - Cada escritura es atómica: un archivo temporal en la misma carpeta (con un nombre que el `.gitignore` también cubre),
 *   `fsync` y `rename` sobre el definitivo. Un corte en el medio deja el archivo de antes o el de después, nunca uno a medias.
 * - Antes de reescribir `.prueba.json` por algo que se rehace (la base, la llave entera o una cuenta de sellar a medio crear),
 *   lo que había se agrega al final de `.prueba.anteriores.json`, con la hora y el motivo. Ese archivo solo crece, y se
 *   comprueba legible antes de crear nada: si no se puede leer, no se escribe nada y se avisa.
 * - `.dev.vars` también: antes de reescribirlo (porque no coincide con `.prueba.json` o porque se rehace la base), su texto se
 *   agrega a `.prueba.anteriores.json` (`archivarDevVars`).
 * - Con un `.prueba.json` que no se puede leer, o con un `.dev.vars` sin su `.prueba.json`, no se crea nada sin `--rehacer`,
 *   con `--llave` o sin ella (`planDeLaPreparacion`).
 *
 * También arma lo que escribe la base: el `.prueba.json` con las claves que lee `probar.mjs` (una prueba lo compara con su
 * texto) y el `.dev.vars` de siempre, que se vuelve a armar desde `.prueba.json` sin crear cuentas nuevas.
 */
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, writeSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";

/** Las claves de la base en `.prueba.json`: las que lee `probar.mjs`. */
export const CLAVES_DE_LA_BASE = Object.freeze(["patrocinadora", "fria", "worker", "pollarDePrueba", "adminToken"]);
/** La billetera de fondos de Pollar de la red de prueba que ya está en el toml del portero. */
const FONDOS_DE_POLLAR_DE_PRUEBA = "GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU";

/** El `.prueba.json` de la base. */
export function datosDeLaBase({ patrocinadora, fria, worker, pollarDePrueba, adminToken }) {
  return { aviso: "SOLO TESTNET", patrocinadora, fria, worker, pollarDePrueba, adminToken };
}

/** Si `.prueba.json` trae la base entera y terminada (no una que quedó a medio crear). */
export const tieneLaBase = (datos) => !!datos && datos.estadoBase !== "creando" && CLAVES_DE_LA_BASE.every((k) => typeof datos[k] === "string" && datos[k].length > 0);

/** El `.dev.vars` de la base, el de siempre. `cuentaDeFondos` es la cuenta pública de `pollarDePrueba`. */
export function devVarsDeLaBase({ worker, patrocinadora, adminToken }, cuentaDeFondos) {
  return [
    "# SOLO TESTNET. Lo lee `wrangler dev`. No se versiona (está en .gitignore). Nunca usar estas llaves en otra red.",
    `CLAVE_PATROCINADOR=${worker}`,
    `CUENTA_PATROCINADORA=${patrocinadora}`,
    `ADMIN_TOKEN=${adminToken}`,
    `PATROCINADORES_APP=${FONDOS_DE_POLLAR_DE_PRUEBA},${cuentaDeFondos}`,
    "",
  ].join("\n");
}

/**
 * Escribe `texto` en `ruta` de forma atómica: a un temporal en la misma carpeta, `fsync` y `rename`. El temporal se llama
 * `.prueba.<algo>.json`, que el `.gitignore` cubre: si el proceso muere antes del `rename`, lo que queda tampoco se versiona.
 */
export function escribirAtomico(ruta, texto) {
  const temporal = join(dirname(ruta), `.prueba.tmp-${basename(ruta).replace(/[^a-z0-9]/gi, "")}-${process.pid}-${randomBytes(4).toString("hex")}.json`);
  const fd = openSync(temporal, "w", 0o600);
  try {
    writeSync(fd, texto);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  try {
    renameSync(temporal, ruta);
  } catch (e) {
    rmSync(temporal, { force: true });
    throw e;
  }
  // La carpeta también, donde se puede (en Windows no se abre una carpeta para esto).
  if (process.platform !== "win32") {
    try {
      const d = openSync(dirname(ruta), "r");
      try {
        fsyncSync(d);
      } finally {
        closeSync(d);
      }
    } catch {
      /* sin fsync de la carpeta: el rename ya es atómico */
    }
  }
}

/** Lo que hay en `.prueba.json`, o null si no existe. Si no se puede leer como JSON, su texto tal cual. */
export function leerPrueba(ruta) {
  if (!existsSync(ruta)) return null;
  const texto = readFileSync(ruta, "utf8");
  try {
    return JSON.parse(texto);
  } catch {
    return { ilegible: texto };
  }
}

/**
 * Lo que hay en el archivo de anteriores: una lista, vacía si no existe. Lanza si existe y no se puede leer o no es una
 * lista: se llama antes de crear nada, así nunca se crea una cuenta que después no se puede anotar.
 */
export function leerAnteriores(rutaAnteriores) {
  if (!existsSync(rutaAnteriores)) return [];
  let anteriores;
  try {
    anteriores = JSON.parse(readFileSync(rutaAnteriores, "utf8"));
  } catch {
    throw new Error(`${rutaAnteriores} no se puede leer: no se crea ni se reescribe nada hasta arreglarlo a mano`);
  }
  if (!Array.isArray(anteriores)) throw new Error(`${rutaAnteriores} no es una lista: no se crea ni se reescribe nada hasta arreglarlo a mano`);
  return anteriores;
}

/**
 * Agrega lo que hay en `rutaPrueba` al final de `rutaAnteriores`, con la hora y el motivo, de forma atómica. No hace nada si
 * `rutaPrueba` no existe. Si el archivo de anteriores no se puede leer, lanza sin escribir: antes de perder algo, nada.
 */
export function archivar(rutaPrueba, rutaAnteriores, motivo, ahora = new Date()) {
  const datos = leerPrueba(rutaPrueba);
  if (datos === null) return false;
  const anteriores = leerAnteriores(rutaAnteriores);
  anteriores.push({ archivado: ahora.toISOString(), motivo, datos });
  escribirAtomico(rutaAnteriores, JSON.stringify(anteriores, null, 2));
  return true;
}

/**
 * Agrega el texto de `.dev.vars` al final de `rutaAnteriores`, con la hora y el motivo, antes de reescribirlo. No hace nada si
 * no existe o si lo último guardado de `.dev.vars` ya es ese mismo texto. Lanza sin escribir si el archivo de anteriores no se
 * puede leer.
 */
export function archivarDevVars(rutaDev, rutaAnteriores, motivo, ahora = new Date()) {
  if (!existsSync(rutaDev)) return false;
  const devVars = readFileSync(rutaDev, "utf8");
  const anteriores = leerAnteriores(rutaAnteriores);
  const ultimo = anteriores.findLast((x) => typeof x?.devVars === "string");
  if (ultimo?.devVars === devVars) return false;
  anteriores.push({ archivado: ahora.toISOString(), motivo, devVars });
  escribirAtomico(rutaAnteriores, JSON.stringify(anteriores, null, 2));
  return true;
}

/**
 * Qué hace `preparar-testnet.mjs` con lo que encuentra, igual con `--llave` que sin ella. `actual` es lo que dio `leerPrueba`.
 * Devuelve `{ detener }` con el motivo si no se crea nada, o `{ base, asegurar, llave }`: rehacer la base (que antes archiva
 * `.prueba.json` y `.dev.vars`), o solo volver a armar `.dev.vars` desde `.prueba.json`, y después lo de la llave.
 *  - Un `.prueba.json` que no se puede leer, sin `--rehacer`: se detiene. Rehacer la base crearía cuentas nuevas sin que nadie
 *    lo pidiera, y el `.dev.vars` que hay puede ser el bueno.
 *  - Un `.dev.vars` sin su `.prueba.json`, sin `--rehacer`: se detiene. Sus semillas y su clave no están en ningún otro lado.
 *  - Una base entera: se asegura `.dev.vars`. Una que falta o quedó a medio crear, o con `--rehacer`: se rehace.
 */
export function planDeLaPreparacion({ actual, hayDevVars, rehacer = false, conLlave = false }) {
  if (actual && typeof actual === "object" && Object.hasOwn(actual, "ilegible") && !rehacer) {
    return { detener: ".prueba.json no se puede leer: no se crea nada sin --rehacer. Arreglalo a mano, o pasá --rehacer (lo que hay en .prueba.json y en .dev.vars queda antes en .prueba.anteriores.json)." };
  }
  if (actual === null && hayDevVars && !rehacer) {
    return { detener: ".dev.vars ya existe sin su .prueba.json: no se rehace sin --rehacer (sus llaves de testnet siguen valiendo, y con --rehacer quedan antes en .prueba.anteriores.json)." };
  }
  const base = rehacer || !tieneLaBase(actual);
  return { detener: null, base, asegurar: !base, llave: conLlave };
}

/** Escribe `.prueba.json` entero, de forma atómica. */
export function escribirPrueba(ruta, datos) {
  escribirAtomico(ruta, JSON.stringify(datos, null, 2));
}

/**
 * La base nueva, con las semillas recién generadas y antes de mandar nada a la red: archiva lo que había (con todo lo de la
 * llave) y escribe la base marcada como a medio crear. `terminarBase` le saca la marca cuando la red la confirmó.
 */
export function escribirBaseNueva(rutaPrueba, rutaAnteriores, base, ahora = new Date()) {
  archivar(rutaPrueba, rutaAnteriores, "se rehízo la base", ahora);
  escribirPrueba(rutaPrueba, { ...datosDeLaBase(base), estadoBase: "creando" });
}

/** La base ya confirmada por la red: `.prueba.json` sin la marca de a medio crear. */
export function terminarBase(rutaPrueba) {
  const datos = leerPrueba(rutaPrueba);
  if (!datos || datos.ilegible !== undefined) throw new Error(".prueba.json no se puede leer para terminar la base");
  delete datos.estadoBase;
  escribirPrueba(rutaPrueba, datos);
}
