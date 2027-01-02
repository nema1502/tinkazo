#!/usr/bin/env node
/**
 * Deja la carpeta lista para subir a donde se la aloje: `armado/carpeta/`. No sube nada.
 *
 *   index.html     la página entera
 *   404.html       la misma: quien llega con la dirección mal escrita cae igual en el lugar correcto, y todo lo demás sigue siendo un 404
 *   _headers       las cabeceras, en la forma que lee Netlify
 *   netlify.toml   que nadie le toque un byte
 *   huella.txt     la huella de la página, para comprobar después que lo publicado es esto (`comprobar-publicada.mjs`)
 *
 *   node workers/salida/carpeta.mjs
 *
 * Arma la red que dice `configuracion.json`. La de verdad sale solo si está prendida ahí.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { armar, leerConfiguracion } from "./armar.mjs";
import { CABECERAS } from "./cabeceras.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
export const CARPETA = join(aqui, "armado", "carpeta");
export const huellaDe = (html) => createHash("sha256").update(html, "utf8").digest("hex");

/** Los archivos de la carpeta, por su nombre. */
export function archivos({ html, politica }) {
  const renglones = (cabeceras) => Object.entries(cabeceras).map(([nombre, valor]) => `  ${nombre}: ${valor}`);
  // La política va solo en la página. En todas a la vez se sumaría a la de la página, y dos políticas juntas dejan pasar solo lo que pasan las dos.
  const cabeceras = ["/*", ...renglones(CABECERAS), ...["/", "/index.html"].flatMap((camino) => [camino, `  Content-Security-Policy: ${politica}`]), ""].join("\n");
  const toml = ['# La página va tal cual salió de carpeta.mjs: con un byte cambiado, su guion ya no corre.', "[build.processing]", "  skip_processing = true", ""].join("\n");
  return { "index.html": html, "404.html": html, _headers: cabeceras, "netlify.toml": toml, "huella.txt": `${huellaDe(html)}\n` };
}

export async function hacerCarpeta(opciones = {}) {
  const { red, verdadPrendida } = { ...leerConfiguracion(), ...opciones };
  if (red === "verdad" && !verdadPrendida) throw new Error("la red de verdad está apagada en configuracion.json. Antes de prenderla, lo que pide el README");
  const armada = await armar({ ...opciones, red });
  rmSync(CARPETA, { recursive: true, force: true });
  mkdirSync(CARPETA, { recursive: true });
  for (const [nombre, contenido] of Object.entries(archivos(armada))) writeFileSync(join(CARPETA, nombre), contenido);
  return armada;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { html, red, lugar } = await hacerCarpeta();
    console.log(`Lista en ${CARPETA}`);
    console.log(`Red de ${red}, para ${lugar.direccion}. ${Buffer.byteLength(html)} bytes. Huella ${huellaDe(html)}`);
    if (red === "prueba") console.log("Es la de prueba: anda solo en localhost. No se publica.");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
