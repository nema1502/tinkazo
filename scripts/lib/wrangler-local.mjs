/**
 * Levantar un Worker en esta máquina con `wrangler dev`, solo en local, y armarlo en seco con `wrangler deploy --dry-run`.
 * Lo usan las corridas locales de la sala (`workers/sala/prueba-local/`) y del portero (`workers/patrocinio/prueba-local/`).
 *
 * Lo que cuida, cada cosa con su prueba (`wrangler-local.test.mjs`):
 *  - Nunca en remoto. Los argumentos salen de una lista blanca: `--local` siempre, la dirección 127.0.0.1 y nada más. Una
 *    bandera que no está en la lista (`--remote`, `--tunnel`, `--env`, `--var`, `--routes`, `--host`...) hace fallar antes de
 *    arrancar. El toml de la corrida pasa por un lector estricto con otra lista blanca (`revisarTomlDeCorrida`): solo el
 *    nombre, el programa, la compatibilidad, los objetos durables, sus migraciones, el correo y las variables.
 *  - El entorno de wrangler es una lista blanca: pasan solo las variables del sistema que hacen falta para arrancar un
 *    proceso, nunca una llave de Cloudflare, un secreto ni lo que haya cargado quien corre la prueba. Además wrangler corre
 *    con un perfil propio dentro de la carpeta de la corrida, así que no encuentra la sesión de Cloudflare de esta máquina.
 *  - Ningún `.env`. Wrangler lee `.env` y `.env.local` de dos lugares: de la carpeta desde donde arranca, en cualquier
 *    comando y hacia su propio entorno (de ahí sacaría una llave de Cloudflare), y de la carpeta del toml, para las variables
 *    del Worker en `wrangler dev` si no hay `.dev.vars`. Por eso wrangler arranca siempre parado en la carpeta de la corrida,
 *    que es nueva y es también la del toml, con `.dev.vars` al lado y con esa segunda lectura apagada
 *    (`CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV`). Si en esa carpeta aparece un `.env` o un `.env.*`, no arranca.
 *  - El `.dev.vars` con los secretos vive solo mientras wrangler arranca. Wrangler lo lee una vez, al resolver la
 *    configuración, y no lo vuelve a leer porque la recarga por cambios del toml va apagada
 *    (`WRANGLER_CI_DISABLE_CONFIG_WATCHING`): apenas el Worker contesta, o si no llega a arrancar, se borra. Un corredor que
 *    después se corta de golpe no deja secretos atrás.
 *  - Se apaga sin tocar nunca un proceso que no sea de la corrida: la raíz por su manejador, y lo de abajo uno por uno, por su
 *    número y su hora de nacimiento verificados al cortar, nunca por nombre ni con `/T`. `apagar()` espera de verdad que
 *    termine (su salida, y que no quede nada de lo que abrió: su grupo fuera de Windows, lo verificado en Windows), con tope
 *    y corte forzado: quien después abre el almacén en disco lo encuentra suelto.
 *
 * Qué wrangler usa, en este orden: la variable WRANGLER_JS, el que traiga el repositorio en `node_modules`, y de la memoria
 * de npx de esta máquina el de `VERSION_DE_WRANGLER` o, si no está, el más nuevo de la versión 4 (se corre con node, sin
 * instalar nada global).
 */
import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { createInterface } from "node:readline";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
/** Las rutas del toml van con barras normales: wrangler las lee igual en Windows. */
export const derecha = (ruta) => String(ruta).split("\\").join("/");

// ---------- qué wrangler ----------

/**
 * La versión con que se prueba, se ensaya y se publica. La revisión de cada pedido (`ci.yml`) y las órdenes de las guías la
 * repiten, y `scripts/ensayo-servicios.test.mjs` falla si alguna dice otra: para subirla se cambia acá y en las que nombre.
 */
export const VERSION_DE_WRANGLER = "4.160.0";

/** La versión de un wrangler.js, o null si no se puede leer. */
export function versionDe(js) {
  try {
    return JSON.parse(readFileSync(join(dirname(js), "..", "package.json"), "utf8")).version;
  } catch {
    return null;
  }
}

const comparar = (a, b) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
};

/** La ruta de wrangler.js, o null si no hay ninguno a mano. */
export function buscarWrangler({ raiz = RAIZ, entorno = process.env, casa = homedir() } = {}) {
  if (entorno.WRANGLER_JS && existsSync(entorno.WRANGLER_JS)) return entorno.WRANGLER_JS;
  const propio = join(raiz, "node_modules", "wrangler", "bin", "wrangler.js");
  if (existsSync(propio)) return propio;
  const cache = [entorno.npm_config_cache, entorno.LOCALAPPDATA ? join(entorno.LOCALAPPDATA, "npm-cache") : null, join(casa, ".npm")].filter(Boolean);
  let mejor = null;
  for (const carpeta of cache) {
    const npx = join(carpeta, "_npx");
    if (!existsSync(npx)) continue;
    for (const hash of readdirSync(npx)) {
      const js = join(npx, hash, "node_modules", "wrangler", "bin", "wrangler.js");
      if (!existsSync(js)) continue;
      const version = versionDe(js);
      if (version === VERSION_DE_WRANGLER) return js;
      if (!version || !version.startsWith("4.")) continue;
      if (!mejor || comparar(version, mejor.version) > 0) mejor = { js, version };
    }
  }
  return mejor ? mejor.js : null;
}

export const SIN_WRANGLER = `No hay wrangler a mano. Corré una vez \`npx wrangler@${VERSION_DE_WRANGLER} --version\` para que quede en la memoria de npx, o apuntá WRANGLER_JS a su bin/wrangler.js.`;

/** Un puerto libre en 127.0.0.1, entre `desde` y `desde + rango`. */
export async function puertoLibre({ desde = 9700, rango = 260 } = {}) {
  for (let i = 0; i < 80; i++) {
    const puerto = desde + Math.floor(Math.random() * rango);
    if (await puertoEstaLibre(puerto)) return puerto;
  }
  throw new Error(`no hay un puerto libre entre ${desde} y ${desde + rango}`);
}

export function puertoEstaLibre(puerto) {
  return new Promise((listo) => {
    const s = createServer();
    s.once("error", () => listo(false));
    s.listen(puerto, "127.0.0.1", () => s.close(() => listo(true)));
  });
}

