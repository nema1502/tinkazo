/**
 * Revisa que una carpeta construida no traiga el autor ni el mensaje del último commit (issue 341).
 *
 * Los mapas de fuentes se leen como texto crudo porque los nombres pueden quedar dentro de `sourcesContent`. Los problemas
 * nombran únicamente la ruta relativa y la variable, nunca su valor ni otro contenido del archivo.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const NOMBRES_DEL_SISTEMA = [
  "VITE_VERCEL_GIT_COMMIT_MESSAGE",
  "VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME",
  "VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN",
];

const EXTENSIONES_DE_TEXTO = new Set([".js", ".mjs", ".html", ".css", ".json", ".map", ".txt", ".xml", ".webmanifest"]);

function archivos(dir) {
  const salida = [];
  const pendientes = [dir];
  while (pendientes.length) {
    const d = pendientes.pop();
    for (const nombre of readdirSync(d)) {
      const ruta = join(d, nombre);
      if (statSync(ruta).isDirectory()) pendientes.push(ruta);
      else salida.push(ruta);
    }
  }
  return salida;
}

const extension = (ruta) => {
  const i = ruta.lastIndexOf(".");
  return i < 0 ? "" : ruta.slice(i).toLowerCase();
};

/**
 * Revisa una carpeta construida y devuelve `{ ok, problemas }`, con un máximo de diez problemas.
 * @param {string} dir
 */
export function revisarCarpeta(dir) {
  if (!existsSync(dir)) return { ok: false, problemas: [`no existe la carpeta ${dir}`] };
  const problemas = [];
  for (const ruta of archivos(dir)) {
    if (!EXTENSIONES_DE_TEXTO.has(extension(ruta))) continue;
    const relativa = relative(dir, ruta).replace(/\\/g, "/");
    const texto = readFileSync(ruta, "utf8");
    for (const nombre of NOMBRES_DEL_SISTEMA) {
      if (texto.includes(nombre) && problemas.length < 10) problemas.push(`${relativa} trae ${nombre}`);
    }
  }
  return { ok: problemas.length === 0, problemas };
}
