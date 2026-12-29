import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const help = `Uso: node scripts/faltan-pt.mjs [--help]

Lista en JSON las claves sin texto en portugués de Brasil. Cada grupo indica
el total de claves revisadas y cuáles faltan. Sale con código 0 aunque falten
traducciones. No cambia lo que se lee en español.

  portada      Cabecera, secciones de portada, pie, título y descripción de index.html.
  herramienta  Resto del diccionario T.es, incluidas funciones y claves de otras páginas.
  sitio        Diccionario adicional TEXTOS_SITIO.es del sitio nuevo, por separado.

Usa los textos fuente sin la configuración de publicación. Cuenta también las
traducciones por frases. No cubre todo el sitio ni indica dónde está habilitado
el portugués. No revisa textos fuera de esos diccionarios ni variantes del armado.`;

const root = fileURLToPath(new URL("../", import.meta.url));

function homeKeys(JSDOM) {
  const { document } = new JSDOM(readFileSync(join(root, "index.html"), "utf8")).window;
  const { tituloClave, descClave } = document.documentElement.dataset;
  const keys = new Set([tituloClave, descClave].filter(Boolean));
  // La zona de src/idiomas/portada.ts y los atributos que pinta src/idioma.ts.
  for (const section of document.querySelectorAll(".portada-only, body > header, body > footer")) {
    for (const element of [section, ...section.querySelectorAll("*")]) {
      for (const attr of ["data-i", "data-i-html", "data-i-ph", "data-i-title", "data-i-aria", "data-i-alt"]) {
        const key = element.getAttribute(attr);
        if (key) keys.add(key);
      }
    }
  }
  return keys;
}

function report(keys, translated) {
  return { total: keys.length, faltan: keys.filter((key) => typeof translated[key] !== "string").sort() };
}

async function main() {
  const { runnerImport } = await import("vite");
  const { JSDOM } = await import("jsdom");
  const load = async (file) => (await runnerImport(join(root, "src", file), {
    root, configFile: false, envDir: false, envPrefix: [], logLevel: "silent",
  })).module;
  const { T } = await load("i18n.ts");
  const { textosPt } = await load("idiomas/pt.ts");
  const { TEXTOS_SITIO } = await load("sitio/textos.ts");
  const { TEXTOS_SITIO_PT } = await load("sitio/textos-pt.ts");
  const pt = textosPt(T.es);
  const home = homeKeys(JSDOM);
  console.log(JSON.stringify({
    portada: report([...home], pt),
    herramienta: report(Object.keys(T.es).filter((key) => !home.has(key)), pt),
    sitio: report(Object.keys(TEXTOS_SITIO.es), { ...pt, ...TEXTOS_SITIO_PT }),
  }, null, 2));
}

if (process.argv.length === 2) {
  await main().catch(() => {
    console.error("No se pudo leer la portada o cargar los diccionarios locales.");
    process.exitCode = 1;
  });
} else if (process.argv.length === 3 && process.argv[2] === "--help") {
  console.log(help);
} else {
  console.error(help);
  process.exitCode = 1;
}