// ---------- el entorno de wrangler ----------

/**
 * Las variables del sistema que pasan a wrangler, tal cual: rutas, la carpeta temporal y lo que Windows necesita para
 * arrancar un proceso. Nada de Cloudflare, de npm, de Node (`NODE_OPTIONS` podría cargar código), ni de quien corre la prueba.
 */
export const DEL_SISTEMA = Object.freeze([
  "PATH",
  "Path",
  "PATHEXT",
  "SystemRoot",
  "SYSTEMROOT",
  "windir",
  "WINDIR",
  "ComSpec",
  "COMSPEC",
  "SystemDrive",
  "SYSTEMDRIVE",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LOCALAPPDATA",
  "APPDATA",
  "ProgramData",
  "PROGRAMDATA",
  "ProgramFiles",
  "PROGRAMFILES",
  "ProgramFiles(x86)",
  "CommonProgramFiles",
  "NUMBER_OF_PROCESSORS",
  "PROCESSOR_ARCHITECTURE",
  "OS",
  "LANG",
  "LC_ALL",
  "TZ",
  "USER",
  "USERNAME",
  "LOGNAME",
]);

/**
 * El entorno de wrangler: las del sistema de la lista blanca, un perfil propio en `perfil` (HOME, USERPROFILE y
 * XDG_CONFIG_HOME: wrangler no encuentra la sesión de Cloudflare de esta máquina, así que no puede hacer nada en la cuenta
 * aunque alguien se lo pidiera) y lo que apaga lo que no queremos: métricas, avisos de versión, colores, la lectura de los
 * archivos `.env` y la recarga por cambios del toml (con ella, wrangler volvería a leer `.dev.vars`, que se borra apenas
 * arranca). Nunca pasa una variable de Cloudflare ni `CLOUDFLARE_INCLUDE_PROCESS_ENV`.
 */
export function entornoDeWrangler({ entorno = process.env, perfil }) {
  if (!perfil) throw new Error("entornoDeWrangler: falta la carpeta del perfil de la corrida");
  const salida = {};
  for (const nombre of DEL_SISTEMA) if (typeof entorno[nombre] === "string") salida[nombre] = entorno[nombre];
  return {
    ...salida,
    HOME: perfil,
    USERPROFILE: perfil,
    XDG_CONFIG_HOME: join(perfil, "config"),
    WRANGLER_SEND_METRICS: "false",
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
    WRANGLER_CI_DISABLE_CONFIG_WATCHING: "true",
    NO_UPDATE_NOTIFIER: "1",
    CI: "1",
    FORCE_COLOR: "0",
  };
}

// ---------- los argumentos ----------

/** Lo único que se le pasa a `wrangler dev`, con su forma. Cualquier otra cosa no arranca. */
const DE_DEV = [
  [/^dev$/, null],
  [/^--local$/, null],
  [/^--config$/, /\.toml$/],
  [/^--port$/, /^\d{2,5}$/],
  [/^--inspector-port$/, /^\d{2,5}$/],
  [/^--ip$/, /^127\.0\.0\.1$/],
  [/^--persist-to$/, /./],
  [/^--show-interactive-dev-session=false$/, null],
  [/^--log-level$/, /^(debug|info|log|warn|error|none)$/],
];

/** Lo único que se le pasa a `wrangler deploy` para armar en seco. Sin `--dry-run` no arranca. */
const DE_ARMADO = [
  [/^deploy$/, null],
  [/^--dry-run$/, null],
  [/^--config$/, /\.toml$/],
  [/^--outdir$/, /./],
  [/^--env$/, /^mainnet$/],
];

function revisarContra(lista, args, que) {
  if (!Array.isArray(args) || args.some((a) => typeof a !== "string")) throw new Error(`${que}: argumentos que no son texto`);
  for (let i = 0; i < args.length; i++) {
    const regla = lista.find(([nombre]) => nombre.test(args[i]));
    if (!regla) throw new Error(`${que}: la bandera ${JSON.stringify(args[i])} no está en la lista (nunca --remote, --tunnel ni otra)`);
    if (regla[1]) {
      const valor = args[i + 1];
      if (typeof valor !== "string" || !regla[1].test(valor)) throw new Error(`${que}: ${args[i]} con un valor que no se acepta`);
      i++;
    }
  }
}

/** Revisa los argumentos de `wrangler dev`: lanza si traen algo fuera de la lista o si les falta `dev` o `--local`. */
export function revisarArgumentosDeDev(args) {
  revisarContra(DE_DEV, args, "wrangler dev");
  if (args[0] !== "dev" || !args.includes("--local") || !args.includes("--ip")) throw new Error("wrangler dev: tiene que ser dev, con --local y con --ip 127.0.0.1");
}

/** Revisa los argumentos del armado en seco: lanza si no es `deploy --dry-run --outdir` o si traen algo más. */
export function revisarArgumentosDeArmado(args) {
  revisarContra(DE_ARMADO, args, "wrangler deploy");
  if (args[0] !== "deploy" || !args.includes("--dry-run") || !args.includes("--outdir")) throw new Error("wrangler deploy: solo en seco (--dry-run) y con --outdir");
}

export function argumentosDeDev({ config, puerto, inspector, persistir }) {
  const args = ["dev", "--local", "--config", derecha(config), "--port", String(puerto), "--inspector-port", String(inspector), "--ip", "127.0.0.1", "--persist-to", derecha(persistir), "--show-interactive-dev-session=false"];
  revisarArgumentosDeDev(args);
  return args;
}

// ---------- el toml y los secretos de la corrida ----------

