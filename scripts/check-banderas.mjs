/**
 * Que la tabla de banderas de docs/operacion.md diga lo que de verdad tiene el sitio publicado.
 *
 * Las funciones del sitio se prenden con variables VITE_ que se leen al construir. Un
 * documento que dice 'apagada en producción' de una bandera que está prendida hace tomar
 * decisiones con un dato falso. El armado deja las variables en banderas.json, junto al sitio:
 * esto lo baja y las compara con la tabla de la sección 'Las banderas del sitio y su estado
 * en producción'. Si el sitio contesta 404 por ese archivo (uno construido antes de que
 * existiera), baja la portada y sus archivos de código y saca el valor de cada variable que
 * quedó escrita. Si el archivo no baja por otro motivo o viene roto, la comprobación falla y
 * lo dice: no busca en el código lo que un sitio nuevo ya no trae. El informe dice siempre de
 * dónde salieron los valores.
 *
 * Con VITE_LLAVE en 1 en la tabla mira además lo que esa bandera necesita para prender de verdad: el desplegador de la red
 * principal, en el repositorio (`faltaParaLaLlave`), y la llave prendida en el portero, en vivo. Para eso pide solo
 * GET https://pm.tinkazo.app/v1/llave/estado con el origen del sitio, que sin sesión contesta 401 con la llave prendida y 404
 * con la llave apagada (`pedirLlaveDelPortero`, `leerLlaveDelPortero`). No crea nada ni escribe nada. El archivo del portero
 * no se mira: ahí la llave va apagada a propósito y la prende en el Worker su herramienta de despliegue.
 *
 * Falla, con un mensaje por cada diferencia, si una fila no coincide con el sitio o si el
 * sitio trae una variable que la tabla no nombra. Las variables del sistema de publicación
 * (VITE_VERCEL_*) no se leen ni se muestran. El valor de una variable reservada (un monto,
 * una dirección o una llave pública) tampoco se escribe nunca: la tabla dice solo `definida`
 * y acá solo se comprueba que exista.
 *
 * Un corte del sitio no tiene que dar una falsa alarma: cada archivo que no baja se pide de
 * nuevo dos veces antes de darlo por caído, los que de todos modos no bajan se nombran en el
 * informe (nunca se saltean en silencio) y la lectura entera tiene un tope de 90 segundos, para
 * fallar con su propio mensaje antes de que la corte el tope del trabajo que la corre.
 *
 * Solo lee: no necesita cuenta ni llaves. Depende del sitio publicado, así que corre en la
 * vigilancia diaria y no en la revisión de cada pedido.
 *
 * Uso:
 *   node scripts/check-banderas.mjs                      # contra https://tinkazo.app
 *   node scripts/check-banderas.mjs --base https://otro.ejemplo
 *   node scripts/check-banderas.mjs --doc docs/operacion.md
 *   pnpm check:banderas
 */

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { emitirJson } from "./lib/resumen.mjs";
import {
  ARCHIVO_DE_BANDERAS,
  bajarConReintentos,
  comparar,
  describirNoBajaron,
  explicarSinVariables,
  faltaParaLaLlave,
  leerDelSitio,
  leerLlaveDelPortero,
  leerTabla,
  pedirLlaveDelPortero,
  TITULO_SECCION,
  TOPE_TOTAL_MS,
} from "./lib/banderas.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opcion = (nombre, def) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const base = opcion("--base", "https://tinkazo.app").replace(/\/+$/, "");
const doc = resolve(RAIZ, opcion("--doc", "docs/operacion.md"));
/** Tope de archivos que se bajan: la portada nombra unos 70, y esto corta una cadena de enlaces sin fin. */
const MAX_ARCHIVOS = 250;
const limite = Date.now() + TOPE_TOTAL_MS;

// Último recurso: si algo se colgara sin que lo corte ni el tiempo de cada archivo ni el tope de la lectura,
// el guion termina igual y lo dice, antes de que lo corte el trabajo que lo corre.
setTimeout(() => {
  console.log(`\nRECHAZADO: la comprobación pasó de ${(TOPE_TOTAL_MS + 10_000) / 1000} segundos y se cortó`);
  process.exit(1);
}, TOPE_TOTAL_MS + 10_000).unref();

const registro = [];
let fallos = 0;
function check(ok, nombre, detalle = "") {
  registro.push({ name: nombre, ok, detail: detalle });
  if (!ok) fallos++;
  console.log(`${ok ? "ok   " : "FALLA"} ${nombre}${detalle ? `: ${detalle}` : ""}`);
}

const huella = (v) => JSON.stringify([...v.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));

let tablaMd;
try {
  tablaMd = await readFile(doc, "utf8");
} catch (e) {
  console.log(`RECHAZADO: no se pudo leer ${doc}: ${e.message}`);
  process.exit(1);
}
const tabla = leerTabla(tablaMd);
check(tabla.encontrada, `la tabla de banderas está en ${opcion("--doc", "docs/operacion.md")}`, tabla.encontrada ? "" : `falta la sección '${TITULO_SECCION}'`);
if (tabla.encontrada) {
  check(tabla.problemas.length === 0, "la tabla está bien escrita", tabla.problemas.join(". "));
  if (tabla.lectura) console.log(`Fecha de lectura que dice la tabla: ${tabla.lectura}`);
}

