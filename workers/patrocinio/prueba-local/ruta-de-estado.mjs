/**
 * Dónde puede ir el archivo de estado entre fases de `probar-llave.mjs` (`--estado`): ahí se escriben sesiones vivas, un token
 * y los datos de las personas de la prueba. Solo dentro de la carpeta de las corridas (`.wrangler/prueba-local/`, donde el
 * corredor arma la suya), y solo si git la ignora de verdad (`git check-ignore`, que no da por ignorado un archivo seguido).
 * Cualquier ruta del árbol versionado, fuera de esa carpeta o que salga de ella por un enlace, se rechaza antes de escribir o
 * leer nada. Se prueba en `ruta-de-estado.test.mjs`.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { RAIZ } from "../../../scripts/lib/wrangler-local.mjs";

/** La carpeta de las corridas locales, ignorada por git. */
export const carpetaDeCorridas = (raiz = RAIZ) => join(raiz, ".wrangler", "prueba-local");

/** Si `ruta` está dentro de `carpeta` (no es la carpeta misma ni sale de ella). */
function adentro(ruta, carpeta) {
  const r = relative(carpeta, ruta);
  return r !== "" && !r.startsWith("..") && !isAbsolute(r);
}

/**
 * La ruta absoluta del archivo de estado, o lanza si no puede ir ahí. `raiz` es la raíz del repositorio (una prueba pasa otra).
 * La carpeta que lo contiene tiene que existir (el corredor la crea al levantar el portero).
 */
export function revisarRutaDeEstado(ruta, { raiz = RAIZ } = {}) {
  if (typeof ruta !== "string" || !ruta.trim()) throw new Error("--estado: falta la ruta del archivo de estado");
  const carpeta = carpetaDeCorridas(raiz);
  const absoluta = resolve(ruta);
  const dentro = `.wrangler/prueba-local/<corrida>/`;
  if (!adentro(absoluta, carpeta) || !existsSync(carpeta)) throw new Error(`--estado: ${ruta} no está dentro de ${dentro}, la carpeta ignorada de las corridas (ahí se escriben sesiones y tokens)`);
  if (!existsSync(dirname(absoluta))) throw new Error(`--estado: la carpeta de ${ruta} no existe (la crea el corredor al levantar el portero)`);
  // Un enlace en el camino no la puede sacar de la carpeta de las corridas.
  const real = join(realpathSync(dirname(absoluta)), basename(absoluta));
  if (!adentro(real, realpathSync(carpeta))) throw new Error(`--estado: ${ruta} sale de ${dentro} por un enlace`);
  // Y git tiene que ignorarla: un archivo seguido, o una carpeta sin la regla del .gitignore, no pasa.
  if (!ignoradaPorGit(absoluta, raiz)) throw new Error(`--estado: ${ruta} no está ignorada por git (git check-ignore): no se escriben sesiones ni tokens ahí`);
  return absoluta;
}

/** Si git ignora `ruta` en el repositorio de `raiz` (un archivo seguido no cuenta como ignorado). Si git no corre, no. */
function ignoradaPorGit(ruta, raiz) {
  const g = spawnSync("git", ["check-ignore", "-q", ruta], { cwd: raiz, stdio: "ignore", windowsHide: true });
  return !g.error && g.status === 0;
}

/** La carpeta existente más cercana a `ruta`, subiendo. */
function existenteMasCercana(ruta) {
  let d = ruta;
  while (!existsSync(d)) {
    const arriba = dirname(d);
    if (arriba === d) return d;
    d = arriba;
  }
  return d;
}

/**
 * Lo que dice git de una carpeta cuando se le pregunta si está en un árbol de trabajo (`git rev-parse --is-inside-work-tree`,
 * con su salida en inglés): `"arbol"` si sí, `"afuera"` solo si dice claramente que ahí no hay ningún repositorio, subiendo
 * hasta la raíz (`not a git repository (or any of the parent directories)`) o hasta la frontera de un sistema de archivos
 * (`not a git repository (or any parent up to mount point ...)`, con `Stopping at filesystem boundary`), y `"sin-git"` para todo
 * lo demás: git que no corre, un repositorio que git no quiere mirar (de otro dueño, sin `safe.directory`), un `.git` roto, la
 * carpeta `.git` misma o una respuesta que no se entiende.
 */
