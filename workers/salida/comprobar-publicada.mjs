#!/usr/bin/env node
/**
 * Comprueba que lo publicado es, byte a byte, la carpeta que se armó acá, y que llega con sus cabeceras. Se corre después de subirla, y cada tanto:
 * si alguien entrara a la cuenta donde está alojada, lo que se ve cambiaría y esto lo dice.
 *
 *   node workers/salida/comprobar-publicada.mjs https://salida.tinkazo.app [huella]
 *
 * Sin la huella, usa la de `armado/carpeta/huella.txt`. Sale con 1 si algo no da.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CABECERAS } from "./cabeceras.mjs";
import { CARPETA } from "./carpeta.mjs";

/** Lo que no da, en palabras. Vacío si está todo bien. */
export async function comprobar(direccion, huella, traer = fetch) {
  const mal = [];
  const r = await traer(new URL("/", direccion), { redirect: "manual", headers: { "cache-control": "no-cache" } });
  if (r.status !== 200) return [`contestó ${r.status} y no 200`];
  const cuerpo = Buffer.from(await r.arrayBuffer());
  const suya = createHash("sha256").update(cuerpo).digest("hex");
  if (suya !== huella) mal.push(`no es la misma página: su huella es ${suya}`);
  for (const [nombre, valor] of Object.entries(CABECERAS)) {
    const dice = r.headers.get(nombre);
    if (dice === null || !dice.includes(valor.split(",")[0])) mal.push(`la cabecera ${nombre} dice ${dice ?? "nada"}`);
  }
  const politica = r.headers.get("content-security-policy") ?? "";
  if (!politica.includes("default-src 'none'") || !politica.includes("frame-ancestors 'none'")) mal.push("falta la política de contenido");
  if (r.headers.get("set-cookie")) mal.push("deja una galleta");
  for (const camino of ["/.well-known/webauthn", "/.well-known/assetlinks.json", "/.well-known/apple-app-site-association"]) {
    const otra = await traer(new URL(camino, direccion), { redirect: "manual" });
    if (otra.status === 200) mal.push(`${camino} contesta, y no tiene que existir`);
  }
  return mal;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [direccion, dada] = process.argv.slice(2);
  const archivo = join(CARPETA, "huella.txt");
  const huella = dada ?? (existsSync(archivo) ? readFileSync(archivo, "utf8").trim() : "");
  if (!direccion || !/^[0-9a-f]{64}$/.test(huella)) {
    console.error("Falta la dirección, o la huella: node workers/salida/comprobar-publicada.mjs https://salida.tinkazo.app [huella]");
    process.exit(64);
  }
  const mal = await comprobar(direccion, huella);
  for (const m of mal) console.error(`MAL ${m}`);
  if (mal.length === 0) console.log("Es la misma página, con sus cabeceras.");
  process.exitCode = mal.length === 0 ? 0 : 1;
}
