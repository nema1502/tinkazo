#!/usr/bin/env node
/**
 * Comprobación previa al despliegue en mainnet.
 *
 * Todo lo que se puede comprobar **sin gastar un centavo**, corrido de una sola
 * vez. En mainnet un error cuesta plata de verdad y no hay deshacer: el
 * contrato es inmutable, no tiene administrador ni actualización.
 *
 * Esto no despliega nada. Cuando todo esté en verde, el despliegue es
 * `scripts/deploy.sh mainnet <identidad> --wasm <archivo> --sha256 <huella>`,
 * primero con `--ensayo`.
 *
 * Uso:
 *   node scripts/preflight-mainnet.mjs --wasm <archivo.wasm> --sha256 <huella>
 *     --account GXXXX… --necesario <XLM> [--sin-pruebas]
 *   node scripts/preflight-mainnet.mjs --first-room <N> --wasm <archivo.wasm>
 *     --sha256 <huella> --account GXXXX… [--sin-pruebas]
 *
 *   --first-room      se va a desplegar el contrato v3 con esa primera sala. Comprueba
 *                     lo mismo que scripts/deploy-v3.mjs antes de mandar nada: la
 *                     versión de la herramienta de Stellar, que el archivo sea el
 *                     escrito en el repositorio, la firma del release, el
 *                     mismo archivo en la red de prueba, el número contra el del
 *                     contrato v2, cuánto va a vivir, lo que cuesta ahora y el saldo.
 *                     --necesario no hace falta, y --sha256 y --account son obligatorias.
 *
 *   --wasm, --sha256  el .wasm del release (en mainnet no se compila acá) y la
 *                     huella del release. Sin --wasm la línea sale «ojo»; sin
 *                     --sha256 (solo en el v2) muestra la huella calculada para
 *                     compararla a mano.
 *   --account         la cuenta de despliegue: que exista en mainnet. En el v3 de ella
 *                     salen además la dirección del contrato y lo que cuesta ese día.
 *   --necesario       los XLM que pide la simulación del día. Sin esta opción el
 *                     saldo sale «ojo»: el costo depende de qué tan llena esté la
 *                     red y no hay una cifra fija. Se compara con lo que la cuenta
 *                     puede gastar (el saldo menos su reserva mínima), con un 10 %
 *                     de margen: sin el margen sale «ojo».
 *   --sin-pruebas     no corre `cargo test`, ni arma y prueba el contrato v3, ni la
 *                     suite de Vitest, y los marca «ojo». Sirve para comprobar el guion, o si las pruebas ya se
 *                     corrieron aparte ese mismo día.
 *
 * Cada corrida de pruebas tiene un tope de 15 minutos (la suite tarda unos 5 con
 * VITEST_MAX_WORKERS=3, el valor por defecto). Si se corta, la fila dice que fue
 * por tiempo y no una prueba roja.
 *
 * Salidas: 0 listo, 1 algo en rojo, 2 una opción mal escrita.
 */

import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { correrConTope } from "./lib/correr-con-tope.mjs";
import { hacerCorrer } from "./lib/correr-orden.mjs";
import { ErrorDeUso, esDelV3, leerPrimeraSala, ordenDelV3, pantalla, revisarAntes } from "./lib/despliegue-v3.mjs";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import {
  CARPETA_DEL_V3,
  TOPE_DE_PRUEBAS_MS,
  filaDeLaRed,
  filaDePruebas,
  filasDelV3,
  huellaDe,
  leerOpciones,
  lineaDeCosto,
  ordenesDeDespliegue,
  reservaDeLaCuenta,
  revisarSaldo,
  revisarWasm,
} from "./lib/prevuelo.mjs";

const run = promisify(execFile);

/** De dónde se lo llamó: contra esa carpeta va --wasm. Lo demás se mira en la copia del repositorio de este guion. */
const LLAMADO_DESDE = process.env.INIT_CWD || process.cwd();
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(RAIZ);

