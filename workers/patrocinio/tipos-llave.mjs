#!/usr/bin/env node
/**
 * Los errores de tipos de la llave del portero y de lo que la llave cambia fuera de su carpeta. El portero entero todavía no
 * pasa `tsc` (por eso falta en el bucle de tipos de los servicios de la CI, que corre esto en un paso propio), así que se
 * mira en dos partes:
 *  - la carpeta nueva (`workers/patrocinio/src/llave/`) y los módulos del sitio que comparte (`src/llave/`): cero errores;
 *  - el resto del portero: exactamente los errores que ya tenía antes de la llave (`BASE`, comprobada contra el commit
 *    b93271aa), comparados por archivo, código y texto (no por cantidad, ni por línea, que se corre sola): un error nuevo no pasa
 *    aunque la rama arregle otro del mismo archivo, y uno de la base que ya no aparece tampoco pasa hasta sacarlo de `BASE`.
 *    Así la base solo se achica, y un error nuevo nunca entra por el lugar de uno arreglado. Así los archivos de fuera que cambia o suma la rama de la llave (`VIGILADOS`:
 *    cupos, altas, rutas-altas, el turno de las fichas, el objeto, el servicio, el proveedor, la configuración y la
 *    administración) no suman errores, y uno que se sume a la rama ya queda vigilado. Si una versión nueva de TypeScript cambia el texto de uno de esos errores de
 *    antes, `BASE` se vuelve a comprobar contra b93271aa con esa versión.
 * Corre `tsc` una vez, sobre el portero entero sin las pruebas ni sus ayudas, con las opciones de `tsconfig.llave.json`. Sale
 * con 1 si algo de lo de arriba no se cumple. Lo corre `pnpm check:tipos-llave`.
 *
 *   node workers/patrocinio/tipos-llave.mjs           las dos partes; sale con 1 si alguna falla
 *   node workers/patrocinio/tipos-llave.mjs --todo    además, los errores de antes, por archivo y por código
 *
 * Sin red. No escribe nada en el repositorio (un tsconfig de paso, en la carpeta temporal del sistema).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "..", "..");
// `TIPOS_LLAVE_TSC` es solo para las pruebas: un `tsc` de mentira que imprime los errores que la prueba le pide, para mirar
// el script entero (la lectura de la salida y con qué sale) sin compilar nada.
const tsc = process.env.TIPOS_LLAVE_TSC || join(raiz, "node_modules", "typescript", "bin", "tsc");
const CONFIG = join(aqui, "tsconfig.llave.json");
const DE_LA_LLAVE = ["workers/patrocinio/src/llave/", "src/llave/"];

/**
 * Los errores de tipos que el portero (fuera de la carpeta de la llave) tenía en b93271aa, antes de la llave, uno por uno: son
 * los únicos que pueden quedar. Son de antes y ajenos a la llave: `Buffer` sin los tipos de Node, el almacenamiento del objeto
 * sin `transactionSync` en los tipos, el `DurableObjectStub` que en los tipos no es genérico, un `memo` de solo lectura, dos
 * uniones que la bitácora no acepta y un `liberaEn` que se lee sin angostar la unión.
 */
const BUFFER = "Cannot find name 'Buffer'. Do you need to install type definitions for node? Try `npm i --save-dev @types/node` and then add 'node' to the types field in your tsconfig.";
export const BASE = Object.freeze([
  { archivo: "workers/patrocinio/src/armar-pago.ts", codigo: "TS2591", texto: BUFFER },
  { archivo: "workers/patrocinio/src/armar.ts", codigo: "TS2540", texto: "Cannot assign to 'memo' because it is a read-only property." },
  { archivo: "workers/patrocinio/src/armar.ts", codigo: "TS2591", texto: BUFFER },
  {
    archivo: "workers/patrocinio/src/cobros.ts",
    codigo: "TS2345",
    texto:
      "Argument of type '{ producto: string; motivo?: undefined; cuantos?: undefined; } | { producto?: undefined; motivo: MotivoSuelto; cuantos?: undefined; } | { producto?: undefined; motivo?: undefined; cuantos: number; } | { ...; }' is not assignable to parameter of type 'Record<string, string | number> | undefined'.",
  },
  { archivo: "workers/patrocinio/src/index.ts", codigo: "TS2339", texto: "Property 'transactionSync' does not exist on type 'DurableObjectStorage'." },
  {
    archivo: "workers/patrocinio/src/rutas-altas.ts",
    codigo: "TS2345",
    texto:
      "Argument of type '{ renovado: number; altaNueva: number; sorteos: number; } | { renovado?: undefined; altaNueva: number; sorteos: number; }' is not assignable to parameter of type 'Record<string, string | number> | undefined'.",
  },
  {
    archivo: "workers/patrocinio/src/rutas-altas.ts",
    codigo: "TS2339",
    texto: "Property 'liberaEn' does not exist on type '{ ok: false; motivo: \"altas-pausadas\" | \"evento-devuelto\" | \"evento-usado\"; } | { ok: false; motivo: \"cupo\"; liberaEn: number; }'.",
  },
]);

/**
 * Los archivos del portero fuera de la carpeta de la llave que cambia (o suma) la rama de la llave. Ninguno puede tener un
 * error que no esté en `BASE`: lo dice `revisar` para todo el portero, y las pruebas lo miran uno por uno con estos.
 */
export const VIGILADOS = Object.freeze(
  ["admin.ts", "altas.ts", "config.ts", "cupos.ts", "fichas-proveedor.ts", "index.ts", "pollar.ts", "rutas-altas.ts", "servicio.ts"].map((a) => `workers/patrocinio/src/${a}`),
);

