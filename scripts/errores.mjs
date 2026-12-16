#!/usr/bin/env node
/**
 * Los errores de la gente (issue 525), del más repetido al menos, con el archivo y la línea del código.
 *
 *   node scripts/errores.mjs [--dias 7] [--codigo SELLO-99] [--json] [--sin-mapas] [--mapas dist] [--probar]
 *
 * Pide la clave del servicio en ERRORES_TOKEN. Para pasar un lugar del sitio publicado a su línea hace falta el mapa de
 * esa publicación, que el sitio no deja bajar a cualquiera: con VERCEL_TOKEN, VERCEL_PROJECT_ID (y VERCEL_ORG_ID si es de
 * un equipo) y VERCEL_AUTOMATION_BYPASS_SECRET en el entorno se lo pide a Vercel. Sin eso, o con un mapa que no aparece,
 * muestra el lugar crudo y lo dice. `--mapas dist` usa los de un armado propio.
 *
 * `--probar` manda un SITIO-99, el aviso de prueba, y no lista nada: su correo tiene que llegar en diez minutos.
 */
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { comoTexto, juntar, lugares, mapasDeCarpeta, mapasDeVercel, opciones, pedirErrores, probar } from "./lib/errores.mjs";

const SERVICIO = "https://c.tinkazo.app";

/** El servicio de siempre, u otro de esta misma máquina para las pruebas: la clave no viaja a ningún otro lugar. */
function servicioDe(valor) {
  if (!valor) return SERVICIO;
  if (!/^http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}$/.test(valor)) throw new Error("ERRORES_SERVICIO solo puede ser de esta máquina (http://localhost:puerto).");
  return valor;
}

/** El commit entero de una versión corta, si está en este repositorio. */
function commitEntero(v) {
  try {
    return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${v}^{commit}`], { cwd: resolve(import.meta.dirname, ".."), encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

try {
  const o = opciones(process.argv.slice(2));
  const clave = (process.env.ERRORES_TOKEN ?? "").trim();
  if (!clave) throw new Error("Falta ERRORES_TOKEN en el entorno: es la clave con que se leen los errores.");
  const servicio = servicioDe(process.env.ERRORES_SERVICIO);
  if (o.probar) {
    await probar({ fetch, servicio, clave });
    console.log("Salió el aviso de prueba (SITIO-99). El correo tiene que llegar en la vuelta siguiente del vigilante, en diez minutos como mucho, y sale uno por hora.");
  } else {
    const l = await pedirErrores({ fetch, servicio, clave, dias: o.dias, ahora: Date.now() });
    const { VERCEL_TOKEN: token, VERCEL_PROJECT_ID: proyecto, VERCEL_ORG_ID: equipo, VERCEL_AUTOMATION_BYPASS_SECRET: permiso } = process.env;
    const buscar = !o.mapas ? null : o.carpeta ? mapasDeCarpeta(resolve(o.carpeta)) : token && proyecto && permiso ? mapasDeVercel({ fetch, token, permiso, proyecto, equipo, commitEntero, cache: join(tmpdir(), "tinkazo-mapas") }) : null;
    const grupos = [];
    for (const g of juntar(l.filas, o.codigo)) grupos.push({ ...g, lugares: await lugares(g, buscar) });
    console.log(o.json ? JSON.stringify({ dias: o.dias, grupos, horas: l.horas, cortes: l.cortes }, null, 2) : comoTexto(grupos, l, o.dias));
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