/**
 * Dónde está cargo.
 *
 * En la máquina del autor vive en `~/.cargo/bin` y no siempre está en el PATH
 * del shell que corre esto, así que se busca a mano antes de rendirse.
 */
function cargoBin() {
  for (const p of [join(homedir(), ".cargo", "bin", "cargo.exe"), join(homedir(), ".cargo", "bin", "cargo")]) {
    if (existsSync(p)) return p;
  }
  return "cargo";
}
let opciones;
let primeraSala = null;
try {
  opciones = leerOpciones(process.argv.slice(2));
  if (opciones.primeraSala !== null) {
    primeraSala = leerPrimeraSala(opciones.primeraSala);
    if (!opciones.wasm) throw new ErrorDeUso("con --first-room hace falta --wasm: se comprueba el .wasm del release");
    if (!opciones.sha256) throw new ErrorDeUso("con --first-room hace falta --sha256 con la huella que publicó el release: la del propio archivo no compara nada");
    if (!opciones.account) throw new ErrorDeUso("con --first-room hace falta --account con la cuenta que despliega: sin ella no se miran el saldo, el costo del día ni la dirección del contrato");
  }
} catch (e) {
  console.error(`${e.message}\nUso: node scripts/preflight-mainnet.mjs --wasm <archivo.wasm> --sha256 <huella> --account G… (--necesario <XLM> | --first-room <N>) [--sin-pruebas]`);
  process.exit(2);
}
const { account, necesario, sinPruebas } = opciones;
/** Con --first-room se despliega el v3: el v2 vigente no se toca. */
const esV3 = primeraSala !== null;

// La fuente de verdad es `RPC_URLS` en `src/stellar/config.ts`. Acá se repite
// porque esto es un script de Node suelto y no compila TypeScript; si allá se
// rota el endpoint, hay que tocar esta línea también.
const MAINNET_RPC = "https://mainnet.sorobanrpc.com";
const HORIZON = "https://horizon.stellar.org";

const rows = [];
let bad = 0;
let warn = 0;

function ok(name, detail = "") {
  rows.push(["ok", name, detail]);
}
function fail(name, detail = "") {
  bad++;
  rows.push(["mal", name, detail]);
}
function note(name, detail = "") {
  warn++;
  rows.push(["ojo", name, detail]);
}
/** Suma las filas que devuelven las piezas de scripts/lib/prevuelo.mjs. */
function sumar(filas) {
  for (const [state, name, detail] of filas) {
    if (state === "ok") ok(name, detail);
    else if (state === "ojo") note(name, detail);
    else fail(name, detail);
  }
}

/* ------------------------------------------------------------------ código */

if (sinPruebas) {
  note("los tests del contrato pasan", "salteadas con --sin-pruebas");
  note("el contrato v3 se arma y sus tests pasan", "salteadas con --sin-pruebas");
  note("los tests del protocolo en TypeScript pasan", "salteadas con --sin-pruebas");
} else {
  const cargo = await correrConTope(cargoBin(), ["test", "--workspace", "--quiet"], { tope: TOPE_DE_PRUEBAS_MS });
  // Sin cargo instalado no se puede afirmar nada, pero tampoco es un rojo
  // del contrato: es una máquina sin el toolchain.
  if (cargo.codigo === null && /ENOENT/.test(cargo.error)) note("los tests del contrato pasan", "no encontré cargo en esta máquina");
  else sumar([filaDePruebas("los tests del contrato pasan", cargo)]);

  // El v3 tiene su propio espacio de trabajo: `cargo test --workspace` no lo incluye. Se mira solo cuando es lo que se despliega: un
  // problema del v3 no puede frenar al v2.
  if (esV3) sumar(await filasDelV3((orden, args) => correrConTope(orden === "cargo" ? cargoBin() : orden, args, { tope: TOPE_DE_PRUEBAS_MS, cwd: CARPETA_DEL_V3 })));

  // La suite entera, con los trabajadores que aguanta la máquina (VITEST_MAX_WORKERS, o 3).
  const trabajadores = process.env.VITEST_MAX_WORKERS || "3";
  const vitest = await correrConTope("pnpm", ["exec", "vitest", "run", `--maxWorkers=${trabajadores}`], { tope: TOPE_DE_PRUEBAS_MS, shell: true });
  sumar([filaDePruebas("los tests del protocolo en TypeScript pasan", vitest)]);
}