/** Un valor de texto para el toml, entre comillas y escapado. Solo texto de una línea. */
export function textoToml(valor) {
  const s = String(valor);
  if (/[\u0000-\u001f\u007f]/.test(s)) throw new Error("un valor del toml trae un salto de línea o un carácter de control");
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

const NOMBRE = /^[A-Z][A-Z0-9_]{0,63}$/;

/**
 * El toml de una corrida, desde cero: nombre, programa, fecha de compatibilidad, los objetos durables y sus migraciones, y
 * las variables. Sin cuenta, sin rutas, sin dominio y sin `workers_dev`: lo que se arme con esto no tiene dónde publicarse.
 */
export function armarToml({ nombre, main, compatibilidad, banderas = [], objetos = [], migraciones = [], vars = {} }) {
  if (!/^[a-z0-9-]{1,63}$/.test(nombre ?? "")) throw new Error("armarToml: nombre");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(compatibilidad ?? "")) throw new Error("armarToml: fecha de compatibilidad");
  const lineas = [
    "# Corrida local de prueba: lo escribe el corredor en cada corrida y no se versiona. No es para desplegar: no tiene cuenta ni rutas.",
    `name = ${textoToml(nombre)}`,
    `main = ${textoToml(derecha(main))}`,
    `compatibility_date = ${textoToml(compatibilidad)}`,
  ];
  if (banderas.length) lineas.push(`compatibility_flags = [${banderas.map(textoToml).join(", ")}]`);
  lineas.push("workers_dev = false", "");
  for (const o of objetos) lineas.push("[[durable_objects.bindings]]", `name = ${textoToml(o.name)}`, `class_name = ${textoToml(o.class_name)}`, "");
  for (const m of migraciones) lineas.push("[[migrations]]", `tag = ${textoToml(m.tag)}`, `new_sqlite_classes = [${m.new_sqlite_classes.map(textoToml).join(", ")}]`, "");
  const claves = Object.keys(vars);
  if (claves.length) {
    lineas.push("[vars]");
    for (const k of claves) {
      if (!NOMBRE.test(k)) throw new Error(`armarToml: la variable ${JSON.stringify(k)} no tiene nombre de variable`);
      lineas.push(`${k} = ${textoToml(vars[k])}`);
    }
    lineas.push("");
  }
  const toml = lineas.join("\n");
  revisarTomlDeCorrida(toml);
  return toml;
}

/**
 * Lo único que puede traer un toml de corrida, por sección: sus claves y la forma de su valor. Arriba, el nombre, el programa,
 * la fecha y las banderas de compatibilidad y `workers_dev` en falso; los objetos durables con su nombre y su clase (nunca de
 * otro Worker); sus migraciones; el envío de correo (en local, Miniflare lo anota en su registro y no lo manda); y `[vars]`
 * con valores de texto. Nada más: ni cuenta, ni rutas, ni entornos, ni `[dev]`, ni enlaces que salgan de la máquina.
 */
const PERMITIDO_EN_LA_CORRIDA = Object.freeze({
  "": Object.freeze({ name: "texto", main: "texto", compatibility_date: "texto", compatibility_flags: "lista", workers_dev: "falso" }),
  "[[durable_objects.bindings]]": Object.freeze({ name: "texto", class_name: "texto" }),
  "[[migrations]]": Object.freeze({ tag: "texto", new_sqlite_classes: "lista" }),
  "[[send_email]]": Object.freeze({ name: "texto" }),
  "[vars]": "variables",
});

const TEXTO_TOML = String.raw`"(?:[^"\\\u0000-\u001f]|\\["\\])*"`;
const COMENTARIO_FINAL = String.raw`\s*(?:#.*)?$`;
/** Una ruta de dominio propio en la única forma que se acepta: el patrón y `custom_domain = true`, nada más. */
const RUTA_TOML = String.raw`\{\s*pattern\s*=\s*${TEXTO_TOML}\s*,\s*custom_domain\s*=\s*true\s*\}`;

/**
 * Las formas de valor que entiende el lector estricto, todas en una sola línea y con un comentario detrás si se quiere:
 * `texto`, `lista` de textos, `falso`, `booleano` y `ruta` (una lista de rutas de dominio propio, cada una con su patrón y
 * `custom_domain = true`). Es la única tabla en línea que se lee: cualquier otra no pasa.
 */
const FORMAS_TOML = Object.freeze({
  texto: new RegExp(`^${TEXTO_TOML}${COMENTARIO_FINAL}`),
  lista: new RegExp(String.raw`^\[\s*(?:${TEXTO_TOML}\s*(?:,\s*${TEXTO_TOML}\s*)*,?\s*)?\]${COMENTARIO_FINAL}`),
  falso: new RegExp(`^false${COMENTARIO_FINAL}`),
  booleano: new RegExp(`^(?:true|false)${COMENTARIO_FINAL}`),
  ruta: new RegExp(String.raw`^\[\s*${RUTA_TOML}(?:\s*,\s*${RUTA_TOML})*\s*,?\s*\]${COMENTARIO_FINAL}`),
});

/** Si un valor cumple su regla: el nombre de una forma, o `{ exacto }` para un texto que tiene que ser ese y no otro. */
function cumpleLaRegla(regla, crudo) {
  const v = crudo.trim();
  if (typeof regla === "string") return Object.hasOwn(FORMAS_TOML, regla) && FORMAS_TOML[regla].test(v);
  if (typeof regla?.exacto === "string") return new RegExp(`^${textoToml(regla.exacto).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${COMENTARIO_FINAL}`).test(v);
  return false;
}

/**
 * Revisa un toml con un lector estricto y una lista blanca `permitido`: por sección (`""` es el primer nivel, y las demás se
 * escriben tal cual van en el archivo, con sus corchetes), las claves que puede traer con la regla de su valor, o
 * `"variables"` para una sección de variables de texto. Cada línea es un comentario, una sección de la lista escrita tal
 * cual, o una clave simple (sin comillas ni puntos) de esa sección con un valor que cumple su regla en una sola línea. Lo que
 * el lector no entiende (espacios dentro de los corchetes, claves con comillas o con puntos, tablas en línea que no son
 * rutas, textos o listas de varias líneas, otras secciones) no pasa. Lanza nombrando lo que encontró, nunca un valor.
 */
export function revisarTomlContra(toml, permitido, que = "el toml") {
  const problemas = [];
  let seccion = "";
  String(toml)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .forEach((linea, i) => {
      const t = linea.trim();
      if (t === "" || t.startsWith("#")) return;
      if (t.startsWith("[")) {
        if (Object.hasOwn(permitido, t)) seccion = t;
        else {
          problemas.push(`la sección ${JSON.stringify(t.slice(0, 60))} (línea ${i + 1})`);
          seccion = null;
        }
        return;
      }
      if (seccion === null) return;
      const par = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(t);
      if (!par) return void problemas.push(`una línea que no es una clave simple (línea ${i + 1})`);
      const reglas = permitido[seccion];
      const regla = reglas === "variables" ? (NOMBRE.test(par[1]) ? "texto" : null) : Object.hasOwn(reglas, par[1]) ? reglas[par[1]] : null;
      if (!regla) return void problemas.push(`la clave ${par[1]} en ${seccion || "el primer nivel"} (línea ${i + 1})`);
      if (!cumpleLaRegla(regla, par[2])) problemas.push(`el valor de ${par[1]} (línea ${i + 1}) no tiene la forma permitida`);
    });
  if (problemas.length) throw new Error(`${que} trae lo que no está permitido: ${problemas.join("; ")}`);
}