export function queDiceGitDelArbol({ error = null, status, stdout = "", stderr = "" }) {
  if (error) return "sin-git";
  if (status === 0) return String(stdout).trim() === "true" ? "arbol" : "sin-git";
  return /not a git repository \(or any (of the parent directories|parent up to mount point [^)\r\n]*)\)/.test(String(stderr)) ? "afuera" : "sin-git";
}

/**
 * Qué dice git de `ruta`, preguntándole desde la carpeta existente más cercana a ella (no desde esta copia: la ruta puede caer
 * en otra copia del mismo repositorio o en otro repositorio). Falla cerrado: `"afuera"` solo si git dice claramente que ahí no
 * hay ningún repositorio (`queDiceGitDelArbol`); `"ignorada"` si está en un árbol de trabajo que la ignora (un archivo seguido
 * no cuenta); `"versionada"` si está en uno que no la ignora; y `"sin-git"` para todo lo demás. La búsqueda del repositorio
 * cruza los sistemas de archivos (`GIT_DISCOVERY_ACROSS_FILESYSTEM`): una carpeta montada adentro de un árbol de trabajo
 * cuenta como de ese árbol.
 */
export function queDiceGit(ruta) {
  const carpeta = existenteMasCercana(dirname(ruta));
  // En inglés, para poder leer el motivo de una falla, y buscando el repositorio también más allá de un montaje.
  const opciones = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, LC_ALL: "C", LANGUAGE: "C", GIT_DISCOVERY_ACROSS_FILESYSTEM: "1" } };
  const arbol = queDiceGitDelArbol(spawnSync("git", ["-C", carpeta, "rev-parse", "--is-inside-work-tree"], opciones));
  if (arbol !== "arbol") return arbol;
  const g = spawnSync("git", ["-C", carpeta, "check-ignore", "-q", ruta], opciones);
  if (g.error) return "sin-git";
  if (g.status === 0) return "ignorada";
  if (g.status === 1) return "versionada";
  return "sin-git";
}

/**
 * Dónde puede ir el resumen privado de `preparar-testnet.mjs --privado`, que lleva todas las semillas de la base y la clave
 * de administración: fuera de todo repositorio de git, o dentro de uno solo si git la ignora de verdad (como `--estado`). Se
 * pregunta a git desde la carpeta de destino, así que cuenta también otra copia del mismo repositorio. Se mira la ruta tal
 * cual y la que resulta de seguir los enlaces (de las carpetas que existen y del archivo, si ya existe): un enlace no puede
 * meterla en un árbol versionado. Un valor que empieza con `--` es otra opción, no una ruta. Devuelve la ruta absoluta o
 * lanza, antes de crear nada.
 */
export function revisarRutaPrivada(ruta) {
  if (typeof ruta !== "string" || !ruta.trim()) throw new Error("--privado: falta la ruta del resumen");
  if (ruta.startsWith("--")) throw new Error(`--privado: ${ruta} es otra opción, no la ruta del resumen`);
  const absoluta = resolve(ruta);
  const base = existenteMasCercana(dirname(absoluta));
  // Las reales primero: un enlace que entra a un árbol versionado se nombra por lo que es.
  const candidatas = [join(realpathSync(base), relative(base, absoluta)), absoluta];
  if (existsSync(absoluta)) candidatas.unshift(realpathSync(absoluta));
  for (const r of new Set(candidatas)) {
    const dice = queDiceGit(r);
    if (dice === "sin-git") throw new Error(`--privado: no se pudo preguntarle a git por ${ruta}: el resumen con las semillas no se escribe sin saber si se versiona`);
    if (dice === "versionada") throw new Error(`--privado: ${ruta} está dentro de un repositorio y git no la ignora: el resumen con las semillas va fuera del repositorio o a una ruta ignorada`);
  }
  return absoluta;
}

/**
 * Escribe el resumen privado solo para su dueño: crea la carpeta si falta, escribe con modo 0600 y, si el archivo ya existía
 * (el modo solo rige al crear), lo deja también en 0600. En Windows el modo no tiene efecto: lo que protege ahí es la ruta.
 */
export function escribirResumenPrivado(ruta, texto) {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, texto, { mode: 0o600 });
  chmodSync(ruta, 0o600);
}