// En mainnet se despliega el .wasm del release, tal cual: se mira ese archivo
// y su huella, no uno compilado en esta máquina. La ruta se resuelve contra la
// carpeta desde donde se llamó.
let ruta = null;
let contenido = null;
if (opciones.wasm) {
  ruta = resolve(LLAMADO_DESDE, opciones.wasm);
  try {
    contenido = await readFile(ruta);
    sumar(revisarWasm({ ruta: opciones.wasm, bytes: contenido.length, sha256: huellaDe(contenido), esperado: opciones.sha256, ...(esV3 ? { grande: Infinity } : {}) }));
    if (esDelV3(contenido) !== esV3) fail("el .wasm es el del contrato que se va a desplegar", esV3 ? "no es del contrato v3" : "es del contrato v3: pasá --first-room");
  } catch (e) {
    fail("el .wasm coincide con la huella", `no pude leer ${ruta}: ${String(e).split("\n")[0]}`);
  }
} else {
  sumar(revisarWasm({ ruta: null, esperado: opciones.sha256 }));
}

/* ------------------------------------------------------------- despliegues */

try {
  const dep = JSON.parse(await readFile("src/stellar/deployments.json", "utf8"));
  // Lo del v3 en la red de prueba lo mira revisarAntes, más abajo, y frena.
  if (!esV3) {
    if (dep.mainnet) note("mainnet ya tiene una dirección", `${dep.mainnet.contractId} — desplegar de nuevo crea otro contrato`);
    else ok("mainnet todavía no tiene dirección", "es el primer despliegue");
  }
  if (!dep.testnet?.contractId) fail("testnet tiene dirección", "no hay nada probado");
  else ok("testnet tiene dirección", dep.testnet.contractId);
} catch (e) {
  fail("se puede leer src/stellar/deployments.json", String(e).split("\n")[0]);
}

/* ------------------------------------------------------------------ nada de secretos */

try {
  const ignore = await readFile(".gitignore", "utf8");
  const must = [".env", ".vercel", ".stellar"];
  const falta = must.filter((m) => !ignore.includes(m));
  if (falta.length) fail("el .gitignore cubre lo sensible", `falta ${falta.join(", ")}`);
  else ok("el .gitignore cubre lo sensible", must.join(", "));
} catch {
  fail("el .gitignore cubre lo sensible", "no pude leerlo");
}

try {
  // Una semilla de Stellar empieza con S y tiene 56 caracteres. Si alguna se
  // coló en un archivo versionado, este es el momento de enterarse.
  const { stdout } = await run("git", ["grep", "-nE", "\\bS[A-Z2-7]{55}\\b", "--", ".", ":!*.md"], { timeout: 60_000 }).catch(() => ({ stdout: "" }));
  if (stdout.trim()) fail("no hay semillas en el repositorio", stdout.trim().split("\n")[0]);
  else ok("no hay semillas en el repositorio");
} catch {
  note("no hay semillas en el repositorio", "no pude comprobarlo");
}

/* --------------------------------------------------------------------- red */

for (const [name, url] of [
  ["api.drand.sh", "https://api.drand.sh/health"],
  ["api2.drand.sh", "https://api2.drand.sh/health"],
  ["api3.drand.sh", "https://api3.drand.sh/health"],
  ["drand.cloudflare.com", "https://drand.cloudflare.com/health"],
]) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.ok) ok(`el relay ${name} responde`);
    else note(`el relay ${name} responde`, `HTTP ${res.status}`);
  } catch {
    note(`el relay ${name} responde`, "sin respuesta");
  }
}