/** El archivo de un error de `tsc` que no dice dónde está: nunca coincide con uno de la base, así que no pasa. */
export const SIN_ARCHIVO = "(sin archivo)";

/**
 * Corre tsc con un tsconfig y devuelve sus errores como `{archivo, linea, codigo, texto}`, con el archivo relativo a la raíz.
 * Una línea con `error TS` que no dice su archivo y su lugar (un `include` o un `extends` roto, un archivo de tipos que falta)
 * también es un error, con el archivo `SIN_ARCHIVO`: así no se pierde entre los errores de antes.
 */
export function erroresDe(config) {
  const r = spawnSync(process.execPath, [tsc, "-p", config, "--pretty", "false"], { cwd: raiz, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  const salida = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  const errores = [];
  for (const linea of salida.split(/\r?\n/)) {
    const m = /^(.+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/.exec(linea);
    if (m) {
      const absoluto = isAbsolute(m[1]) ? m[1] : resolve(raiz, m[1]);
      errores.push({ archivo: relative(raiz, absoluto).split(sep).join("/"), linea: Number(m[2]), codigo: m[4], texto: m[5] });
      continue;
    }
    const suelto = /error (TS\d+)\s*:?\s*(.*)$/.exec(linea);
    if (suelto) errores.push({ archivo: SIN_ARCHIVO, linea: 0, codigo: suelto[1], texto: (suelto[2] ?? "").trim() || linea.trim() });
  }
  // Sin errores parseados pero con una salida rara (un tsconfig roto): que se vea, y no pase por cero.
  if (r.status !== 0 && errores.length === 0) throw new Error(`tsc terminó con ${r.status} sin errores legibles:\n${salida.slice(0, 2000)}`);
  return errores;
}

export const esDeLaLlave = (archivo) => DE_LA_LLAVE.some((p) => archivo.startsWith(p));

function porArchivo(errores) {
  const cuenta = new Map();
  for (const e of errores) cuenta.set(e.archivo, (cuenta.get(e.archivo) ?? 0) + 1);
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
}

const claveDe = (e) => `${e.archivo}\u0000${e.codigo}\u0000${e.texto}`;

/**
 * Lo que no se cumple con estos errores: los de la llave (todos), los de fuera que no están en la base (`nuevos`) y los de la
 * base que ya no aparecen (`sobran`, hay que sacarlos de `BASE`), comparados por archivo, código y texto (cada uno de la base
 * cubre a uno solo). Puro: lo prueba `tipos-llave.test.mjs` sin correr `tsc`.
 */
export function revisar(errores, base = BASE) {
  const llave = errores.filter((e) => esDeLaLlave(e.archivo));
  const quedan = new Map();
  for (const b of base) quedan.set(claveDe(b), (quedan.get(claveDe(b)) ?? 0) + 1);
  const nuevos = [];
  for (const e of errores) {
    if (esDeLaLlave(e.archivo)) continue;
    const n = quedan.get(claveDe(e)) ?? 0;
    if (n > 0) quedan.set(claveDe(e), n - 1);
    else nuevos.push(e);
  }
  const sobran = [];
  for (const b of base) {
    const n = quedan.get(claveDe(b)) ?? 0;
    if (n > 0) {
      sobran.push(b);
      quedan.set(claveDe(b), n - 1);
    }
  }
  return { llave, nuevos, sobran };
}

/** El portero entero sin pruebas ni sus ayudas de prueba, con las mismas opciones que la carpeta nueva. */
function erroresDelPorteroEntero() {
  const carpeta = mkdtempSync(join(tmpdir(), "tipos-portero-"));
  try {
    const config = join(carpeta, "tsconfig.json");
    const src = join(aqui, "src").split(sep).join("/");
    writeFileSync(
      config,
      JSON.stringify({
        extends: CONFIG.split(sep).join("/"),
        include: [`${src}/**/*.ts`, join(raiz, "workers", "tipos-cf.d.ts").split(sep).join("/")],
        exclude: [`${src}/**/*.test.ts`, `${src}/**/*-prueba.ts`],
      }),
    );
    return erroresDe(config);
  } finally {
    rmSync(carpeta, { recursive: true, force: true });
  }
}

const esPrincipal = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const errores = erroresDelPorteroEntero();
  const { llave, nuevos, sobran } = revisar(errores);
  for (const e of llave) console.error(`${e.archivo}:${e.linea} ${e.codigo} ${e.texto}`);
  console.log(`Errores de tipos en la llave del portero: ${llave.length}.`);
  for (const e of nuevos) console.error(`${e.archivo}:${e.linea} ${e.codigo} ${e.texto}`);
  console.log(`Errores de tipos nuevos en el resto del portero (fuera de los de antes de la llave): ${nuevos.length}.`);
  for (const b of sobran) console.error(`Ya no aparece: ${b.archivo} ${b.codigo} ${b.texto}`);
  if (sobran.length) console.error(`Hay que recortar BASE en workers/patrocinio/tipos-llave.mjs: ${sobran.length} de los errores de antes ya no aparecen.`);
  if (process.argv.includes("--todo")) {
    const deAntes = errores.filter((e) => !esDeLaLlave(e.archivo));
    console.log(`El portero entero, fuera de la carpeta nueva: ${deAntes.length} errores en ${porArchivo(deAntes).length} archivos.`);
    for (const [archivo, n] of porArchivo(deAntes)) console.log(`  ${n}\t${archivo}`);
    const codigos = new Map();
    for (const e of deAntes) codigos.set(e.codigo, (codigos.get(e.codigo) ?? 0) + 1);
    console.log(`  Por código: ${[...codigos.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(", ")}`);
  }
  process.exit(llave.length || nuevos.length || sobran.length ? 1 : 0);
}
