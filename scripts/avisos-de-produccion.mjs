/**
 * Los avisos de seguridad altos o críticos de las dependencias de producción, separados por quién las usa.
 *
 *   node scripts/avisos-de-produccion.mjs
 *
 * `pnpm audit` mira el proyecto entero, y no tiene cómo dejar afuera una carpeta. Un aviso en algo que viaja al sitio o a los
 * servicios sale con error. Uno en algo que solo usan los paquetes de `packages/` se muestra y no frena: todavía no se publican, y
 * no puede impedir un arreglo del sitio. El día que se publiquen, tienen que frenar también (`solo` pasa a contar).
 *
 * Ante la duda frena: lo que no diga que viene de un paquete cuenta como del sitio, y sin una respuesta que se entienda, sale mal.
 */
import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const GRAVES = ["high", "critical"];
/** Un camino empieza por la carpeta de quien pide la dependencia, con la barra cambiada: "packages__mcp>zod". El sitio es ".". */
const deUnPaquete = (camino) => /^packages(__|\/)/.test(camino);

/** Reparte lo que contestó `pnpm audit --json`: `sitio` frena, `solo` es de los paquetes. Lanza si no es una respuesta. */
export function repartir(respuesta) {
  const avisos = respuesta?.advisories;
  if (!avisos || typeof avisos !== "object") throw new Error("no es la respuesta de una revisión");
  const sitio = [];
  const solo = [];
  for (const a of Object.values(avisos)) {
    if (!GRAVES.includes(a.severity)) continue;
    const caminos = (a.findings ?? []).flatMap((f) => f.paths ?? []);
    (caminos.length && caminos.every(deUnPaquete) ? solo : sitio).push(`${a.severity} ${a.module_name}: ${a.title} ${a.url} (${caminos.slice(0, 3).join(", ")})`);
  }
  return { sitio, solo };
}

/** Sale con error si hay avisos, así que la respuesta se lee igual. */
function preguntar() {
  try {
    return execSync("pnpm audit --prod --json", { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    return String(e.stdout ?? "");
  }
}

async function main() {
  // El registro de npm a veces no contesta: se prueba tres veces.
  for (let intento = 1; intento <= 3; intento++) {
    let r;
    try {
      r = repartir(JSON.parse(preguntar()));
    } catch (e) {
      console.log(`Intento ${intento}: ${e.message}`);
      if (intento < 3) await new Promise((listo) => setTimeout(listo, 15_000));
      continue;
    }
    for (const x of r.solo) console.log(`::warning::Solo en los paquetes, no frena: ${x}`);
    for (const x of r.sitio) console.log(`::error::${x}`);
    if (!r.sitio.length) console.log("Sin avisos altos ni críticos en lo que viaja al sitio y a los servicios.");
    process.exitCode = r.sitio.length ? 1 : 0;
    return;
  }
  console.log("::error::El registro no contestó. Volvé a correr el trabajo.");
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