// VITE_LLAVE en 1 no alcanza para que la llave esté prendida: se mira el desplegador en el repositorio y el portero en vivo.
const llavePrendida = tabla.filas.some((f) => f.variable === "VITE_LLAVE" && f.produccion === "1");
// La pregunta al portero sale ya y se espera después de leer el sitio: corre a la vez y no gasta el tiempo de esa lectura. Lo más
// que tarda, con sus reintentos, entra en el tope de la lectura, así que tampoco la corta el último recurso.
const preguntaAlPortero = llavePrendida ? pedirLlaveDelPortero() : null;
if (llavePrendida) {
  const fila = await readFile(join(RAIZ, "src/llave/fila-principal.ts"), "utf8").catch(() => null);
  const faltan = faltaParaLaLlave(tabla.filas, fila);
  check(faltan.length === 0, "la llave que la tabla da por prendida tiene su desplegador", faltan.length ? `falta ${faltan.join(", ")}` : "");
}

let sitio = null;
if (tabla.encontrada && tabla.filas.length) {
  try {
    sitio = await leerDelSitio({
      base,
      maxArchivos: MAX_ARCHIVOS,
      limite,
      bajar: (url, opciones = {}) => bajarConReintentos(url, { limite, ...opciones }),
    });
  } catch (e) {
    check(false, `se pudo leer el sitio ${base}`, e instanceof Error ? e.message : "sin respuesta");
  }
}
if (preguntaAlPortero) {
  const { estado, detalle } = await preguntaAlPortero;
  const portero = leerLlaveDelPortero(estado, detalle);
  check(portero.ok, "la llave que la tabla da por prendida está prendida en el portero", portero.motivo);
}
/** Compara la tabla con las variables que salieron del sitio y cuenta cada fila y cada diferencia. */
function compararConLaTabla(variables) {
  const r = comparar(tabla.filas, variables);
  for (const f of r.filas) check(f.ok, f.variable, f.estado);
  const sueltas = r.fallas.filter((m) => m.includes("la tabla no la nombra"));
  for (const m of sueltas) check(false, "variable que la tabla no nombra", m);
  if (r.fallas.length) {
    console.log("\nDiferencias entre la tabla y el sitio publicado:");
    for (const m of r.fallas) console.log(`  - ${m}`);
  }
}

if (sitio?.fuente === "archivo") {
  console.log(`Fuente de los valores: ${ARCHIVO_DE_BANDERAS}, que el armado publica junto al sitio`);
  check(true, `el sitio publica ${ARCHIVO_DE_BANDERAS}`, `${sitio.copias[0].size} variables`);
  // Un valor que el armado de hoy no escribiría no tumba la lectura: se compara igual y se avisa aparte, solo con el nombre.
  const deMas = sitio.archivo.nombres;
  const detalleDeMas = deMas.length ? `trae un valor que el armado de hoy no escribiría en ${deMas.join(", ")}` : "";
  check(deMas.length === 0, `${ARCHIVO_DE_BANDERAS} no escribe valores de más`, detalleDeMas);
  compararConLaTabla(sitio.copias[0]);
} else if (sitio?.fuente === "ninguna") {
  // El archivo no bajó o vino roto: un sitio nuevo ya no trae el objeto de variables en el código, así que no se busca ahí.
  const { estado, motivo } = sitio.archivo;
  const porQue = { "no-bajo": "no bajó", roto: "no sirve" };
  console.log("Fuente de los valores: ninguna");
  check(false, `${ARCHIVO_DE_BANDERAS} se pudo leer`, `${porQue[estado] ?? estado}: ${motivo}`);
} else if (sitio) {
  console.log(`Fuente de los valores: el código del sitio (${ARCHIVO_DE_BANDERAS}: el sitio todavía no lo publica, ${sitio.archivo.motivo})`);
  const cortes = describirNoBajaron(sitio.noBajaron);
  const mirados = sitio.archivos + sitio.noBajaron.length;
  if (sitio.sinTiempo) {
    check(false, "la lectura del sitio terminó a tiempo", `se acabaron los ${TOPE_TOTAL_MS / 1000} segundos con ${sitio.archivos} archivos bajados. ${cortes}. Parece lentitud o un corte del sitio y no un cambio de las banderas`);
  }
  if (sitio.copias.length) {
    check(true, "el código del sitio trae el objeto de variables", `en ${mirados} archivos mirados${cortes ? `. Ojo, ${cortes}` : ""}`);
  } else if (!sitio.sinTiempo) {
    check(false, "el código del sitio trae el objeto de variables", explicarSinVariables(mirados, cortes));
  }
  if (sitio.copias.length) {
    const distintas = new Set(sitio.copias.map(huella));
    check(distintas.size === 1, "las copias del objeto de variables coinciden entre sí", distintas.size === 1 ? "" : "el sitio trae dos conjuntos distintos de variables");
    compararConLaTabla(sitio.copias[0]);
  }
}

console.log(fallos ? `\nRECHAZADO: ${fallos} comprobaciones` : "\nAPROBADO: la tabla de banderas dice lo que tiene el sitio");
emitirJson({ auditor: "check-banderas", objetivo: base, checks: registro });
process.exit(fallos ? 1 : 0);