/** Revisa un toml de corrida contra `PERMITIDO_EN_LA_CORRIDA`. */
export function revisarTomlDeCorrida(toml) {
  revisarTomlContra(toml, PERMITIDO_EN_LA_CORRIDA, "el toml de la corrida");
}

/**
 * Lo que puede llevar un valor de `.dev.vars`: base64 o base64url, semillas y cuentas de Stellar, listas con comas. El lector
 * de wrangler no desescapa comillas ni barras dentro de un valor, y `#` empieza un comentario: lo que no entra acá se pasa
 * antes a base64url.
 */
const VALOR_DEV_VARS = /^[A-Za-z0-9._:,+/=@-]*$/;

/** Los secretos de la corrida en el formato de `.dev.vars`: una línea `NOMBRE="valor"` por secreto. */
export function textoDevVars(secretos) {
  const lineas = ["# Secretos de una corrida local, al azar o de la red de prueba. Lo escribe el corredor y lo borra al terminar."];
  for (const [k, v] of Object.entries(secretos)) {
    if (!NOMBRE.test(k)) throw new Error(`textoDevVars: ${JSON.stringify(k)} no tiene nombre de variable`);
    if (typeof v !== "string" || !VALOR_DEV_VARS.test(v)) throw new Error(`textoDevVars: el valor de ${k} trae caracteres que .dev.vars no lee bien (pasarlo a base64url)`);
    lineas.push(`${k}="${v}"`);
  }
  return `${lineas.join("\n")}\n`;
}

/** Los archivos `.env` o `.env.*` de una carpeta: con alguno ahí, wrangler podría leerlo, así que no se arranca. */
export function archivosEnvDe(carpeta) {
  if (!existsSync(carpeta)) return [];
  return readdirSync(carpeta).filter((f) => f === ".env" || f.startsWith(".env."));
}

// ---------- levantar y apagar ----------

/**
 * Fuera de Windows, corta el grupo de un proceso (`-pid`) con SIGTERM o, con `forzar`, SIGKILL. En Windows no hace nada: ahí
 * nada se corta por un número sin verificar su hora de nacimiento en el mismo paso (`cortarVerificadosEnWindows`). Devuelve si
 * el pedido salió bien.
 */
export function apagarProceso(pid, { forzar = false } = {}) {
  if (!pid || process.platform === "win32") return false;
  try {
    process.kill(-pid, forzar ? "SIGKILL" : "SIGTERM");
    return true;
  } catch {
    return false;
  }
}

/**
 * En Windows, corta uno por uno los procesos de `lista` (`{ pid, creado }`), cada uno solo si en el momento del corte sigue
 * siendo el mismo: en un solo paso de PowerShell se lo abre por su número, se toma su manejador, se compara su hora de
 * nacimiento con `creado` (al microsegundo, que es lo que da la lista de procesos) y se lo corta por ese mismo manejador. Un
 * número que hoy es de otro proceso no se toca. Devuelve, por número: `cortado`; `otro` (ese número es hoy de otro proceso);
 * `no-esta` (ya no corre); `denegado` (corre, pero no deja abrirlo, leer su hora de nacimiento o cortarlo); o `fallo`. null si
 * PowerShell no corrió.
 */
export function cortarVerificadosEnWindows(lista) {
  if (process.platform !== "win32") return null;
  const pares = lista.filter((d) => Number.isInteger(Number(d.pid)) && /^\d{2,}$/.test(String(d.creado))).map((d) => `${Number(d.pid)}:${d.creado}`);
  if (!pares.length) return {};
  // PowerShell 5.1 devuelve nada, sin error, cuando una propiedad no se puede leer (StartTime de un proceso protegido): por eso
  // cada paso se mira a mano, y "si ya salió" decide entre no-esta y denegado.
  const guion = [
    "function Salio($p) { try { return $p.HasExited } catch { return $false } }",
    `foreach ($par in '${pares.join(",")}'.Split(',')) {`,
    "  $n, $c = $par.Split(':')",
    '  try { $p = [System.Diagnostics.Process]::GetProcessById([int]$n) } catch { "$n no-esta"; continue }',
    '  try { $null = $p.Handle } catch { if (Salio $p) { "$n no-esta" } else { "$n denegado" }; continue }',
    "  $st = $null",
    "  try { $st = $p.StartTime } catch { }",
    '  if ($null -eq $st) { if (Salio $p) { "$n no-esta" } else { "$n denegado" }; continue }',
    "  $t = $st.ToUniversalTime().ToFileTimeUtc().ToString()",
    '  if ($t.Substring(0, $t.Length - 1) -ne $c.Substring(0, $c.Length - 1)) { "$n otro"; continue }',
    '  try { $p.Kill(); "$n cortado" } catch { if (Salio $p) { "$n no-esta" } else { "$n denegado" } }',
    "}",
  ].join("\n");
  let texto;
  try {
    texto = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", guion], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 30_000 });
  } catch {
    return null;
  }
  const r = {};
  for (const linea of texto.split(/\r?\n/)) {
    const [n, que] = linea.trim().split(" ");
    if (n && que) r[n] = que;
  }
  return r;
}

/**
 * En Windows, los procesos de la máquina: por número, su padre y su hora de nacimiento (para no confundir un número reusado
 * con el proceso de antes). null fuera de Windows o si no se pudo leer.
 */
export function procesosEnWindows() {
  if (process.platform !== "win32") return null;
  let texto;
  try {
    texto = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 })" }'],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], windowsHide: true, timeout: 20_000 },
    );
  } catch {
    return null;
  }
  const mapa = new Map();
  for (const linea of texto.split(/\r?\n/)) {
    const [p, padre, creado] = linea.trim().split(",");
    const n = Number(p);
    const pp = Number(padre);
    if (!Number.isInteger(n) || n <= 0 || !Number.isInteger(pp) || !/^\d+$/.test(creado ?? "")) continue;
    mapa.set(n, { padre: pp, creado });
  }
  return mapa.size ? mapa : null;
}

