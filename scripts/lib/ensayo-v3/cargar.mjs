/** Carga referencia.ts con Vite, como scripts/azar-v3.mjs: todo junto, para que cada módulo del sitio exista una sola vez. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const RAIZ = join(AQUI, "..", "..", "..");

export async function cargarReferencia() {
  const { module } = await runnerImport(join(AQUI, "referencia.ts"), { root: RAIZ, configFile: false, logLevel: "error" });
  return module;
}
