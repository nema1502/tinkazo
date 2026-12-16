#!/usr/bin/env node
/**
 * La política de contenido de `vercel.json` contra el sitio armado.
 *
 * Mira dos cosas en `dist/`:
 * - a cada página le llega una sola política, que deja correr cada guion en línea que puso el armado (por su hash) y
 *   cargar cada recurso que la página pide desde su HTML, sin manejadores en línea ni enlaces `javascript:`;
 * - cada dirección absoluta del código armado, el nuestro y el de cada biblioteca tal como viaja, la deja cargar la
 *   política o está en `ORIGENES_QUE_NO_SE_CARGAN` con su motivo (`scripts/lib/politica-de-guiones.mjs`). Es lo mismo que
 *   mira la prueba sobre `src/`, pero acá entra lo que traen las bibliotecas: si una versión nueva empieza a hablar con
 *   otro servicio, esto frena antes de que la política lo apague en producción.
 *
 * Lo que solo se ve corriendo (un guion que evalúa texto como código, una conexión que se arma con variables) lo mira el
 * recorrido en un navegador, `scripts/audit-politica.mjs`.
 *
 * Uso:
 *   node scripts/check-politica-de-guiones.mjs           mira dist/
 *   node scripts/check-politica-de-guiones.mjs carpeta
 *   pnpm check:politica
 *
 * Sale con 1 si encuentra algo. Sin red.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { clasificar, direccionesEnTexto, leerVercel, problemasDeLaPagina, renglonDe } from "./lib/politica-de-guiones.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(raiz, process.argv[2] ?? "dist");
if (!existsSync(join(dist, "index.html"))) {
  console.error(`No hay sitio armado en ${dist}: corré pnpm build antes.`);
  process.exit(1);
}
const vercel = leerVercel(join(raiz, "vercel.json"));

const archivos = [];
const recorrer = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) recorrer(f);
    else archivos.push(f);
  }
};
recorrer(dist);
const ruta = (f) => `/${relative(dist, f).split("\\").join("/")}`;

const problemas = [];
const paginas = archivos.filter((f) => f.endsWith(".html"));
for (const f of paginas) problemas.push(...problemasDeLaPagina(vercel, ruta(f), readFileSync(f, "utf8")));

const cuenta = { sitio: 0, "de-mentira": 0, "no-se-carga": 0, permitida: 0 };
let origenesNuevos = 0;
const codigo = archivos.filter((f) => /\.(?:html|js|mjs|css|webmanifest)$/.test(f));
for (const f of codigo) {
  const texto = readFileSync(f, "utf8");
  for (const d of direccionesEnTexto(texto)) {
    const clase = clasificar(vercel, d);
    if (clase !== "nueva") {
      cuenta[clase]++;
      continue;
    }
    origenesNuevos++;
    problemas.push(`${ruta(f)}:${renglonDe(texto, d.indice)} ${d.direccion}: la política no la deja cargar y no está entre las que no se cargan`);
  }
}

console.log(`Páginas: ${paginas.length}. Archivos de código: ${codigo.length}.`);
console.log(`Direcciones: ${cuenta.permitida} que la política deja cargar, ${cuenta["no-se-carga"]} enlaces o textos, ${cuenta.sitio} al sitio, ${cuenta["de-mentira"]} de ejemplo.`);
if (problemas.length) {
  console.error(`\n${problemas.length} problema${problemas.length === 1 ? "" : "s"} con la política de contenido:`);
  for (const p of problemas) console.error(`- ${p}`);
  if (origenesNuevos) {
    console.error(
      "\nUn origen nuevo: si el sitio lo carga, va en la directiva que corresponde de cada política de vercel.json (la general y las dos con el botón de Google). Si es " +
        "solo un enlace o un texto, en ORIGENES_QUE_NO_SE_CARGAN de scripts/lib/politica-de-guiones.mjs, con el motivo.",
    );
  }
  process.exit(1);
}
console.log("La política de contenido cubre todo lo que el sitio armado carga.");
