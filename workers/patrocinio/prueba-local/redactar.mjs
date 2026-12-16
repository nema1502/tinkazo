/**
 * Todo lo que imprimen las herramientas de la prueba local del portero pasa por acá antes de llegar a la consola: las
 * respuestas que muestra una prueba que falla (`motivo` y `ver` de `probar-llave.mjs`), los errores, la salida de wrangler
 * cuando el armado falla y la de los programas que levanta el corredor. Se prueba en `redactar.test.mjs`.
 *
 * Lo que tapa, a cualquier profundidad de un objeto (también en un Map o un Set) o dentro de un texto:
 *  - el valor de toda clave cuyo nombre tenga un pedazo de sesión, token, autorización, secreto, contraseña, cookie, JWT,
 *    semilla, clave, credencial o llave (`CLAVES_SECRETAS`), sea lo que sea;
 *  - los bytes (un Buffer o un Uint8Array salen como su largo, nunca como sus números);
 *  - las semillas de Stellar (una S seguida de 55 caracteres de base32, tengan o no su suma de control), las sesiones `tk1.`,
 *    los tokens con forma de JWT y lo que va detrás de `Bearer`;
 *  - los valores conocidos que se le pasan: los de `secretosDeLaMaquina` (`.prueba.json` y `.dev.vars` del portero), los de
 *    `.dev.vars` menos las cuentas públicas G y C, y los secretos de la corrida. Un valor de menos de 8 caracteres no se busca:
 *    no es un secreto y taparlo rompería el texto entero.
 * Nunca lanza: lo que no sabe leer lo devuelve tapado.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const TAPADO = "[redactado]";

/**
 * Las claves cuyo valor nunca se imprime, por un pedazo del nombre en cualquier lugar: sesiones, tokens (`adminToken`,
 * `ADMIN_TOKEN`, `x-admin-token`), autorizaciones, secretos, contraseñas, cookies, JWT, semillas, claves, credenciales y llaves
 * de cualquier tipo (`key`). Tapa de más a propósito: un nombre público que cae acá solo se ve tapado.
 */
export const CLAVES_SECRETAS = /(sesion|session|token|auth|autoriz|secret|passw|contrase|cookie|jwt|seed|semilla|clave|credential|bearer|privad|private|key)/i;

/** Lo que se tapa por su forma, en cualquier texto. */
const FORMAS = [
  // Una semilla de Stellar: la S y 55 caracteres de base32.
  [/S[A-Z2-7]{55}/g, "[semilla]"],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, `$1 ${TAPADO}`],
  // Una sesión del portero: tk1. y sus partes en base64url.
  [/tk1\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/g, "[sesion]"],
  // Un token con forma de JWT: tres partes, la primera un objeto JSON en base64url.
  [/eyJ[A-Za-z0-9_-]{2,}\.[A-Za-z0-9_-]{2,}\.[A-Za-z0-9_-]*/g, "[token]"],
];

const MIN_VALOR = 8;

/**
 * Un redactor con `valores` conocidos. `texto(x)` tapa en un texto, `valor(x)` devuelve una copia de un valor JSON (o lo que
 * sea) con todo tapado, `json(x)` su JSON y `sumar(lista)` agrega valores conocidos.
 */
export function crearRedactor(valores = []) {
  let conocidos = [];
  const sumar = (lista) => {
    const nuevos = new Set(conocidos);
    for (const v of lista ?? []) if (typeof v === "string" && v.length >= MIN_VALOR) nuevos.add(v);
    // Los largos primero: uno que contiene a otro se tapa entero.
    conocidos = [...nuevos].sort((a, b) => b.length - a.length);
  };
  sumar(valores);

  const texto = (x) => {
    let t;
    try {
      t = typeof x === "string" ? x : x instanceof Error ? String(x.stack ?? x.message) : String(x);
    } catch {
      return TAPADO;
    }
    for (const v of conocidos) if (t.includes(v)) t = t.split(v).join("[secreto]");
    for (const [re, por] of FORMAS) t = t.replace(re, por);
    return t;
  };

  const valor = (x, vistos = new WeakSet()) => {
    if (typeof x === "string") return texto(x);
    if (typeof x === "bigint") return String(x);
    if (x === null || typeof x !== "object") return x;
    if (x instanceof Error) return texto(x);
    // Los bytes no se muestran: ni un Buffer ni un Uint8Array salen como sus números.
    if (ArrayBuffer.isView(x) || x instanceof ArrayBuffer) return `[${x.byteLength} bytes]`;
    if (vistos.has(x)) return "[ciclo]";
    vistos.add(x);
    if (Array.isArray(x)) return x.map((v) => valor(v, vistos));
    if (x instanceof Set) return [...x].map((v) => valor(v, vistos));
    const entradas = x instanceof Map ? [...x.entries()].map(([k, v]) => [String(k), v]) : Object.entries(x);
    const salida = {};
    for (const [k, v] of entradas) salida[texto(k)] = CLAVES_SECRETAS.test(k) ? TAPADO : valor(v, vistos);
    return salida;
  };

  const json = (x) => {
    try {
      return JSON.stringify(valor(x)) ?? String(x);
    } catch {
      return TAPADO;
    }
  };

  return { texto, valor, json, sumar };
}