try {
  const res = await fetch(MAINNET_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getNetwork" }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json();
  sumar([filaDeLaRed(body?.result?.passphrase)]);
} catch (e) {
  fail("el RPC de mainnet responde", String(e).split("\n")[0]);
}

try {
  const res = await fetch(MAINNET_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "getLatestLedger" }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json();
  const proto = body?.result?.protocolVersion;
  // Las funciones de BLS12-381 que usa `draw` entraron con CAP-0059, en el
  // protocolo 22. Por debajo de eso el contrato no puede verificar la firma.
  if (typeof proto === "number" && proto >= 22) ok("mainnet soporta BLS12-381", `protocolo ${proto}`);
  else fail("mainnet soporta BLS12-381", `protocolo ${proto}, hace falta 22 o más`);
} catch (e) {
  fail("mainnet soporta BLS12-381", String(e).split("\n")[0]);
}

/* ----------------------------------------------------------------- la cuenta */

if (esV3) {
  if (contenido) {
    const correr = hacerCorrer(process.env);
    const pedido = { red: "mainnet", cuenta: account, ruta, contenido, sha256: huellaDe(contenido), primeraSala };
    const { filas, datos } = await revisarAntes({ pedir: (url, o) => fetch(url, o), correr, raiz: RAIZ }, pedido);
    sumar(filas);
    console.log(`\nContrato v3, lo que se haría\n${pantalla({ red: "mainnet", identidad: null, id: null, datos })}`);
  }
} else if (account) {
  try {
    const res = await fetch(`${HORIZON}/accounts/${account}`, { signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) {
      fail("la cuenta existe en mainnet", "no existe: hay que fondearla primero");
    } else if (!res.ok) {
      fail("la cuenta existe en mainnet", `HTTP ${res.status}`);
    } else {
      const body = await res.json();
      const native = body.balances?.find((b) => b.asset_type === "native");
      const xlm = Number(native?.balance ?? 0);
      ok("la cuenta existe en mainnet", `${xlm.toFixed(2)} XLM`);
      // Lo que pide la simulación no puede salir de la reserva mínima de la cuenta.
      sumar(revisarSaldo({ xlm, necesario, reserva: reservaDeLaCuenta(body) }));
    }
  } catch (e) {
    fail("la cuenta existe en mainnet", String(e).split("\n")[0]);
  }
} else {
  note("saldo de la cuenta", "pasá --account GXXXX… para comprobarlo");
}

/* ------------------------------------------------------------------ informe */

console.log("\nComprobación previa al despliegue en mainnet\n");
for (const [state, name, detail] of rows) {
  const mark = state === "ok" ? "  ✓" : state === "ojo" ? "  ·" : "  ✗";
  console.log(`${mark} ${name}${detail ? ` — ${detail}` : ""}`);
}
console.log("");
if (!esV3) console.log(lineaDeCosto(necesario));
console.log("El contrato es inmutable: no tiene administrador, no se puede actualizar y no custodia fondos.\n");

if (bad) {
  console.log(`NO DESPLEGAR: ${bad} comprobación(es) en rojo${warn ? `, ${warn} para mirar` : ""}.\n`);
  process.exit(1);
}
console.log(`LISTO PARA DESPLEGAR${warn ? ` (${warn} cosa(s) para mirar antes)` : ""}.`);
const delV3 = esV3 ? ordenDelV3({ red: "mainnet", identidad: null, ruta, sha256: opciones.sha256, primeraSala }) : null;
const [ensayo, despliegue] = delV3 ? [`${delV3} --ensayo`, delV3] : ordenesDeDespliegue({ wasm: opciones.wasm, sha256: opciones.sha256 });
console.log(`El paso siguiente es ${esV3 ? "deploy-v3.mjs" : "deploy.sh"}, primero con --ensayo:`);
console.log(`  ${ensayo}`);
console.log(`  ${despliegue}`);
if (esV3) console.log("Se corre desde la raíz del repositorio, y en lugar de <identidad> va el nombre de la tuya. El guion escribe docs/deployments.md, docs/protocolo-v3.md (§13.1) y src/stellar/deployments.json: van los tres en el mismo commit.\n");
else console.log("Después, la dirección y el sha256 van a src/stellar/deployments.json y a docs/deployments.md en el mismo commit.\n");