/**
 * Los procesos que cuelgan de la raíz `pid` en `mapa` (hijos, nietos...), cada uno con su hora de nacimiento: wrangler abre
 * workerd, que es quien tiene el almacén. Solo si la raíz está en el mapa con la hora de nacimiento `raizCreada`: si no está, o
 * ese número es hoy de otro proceso, no hay raíz y no se recorre nada. Y un proceso cuenta como hijo solo si nació después que
 * su padre: un número de padre reusado no lo vuelve hijo. null si no hay mapa.
 */
export function descendientesEnWindows(pid, mapa, raizCreada) {
  if (!mapa) return null;
  if (!pid || raizCreada == null || mapa.get(pid)?.creado !== String(raizCreada)) return [];
  const hijos = new Map();
  for (const [p, { padre }] of mapa) {
    if (p === padre) continue;
    if (!hijos.has(padre)) hijos.set(padre, []);
    hijos.get(padre).push(p);
  }
  const nacio = (p) => BigInt(mapa.get(p).creado);
  const salida = [];
  const vistos = new Set([pid]);
  const pendientes = [pid];
  while (pendientes.length) {
    const padre = pendientes.pop();
    for (const h of hijos.get(padre) ?? []) {
      if (vistos.has(h) || nacio(h) < nacio(padre)) continue;
      vistos.add(h);
      salida.push({ pid: h, creado: mapa.get(h).creado });
      pendientes.push(h);
    }
  }
  return salida;
}

/** Si el proceso `pid` sigue vivo (sin mandarle nada). */
function procesoVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}

/** Fuera de Windows: si queda algún proceso del grupo de `pid` (wrangler y lo que abrió debajo, como workerd). */
function grupoVivo(pid) {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (e) {
    return e?.code === "EPERM";
  }
}

/**
 * En `mapa`, lo que se descubre debajo de los procesos de la corrida `nuestros` (`{ pid, creado }`), con una sola regla: un
 * proceso se descubre solo como hijo de un padre VERIFICADO VIVO en esta misma lectura (el número del padre está en el mapa con
 * la misma hora de nacimiento que tenemos anotada) y nacido después que él. Lo descubierto también queda verificado (se tomó
 * del mismo mapa, con su hora), así que se sigue hacia abajo desde ahí (`colgantes`).
 *
 * Nunca se descubre nada a partir de un padre que no está en el mapa o que tiene otra hora: Windows no cambia el padre de un
 * huérfano, así que el hijo de un proceso ajeno que reusó el número y ya murió es igual a un huérfano nuestro. Un hijo así,
 * nacido después que el nuestro y que no está ya anotado con su misma hora, va a `dudosos`: se avisa con su número y nunca se
 * corta. Lo anotado (en `nuestros`, con la misma hora que en el mapa) no es dudoso: se maneja por su propia hora.
 */
export function colgantesEnWindows(mapa, nuestros) {
  const hijos = new Map();
  for (const [p, { padre }] of mapa) {
    if (p === padre) continue;
    if (!hijos.has(padre)) hijos.set(padre, []);
    hijos.get(padre).push(p);
  }
  const anotados = new Map(nuestros.filter((d) => /^\d+$/.test(String(d.creado))).map((d) => [d.pid, String(d.creado)]));
  const conocido = (p) => anotados.get(p) === mapa.get(p)?.creado;
  const colgantes = [];
  const dudosos = [];
  const vistos = new Set();
  const pendientes = [...anotados].map(([pid, creado]) => ({ pid, creado }));
  while (pendientes.length) {
    const { pid, creado } = pendientes.pop();
    const padreVerificado = mapa.get(pid)?.creado === creado;
    for (const h of hijos.get(pid) ?? []) {
      if (vistos.has(h) || conocido(h)) continue;
      // Nació antes que el nuestro: es hijo de otro que tuvo ese número antes.
      if (BigInt(mapa.get(h).creado) < BigInt(creado)) continue;
      vistos.add(h);
      const d = { pid: h, creado: mapa.get(h).creado };
      if (padreVerificado) {
        colgantes.push(d);
        pendientes.push(d);
      } else dudosos.push(d);
    }
  }
  return { colgantes, dudosos };
}

/**
 * Apaga el proceso `pid` y espera de verdad que termine: `salida` es la promesa de su salida. Primero el corte de siempre y
 * hasta `esperaMs`; si no terminó, el corte forzado y hasta `forzadoMs` más. Nunca lanza: devuelve `{ terminado, forzado }` y,
 * si algo no se pudo verificar o quedó vivo sin cortar, `aviso` (y entonces `terminado` es falso: sin verificar no se da nada
 * por terminado).
 *
 * Nunca se corta un proceso que no sea de la corrida (en esta máquina hay otros programas abiertos), y nada de la corrida
 * queda vivo sin que se note:
 *  - Fuera de Windows se corta el grupo de wrangler, y solo si wrangler sigue vivo o su grupo sigue existiendo (un grupo con
 *    alguien adentro no se reusa; uno vacío, sí).
 *  - En Windows, un proceso de abajo se descubre solo como hijo de un padre VERIFICADO VIVO en esa misma lectura (su número en
 *    la lista con la hora de nacimiento anotada: la raíz con `raizCreada`, lo anotado antes en `conocidos`, lo ya fijado) y
 *    nacido después que él (`colgantesEnWindows`). Nunca a partir de un padre que no está o que tiene otra hora: el hijo de un
 *    proceso ajeno que reusó el número y ya murió es igual a un huérfano nuestro. Un hijo así va a `dudosos`: se avisa con su
 *    número y nunca se corta. Se prefiere dejar un proceso propio vivo, con aviso, antes que cortar uno ajeno.
 *  - En cada corte, en este orden: se lee la lista y se fija lo de abajo; se corta la raíz por su manejador (`cortarRaiz`, que no
 *    puede caer en otro proceso aunque se haya reusado su número); se corta cada uno de abajo por su número, verificando su hora
 *    de nacimiento en el mismo paso del corte (`cortarVerificados`); y se vuelve a leer la lista, para cortar lo anotado que
 *    siga vivo y descubrir (con la misma regla) lo que nació mientras tanto, hasta que una lectura no traiga nada nuevo (con
 *    tope de `rondas`). Lo fijado se le pasa a `anotar`, para el próximo corte. Un corte que da `otro` (el número es hoy de otro
 *    proceso) o `no-esta` quiere decir que lo de la corrida ya terminó: no se espera ni se avisa.
 *  - En Windows no se da por terminado: sin la hora de nacimiento de la raíz, sin la lista de procesos, si la raíz ya había
 *    salido antes del primer corte sin que nunca se hubiera leído lo que colgaba de ella con la raíz viva (`verificado()`) y sin
 *    nada anotado, si hubo dudosos, si siguieron naciendo procesos pasado el tope, o si al final sigue vivo uno que no se pudo
 *    cortar (con su número y su motivo: `denegado`, `fallo`, `sin-corte` o `sin-respuesta`). Cada lectura con la raíz viva se
 *    avisa con `alVerificar`.
 *
 * `windows`, `leerProcesos`, `cortar`, `cortarVerificados`, `cortarRaiz` y `vivo` se cambian en las pruebas.
 */