/**
 * Los valores de un `.dev.vars`, una línea `NOMBRE=valor` cada uno, como los lee un lector de dotenv: con `export ` delante o
 * sin él, entre comillas dobles o simples o sin comillas, y sin el comentario que vaya detrás de un valor sin comillas (o
 * detrás de las comillas). Devuelve el valor limpio, que es lo que aparece en lo que se imprime.
 */
export function valoresDeDevVars(texto) {
  const valores = [];
  for (const linea of String(texto).split(/\r?\n/)) {
    const par = /^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/.exec(linea);
    if (!par) continue;
    const crudo = par[1].trim();
    const entreComillas = /^(["'])(.*?)\1\s*(?:#.*)?$/.exec(crudo);
    const v = entreComillas ? entreComillas[2] : crudo.replace(/(^|\s)#.*$/, "").trim();
    if (v) valores.push(v);
  }
  return valores;
}

/** Una cuenta pública de Stellar (G o C): se puede imprimir. */
const esCuentaPublica = (v) => /^[GC][A-Z2-7]{55}$/.test(v);

/**
 * Los valores de los archivos de prueba de esta máquina que pueden ser secretos, para buscarlos en lo armado: los textos de
 * `.prueba.json` y los valores de `.dev.vars` del portero. Solo lo que parece un secreto: las cuentas G y C y los textos cortos
 * o con espacios son públicos. Nunca se imprimen.
 */
export function secretosDeLaMaquina(portero) {
  const valores = [];
  const prueba = join(portero, ".prueba.json");
  if (existsSync(prueba)) {
    const recorrer = (x) => {
      if (typeof x === "string") valores.push(x);
      else if (x && typeof x === "object") for (const v of Object.values(x)) recorrer(v);
    };
    try {
      recorrer(JSON.parse(readFileSync(prueba, "utf8")));
    } catch {
      /* un archivo roto no tiene nada que buscar */
    }
  }
  const dev = join(portero, ".dev.vars");
  if (existsSync(dev)) valores.push(...valoresDeDevVars(readFileSync(dev, "utf8")));
  return valores.filter((v) => v.length >= 24 && !v.split(",").every((p) => esCuentaPublica(p.trim())) && !/\s/.test(v));
}

/**
 * Lo que se tapa en lo que se imprime: los secretos de la máquina y los valores de `.dev.vars` del portero, también los que
 * tienen espacios (una frase, un JSON), menos las cuentas públicas (una lista con comas se mira parte por parte): así una G o
 * una C que aparece en un error se sigue viendo. Los de menos de 8 caracteres los descarta el redactor.
 */
export function secretosParaRedactar(portero) {
  const dev = join(portero, ".dev.vars");
  const deDev = [];
  try {
    if (existsSync(dev)) {
      for (const v of valoresDeDevVars(readFileSync(dev, "utf8"))) {
        const partes = v.split(",").map((p) => p.trim()).filter(Boolean);
        if (partes.every(esCuentaPublica)) continue;
        deDev.push(v);
        for (const p of partes) if (!esCuentaPublica(p)) deDev.push(p);
      }
    }
  } catch {
    /* sin .dev.vars legible, quedan los de la máquina */
  }
  return [...new Set([...secretosDeLaMaquina(portero), ...deDev])];
}
