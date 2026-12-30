#!/usr/bin/env node
/**
 * Pone al día la fecha de cada página en el mapa del sitio (`public/sitemap.xml`): las que cambiaron su texto, en español o en
 * inglés, pasan a la fecha de hoy. Se corre después de cambiar un texto de una página pública, y se suman al commit los dos
 * archivos que toca (el mapa y `scripts/lib/fechas-del-mapa.json`). Cómo se mira el texto, en `scripts/lib/texto-de-la-pagina.mjs`.
 *
 * Uso:
 *   node scripts/fechas-del-mapa.mjs
 *   node scripts/fechas-del-mapa.mjs --mirar     dice qué falta, sin escribir nada
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";
import { MAPA, REGISTRO, alDia, huellasDeHoy, problemasDelMapa, registroEnTexto } from "./lib/fechas-del-mapa.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Los textos de siempre, sin las banderas que tenga puestas esta compu: así da lo mismo en todas.
for (const nombre of Object.keys(process.env)) if (nombre.startsWith("VITE_")) delete process.env[nombre];
const { module } = await runnerImport(join(raiz, "src/i18n.ts"), { root: raiz, configFile: false, envDir: false, logLevel: "silent" });

// Desde cuándo valen los términos sale de `src/video-desde.ts` y `src/visitas-desde.ts`: su página lo repite, y se escribe acá.
const TERMINOS = join(raiz, "terminos.html"), pagina = readFileSync(TERMINOS, "utf8");
let conSuDia = pagina;
for (const clave of ["tmMore2", "tmMore4"]) {
  const marca = `<li data-i="${clave}">`, desde = conSuDia.indexOf(marca) + marca.length;
  conSuDia = conSuDia.slice(0, desde) + module.T.es[clave] + conSuDia.slice(conSuDia.indexOf("</li>", desde));
}
if (conSuDia !== pagina && !process.argv.includes("--mirar")) writeFileSync(TERMINOS, conSuDia);

const huellas = huellasDeHoy(raiz, module.T);
const registro = JSON.parse(readFileSync(join(raiz, REGISTRO), "utf8"));
const xml = readFileSync(join(raiz, MAPA), "utf8");
const problemas = problemasDelMapa({ huellas, registro, xml });

if (problemas.length === 0) {
  console.log("El mapa del sitio está al día.");
} else if (process.argv.includes("--mirar")) {
  console.error(problemas.join("\n"));
  process.exitCode = 1;
} else {
  // El día de acá, no el de Greenwich: a la noche ya sería mañana.
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const nuevo = alDia({ huellas, registro, xml, hoy });
  writeFileSync(join(raiz, REGISTRO), registroEnTexto(nuevo.registro));
  writeFileSync(join(raiz, MAPA), nuevo.xml);
  console.log(`Con la fecha de hoy (${hoy}): ${nuevo.cambiaron.join(", ") || "ninguna, solo se corrigió el mapa"}.`);
  console.log(`Sumá al commit ${MAPA} y ${REGISTRO}.`);
}