export async function apagarYEsperar(
  pid,
  salida,
  {
    esperaMs = 15_000,
    forzadoMs = 5_000,
    salio = () => false,
    raizCreada = null,
    conocidos = () => [],
    anotar = null,
    verificado = () => false,
    alVerificar = null,
    cortarRaiz = null,
    windows = process.platform === "win32",
    leerProcesos = procesosEnWindows,
    cortar = apagarProceso,
    cortarVerificados = cortarVerificadosEnWindows,
    vivo = procesoVivo,
    rondas = 5,
  } = {},
) {
  if (!pid) return { terminado: true, forzado: false };
  const raiz = raizCreada == null ? null : { pid, creado: String(raizCreada) };
  let debajo = [];
  const avisos = [];
  const avisar = (t) => {
    if (!avisos.includes(t)) avisos.push(t);
  };
  /** Lo que no se pudo cortar, por número, con el motivo: si al final sigue vivo, va al aviso. */
  const sinCortar = new Map();
  /** Lo que ya terminó (un corte que dio `otro` o `no-esta`), por número y hora de nacimiento. */
  const resueltos = new Set();
  const clave = (d) => `${d.pid}:${d.creado}`;
  /** El aviso de un proceso que cuelga de uno de la corrida que no está verificado vivo: puede ser nuestro o ajeno, no se toca. */
  const dudoso = (d) => `el proceso ${d.pid} cuelga de un proceso de la corrida que ya no está vivo o cuyo número es hoy de otro: puede ser de la corrida, no se cortó ni se verificó`;
  if (windows && raiz === null) avisar("no se pudo leer la hora de nacimiento de wrangler al levantarlo: lo que cuelga de él no se puede verificar");
  const unir = (a, b) => [...new Map([...a, ...b].map((d) => [d.pid, d])).values()];
  /** Corta `lista` verificando en el mismo paso, y anota lo que no se pudo cortar. */
  const cortarLista = (lista, forzar) => {
    if (!lista.length) return;
    const r = cortarVerificados(lista, { forzar });
    if (r === null) {
      avisar("no se pudo correr el corte verificado: lo que cuelga de wrangler no se cortó");
      for (const d of lista) sinCortar.set(d.pid, "sin-corte");
      return;
    }
    for (const d of lista) {
      const que = r[d.pid] ?? "sin-respuesta";
      if (que === "cortado") sinCortar.delete(d.pid);
      else if (que === "otro" || que === "no-esta") {
        // Lo de la corrida ya terminó (ese número ya no corre, o es de otro proceso): no hay nada que cortar ni que esperar, y
        // el número vivo de otro proceso no es asunto de la corrida. Tampoco se lo vuelve a tomar por nuevo en otra lectura.
        sinCortar.delete(d.pid);
        resueltos.add(clave(d));
        debajo = debajo.filter((x) => x.pid !== d.pid);
      } else sinCortar.set(d.pid, que);
    }
  };
  const fijar = (lista) => {
    debajo = unir(debajo, lista);
    if (anotar) anotar(debajo);
  };
  const cortarTodo = (forzar, primero) => {
    if (!windows) {
      if (!salio() || grupoVivo(pid)) cortar(pid, { forzar });
      return;
    }
    // 1. La lista primero, con la raíz todavía viva: lo que cuelga de ella se fija antes de cortarla.
    const mapa = leerProcesos();
    if (!mapa) {
      avisar("no se pudo leer la lista de procesos: lo que cuelga de wrangler no se cortó ni se verificó");
      if (cortarRaiz) cortarRaiz(forzar);
      return;
    }
    const raizViva = raiz !== null && mapa.get(pid)?.creado === raiz.creado;
    if (raizViva && alVerificar) alVerificar();
    const anteriores = conocidos() ?? [];
    if (primero && !raizViva && anteriores.length === 0 && debajo.length === 0 && !verificado()) avisar("wrangler ya había salido y nunca se leyó lo que colgaba de él: no se puede verificar que no quede nada");
    // Lo que cuelga de un padre verificado vivo en esta lectura (la raíz, lo anotado, lo ya fijado); lo demás, dudoso.
    const { colgantes: deLaRaiz, dudosos } = colgantesEnWindows(mapa, [...(raiz ? [raiz] : []), ...anteriores, ...debajo]);
    for (const d of dudosos) avisar(dudoso(d));
    debajo = unir(debajo, [...anteriores, ...deLaRaiz]).filter((d) => mapa.get(d.pid)?.creado === d.creado && !resueltos.has(clave(d)));
    if (anotar) anotar(debajo);
    // 2. La raíz por su manejador (o, sin él, por su número verificado).
    if (cortarRaiz) cortarRaiz(forzar);
    else if (raizViva) cortarLista([raiz], forzar);
    // 3. Cada uno de abajo por su número, verificado en el mismo paso del corte.
    cortarLista(debajo.filter((d) => vivo(d.pid)), forzar);
    // 4. Se relee: lo anotado que siga vivo se espera (y el corte forzado lo vuelve a cortar), y lo que nació mientras tanto se
    //    descubre solo debajo de un padre verificado vivo en esa lectura (la raíz si todavía vive, o lo fijado que siga vivo),
    //    hasta que una lectura no traiga nada nuevo. Lo de un padre que ya no está, o con otra hora, es dudoso.
    if (raiz === null) return;
    for (let ronda = 0; ; ronda++) {
      const otra = leerProcesos();
      if (!otra) {
        avisar("no se pudo volver a leer la lista de procesos después del corte: lo que nació mientras tanto no se verificó");
        return;
      }
      const { colgantes, dudosos } = colgantesEnWindows(otra, [raiz, ...debajo]);
      for (const d of dudosos) avisar(dudoso(d));
      const nuevos = colgantes.filter((d) => !debajo.some((x) => x.pid === d.pid) && !resueltos.has(clave(d)));
      if (!nuevos.length) return;
      if (ronda >= rondas) {
        avisar(`siguieron naciendo procesos debajo de wrangler después de ${rondas} lecturas`);
        return;
      }
      fijar(nuevos);
      cortarLista(nuevos, forzar);
    }
  };
  const queda = () => (!windows && grupoVivo(pid)) || debajo.some((d) => vivo(d.pid));
  const termino = async (ms) => {
    const hasta = Date.now() + ms;
    let reloj;
    const salioYa = await Promise.race([salida.then(() => true), new Promise((r) => (reloj = setTimeout(() => r(false), ms)))]);
    clearTimeout(reloj);
    if (!salioYa) return false;
    while (queda()) {
      if (Date.now() > hasta) return false;
      await pausa(100);
    }
    return true;
  };
  const resultado = (terminado, forzado) => {
    for (const [n, que] of sinCortar) if (vivo(n)) avisar(`el proceso ${n} sigue vivo y no se pudo cortar (${que})`);
    return avisos.length ? { terminado: false, forzado, aviso: avisos.join(" | ") } : { terminado, forzado };
  };
  cortarTodo(false, true);
  if (await termino(esperaMs)) return resultado(true, false);
  cortarTodo(true, false);
  return resultado(await termino(forzadoMs), true);
}

