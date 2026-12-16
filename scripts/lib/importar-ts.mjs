/**
 * Deja que un guion de Node importe los archivos de TypeScript del sitio que se escriben sin extensión (`import x from "./y"`)
 * y que importan JSON sin el atributo de tipo, como los lee Vite. Node 24 ya les quita los tipos solo: esto le agrega el
 * `.ts` que falta y lee el JSON como un módulo. Solo para herramientas locales (el auditor de la llave); el sitio no lo usa.
 *
 *   import "./lib/importar-ts.mjs";
 *   const { cuentaNacida } = await import("../src/llave/ayuda-de-pruebas.ts");
 */
import { register } from "node:module";

const ganchos = `
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(especificador, contexto, siguiente) {
  const relativo = especificador.startsWith("./") || especificador.startsWith("../");
  if (relativo && contexto.parentURL && contexto.parentURL.endsWith(".ts") && !/\\.[a-z]+$/i.test(especificador)) {
    const conTs = new URL(especificador + ".ts", contexto.parentURL);
    if (existsSync(fileURLToPath(conTs))) return siguiente(conTs.href, contexto);
  }
  return siguiente(especificador, contexto);
}
export async function load(url, contexto, siguiente) {
  if (url.startsWith("file:") && url.endsWith(".json")) {
    return { format: "module", source: "export default " + readFileSync(new URL(url), "utf8") + ";", shortCircuit: true };
  }
  return siguiente(url, contexto);
}
`;

register(`data:text/javascript,${encodeURIComponent(ganchos)}`, import.meta.url);
