/**
 * De dónde sale la rama que se construye en el modo de capturas, comprobado contra la copia de
 * este repositorio que se baja como la herramienta. Un SHA que solo existe en una bifurcación se
 * puede bajar por su SHA, y eso sería código ajeno corriendo con el token de la corrida: por eso
 * se exige que lo pedido esté en una rama o en una etiqueta de este repositorio.
 */
import { execFileSync } from "node:child_process";

/** Dónde puede estar lo pedido dentro de la copia de este repositorio: rama, etiqueta o commit. */
export function candidatosDeRama(rama) {
  return [`refs/remotes/origin/${rama}`, `refs/tags/${rama}`, rama];
}

/** Corre git en `raiz` y devuelve su salida sin espacios de más. Si git falla (no existe lo pedido), devuelve "". */
export function ejecutarGit(raiz, args) {
  try {
    return execFileSync("git", ["-C", raiz, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/**
 * Qué hay en la copia de este repositorio con ese nombre o ese SHA. Prueba cada candidato (ver
 * `candidatosDeRama`) hasta que uno es un commit. Devuelve `{ existe, commit, ramasQueLaContienen }`:
 * cuántas ramas (`refs/remotes/origin`) y etiquetas (`refs/tags`) de este repositorio contienen ese commit.
 * `git` se puede reemplazar en las pruebas.
 */
export function leerOrigenDeLaRama(rama, { raiz, git = ejecutarGit }) {
  for (const candidato of candidatosDeRama(rama)) {
    const commit = git(raiz, ["rev-parse", "--verify", "--quiet", `${candidato}^{commit}`]);
    if (!commit) continue;
    const refs = git(raiz, ["for-each-ref", "--contains", commit, "--format=%(refname)", "refs/remotes/origin", "refs/tags"]);
    return { existe: true, commit, ramasQueLaContienen: refs.split("\n").filter(Boolean).length };
  }
  return { existe: false, commit: "", ramasQueLaContienen: 0 };
}

/** El motivo de rechazo si lo pedido no es de este repositorio, o "" si está bien. Sin rama no hay nada que comprobar. */
export function problemaDeCommitDelRepositorio(rama, lectura) {
  const r = String(rama ?? "");
  if (!r) return "";
  const nombre = r.slice(0, 80);
  const noEsta = `no encuentro ${nombre} entre las ramas ni las etiquetas de este repositorio`;
  const sinRamaNiEtiqueta = `${nombre} existe pero no está en ninguna rama ni etiqueta de este repositorio`;
  if (!lectura?.existe) return `${noEsta}: si es un commit, tiene que estar en una de ellas`;
  if (!lectura.ramasQueLaContienen) return `${sinRamaNiEtiqueta}: puede venir de una bifurcación y no se construye`;
  return "";
}