/**
 * Lo que hace falta para apagar de verdad un proceso hijo recién levantado: su salida (como promesa, desde que nace), si ya
 * salió, y en Windows su hora de nacimiento (leída enseguida, mientras su número es seguro suyo, con unos reintentos si la lista
 * de procesos no contesta) y lo que cuelga de él: `anotarDebajo` toma una foto y la suma a las anteriores (se llama mientras
 * arranca y cuando ya abrió), y cada apagado suma la suya. `apagar(opciones)` es `apagarYEsperar` con todo eso y con el corte
 * de la raíz por su manejador.
 */
export function seguirProceso(hijo, { leerProcesos = procesosEnWindows, intentos = 3 } = {}) {
  let salio = hijo.exitCode !== null || hijo.signalCode !== null;
  const salida = salio ? Promise.resolve({ codigo: hijo.exitCode, senal: hijo.signalCode }) : new Promise((listo) => hijo.once("exit", (codigo, senal) => listo({ codigo, senal })));
  hijo.once("exit", () => (salio = true));
  const windows = process.platform === "win32";
  let raizCreada = null;
  for (let i = 0; windows && !salio && raizCreada === null && i < intentos; i++) raizCreada = leerProcesos()?.get(hijo.pid)?.creado ?? null;
  let conocidos = [];
  // Si alguna vez se leyó lo que cuelga de él con él vivo (al arrancar, al abrir o en un apagado).
  let verificado = false;
  const sumar = (lista) => {
    conocidos = [...new Map([...conocidos, ...(lista ?? [])].map((d) => [d.pid, d])).values()];
  };
  return {
    pid: hijo.pid,
    salida,
    raizCreada,
    salio: () => salio,
    conocidos: () => conocidos,
    anotarDebajo() {
      if (!windows || salio || raizCreada === null) return;
      const mapa = leerProcesos();
      if (mapa?.get(hijo.pid)?.creado !== raizCreada) return;
      verificado = true;
      sumar(descendientesEnWindows(hijo.pid, mapa, raizCreada));
    },
    apagar: (opciones = {}) =>
      apagarYEsperar(hijo.pid, salida, {
        ...opciones,
        salio: () => salio,
        raizCreada,
        conocidos: () => conocidos,
        anotar: sumar,
        verificado: () => verificado,
        alVerificar: () => (verificado = true),
        cortarRaiz: (forzar) => {
          try {
            hijo.kill(forzar ? "SIGKILL" : "SIGTERM");
          } catch {
            /* ya había terminado */
          }
        },
      }),
  };
}

/**
 * Levanta un Worker con `wrangler dev`. `toml` es el texto de la configuración (se escribe en la carpeta como
 * `wrangler.<etiqueta>.toml`), `secretos` lo que va a `.dev.vars` al lado, `persistir` la carpeta del almacén (la misma en
 * dos arranques seguidos deja el almacén del primero) y `salud` la ruta que tiene que contestar 200 para dar el Worker por
 * arriba. Devuelve la dirección, el número de proceso, el registro y cómo apagarlo: `apagar()` devuelve una promesa que se
 * cumple cuando el proceso terminó de verdad (`apagarYEsperar`), con `{ terminado, forzado }`, y nunca se rechaza.
 *
 * `alNacer(proceso)` se llama apenas nace el proceso, antes de esperar que abra, con su número, su salida y cómo apagarlo: así
 * un corte en pleno arranque (que puede tardar hasta `esperaMs`) también lo apaga y lo espera. Con `redactar`, lo que escribe
 * wrangler pasa por ahí línea por línea antes de llegar al registro (`wrangler.<etiqueta>.log`); sin él, va tal cual.
 *
 * El `.dev.vars` se escribe lo más tarde posible, justo antes de arrancar wrangler, y se borra apenas el Worker contesta: para
 * entonces wrangler ya lo leyó, y con la recarga del toml apagada no lo vuelve a leer. Si wrangler no llega a arrancar, se
 * borra igual. Si no se puede borrar, wrangler se apaga y la corrida no sigue.
 */
export async function levantarWrangler({ toml, secretos = null, carpeta, persistir, etiqueta = "local", salud = "/", puerto = null, entorno = process.env, esperaMs = 120_000, alNacer = null, redactar = null }) {
  revisarTomlDeCorrida(toml);
  const textoSecretos = secretos ? textoDevVars(secretos) : null;
  mkdirSync(carpeta, { recursive: true });
  const env = archivosEnvDe(carpeta);
  if (env.length) throw new Error(`en la carpeta de la corrida hay ${env.join(", ")}: wrangler podría leerlo, y la corrida no arranca`);
  const wrangler = buscarWrangler({ entorno });
  if (!wrangler) throw new Error(SIN_WRANGLER);
  const elegido = puerto ?? (await puertoLibre());
  if (puerto && !(await puertoEstaLibre(puerto))) throw new Error(`el puerto ${puerto} está ocupado`);
  let inspector = await puertoLibre();
  while (inspector === elegido) inspector = await puertoLibre();
  const config = join(carpeta, `wrangler.${etiqueta}.toml`);
  writeFileSync(config, toml);
  const perfil = join(carpeta, "perfil");
  mkdirSync(join(perfil, "config"), { recursive: true });
  const args = argumentosDeDev({ config, puerto: elegido, inspector, persistir });
  const registro = join(carpeta, `wrangler.${etiqueta}.log`);
  const devVars = join(carpeta, ".dev.vars");
  let hijo = null;
  let proceso = null;
  try {
    if (textoSecretos) writeFileSync(devVars, textoSecretos, { mode: 0o600 });
    const fd = openSync(registro, "w");
    hijo = spawn(process.execPath, [wrangler, ...args], {
      cwd: carpeta,
      stdio: redactar ? ["ignore", "pipe", "pipe"] : ["ignore", fd, fd],
      windowsHide: true,
      // Fuera de Windows, el proceso arranca su propio grupo para poder apagarlo entero por su número.
      detached: process.platform !== "win32",
      env: entornoDeWrangler({ entorno, perfil }),
    });
    // Su salida desde que nace, y en Windows su hora de nacimiento: quien lo apaga lo reconoce por las dos.
    proceso = seguirProceso(hijo);
    if (redactar) {
      // Lo que escribe wrangler, tapado línea por línea antes de llegar al registro.
      const cerrados = [hijo.stdout, hijo.stderr].map((flujo) => {
        const lineas = createInterface({ input: flujo, crlfDelay: Infinity });
        lineas.on("line", (l) => {
          try {
            writeSync(fd, `${redactar(l)}\n`);
          } catch {
            /* un registro que ya no se puede escribir no corta la corrida */
          }
        });
        return new Promise((r) => lineas.once("close", r));
      });
      Promise.all(cerrados).then(() => closeSync(fd));
    } else hijo.once("exit", () => closeSync(fd));
    if (alNacer) alNacer({ pid: hijo.pid, salida: proceso.salida, apagar: proceso.apagar });
    const base = `http://127.0.0.1:${elegido}`;
    const inicio = Date.now();
    let arriba = false;
    while (!arriba && Date.now() - inicio < esperaMs) {
      if (proceso.salio()) throw new Error(`wrangler dev terminó con ${hijo.exitCode ?? hijo.signalCode ?? "?"} antes de abrir. Salida en ${registro}`);
      // En Windows, una foto de lo que va naciendo debajo (workerd): un corte en pleno arranque lo encuentra aunque wrangler ya
      // no esté.
      proceso.anotarDebajo();
      arriba = await contesta200(`${base}${salud}`);
      if (!arriba) await pausa(500);
    }
    if (!arriba) throw new Error(`wrangler dev no abrió en ${Math.round(esperaMs / 1000)} s. Salida en ${registro}`);
    if (textoSecretos) borrarSecretos(devVars);
    // Ya abrió: workerd está arriba. En Windows se anota lo que cuelga de wrangler, por si después wrangler sale solo.
    proceso.anotarDebajo();
    return { base, puerto: elegido, pid: hijo.pid, registro, salida: proceso.salida, apagar: proceso.apagar, wrangler, config };
  } catch (e) {
    if (proceso) await proceso.apagar();
    if (textoSecretos) rmSync(devVars, { force: true });
    throw e;
  }
}

/** Si una dirección contesta 200 (sin lanzar si todavía no abre). */
async function contesta200(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(5_000) })).status === 200;
  } catch {
    return false;
  }
}

/** Borra el `.dev.vars` de una corrida, y lanza si quedó. */
function borrarSecretos(ruta) {
  rmSync(ruta, { force: true });
  if (existsSync(ruta)) throw new Error(`no se pudo borrar ${ruta}, con los secretos de la corrida: la corrida no sigue`);
}

/**
 * Arma un Worker en seco (`wrangler deploy --dry-run --outdir`), con el mismo entorno en lista blanca: no despliega, no sube
 * nada y no tiene cómo (no encuentra la sesión de Cloudflare). Devuelve el código de salida y lo que escribió wrangler.
 *
 * Corre parado en `carpeta`, que tiene que estar sin ningún `.env`: wrangler carga `.env` y `.env.local` (y con `--env`,
 * `.env.<entorno>` y `.env.<entorno>.local`) de la carpeta desde donde arranca, en cualquier comando. La configuración se
 * pasa con su ruta entera, y el programa se busca al lado de ella. `raiz` y `casa` son dónde se busca wrangler (las de esta
 * máquina si no se dicen): una prueba las cambia por carpetas vacías.
 */
export function armarEnSeco({ config, outdir, env = null, carpeta, entorno = process.env, raiz = RAIZ, casa = homedir() }) {
  mkdirSync(carpeta, { recursive: true });
  const conEnv = archivosEnvDe(carpeta);
  if (conEnv.length) throw new Error(`en la carpeta del armado hay ${conEnv.join(", ")}: wrangler lo leería, y el armado no arranca`);
  const wrangler = buscarWrangler({ raiz, entorno, casa });
  if (!wrangler) throw new Error(SIN_WRANGLER);
  const perfil = join(carpeta, "perfil");
  mkdirSync(join(perfil, "config"), { recursive: true });
  const args = ["deploy", "--dry-run", "--config", derecha(resolve(config)), "--outdir", derecha(resolve(outdir)), ...(env ? ["--env", env] : [])];
  revisarArgumentosDeArmado(args);
  try {
    const salida = execFileSync(process.execPath, [wrangler, ...args], { cwd: carpeta, env: entornoDeWrangler({ entorno, perfil }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    return { codigo: 0, salida };
  } catch (e) {
    return { codigo: typeof e.status === "number" ? e.status : 1, salida: `${e.stdout ?? ""}${e.stderr ?? ""}` };
  }
}
