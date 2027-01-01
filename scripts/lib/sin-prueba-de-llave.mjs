/**
 * La revisión de que la prueba de la llave no llega a producción (issue 301).
 *
 * Mira una carpeta ya construida. Sin `presente`, la carpeta NO puede traer nada de la prueba: ni la página, ni un mapa de
 * fuentes que nombre al kit o a su SDK, ni sus direcciones. Con `presente`, tiene que traerla entera: es el control de que
 * la revisión no está vacía (un armado donde las marcas nunca coinciden pasaría siempre).
 *
 * Las marcas son las mismas de `src/prueba-llave/en-el-build.ts`: la forma real del almacén de pnpm, sobre rutas con barras
 * normales, y solo lo que es exclusivo de la prueba. Una prueba las compara con las de ese archivo. El SDK 16 y base64url no
 * son marcas (los puede traer otra dependencia del sitio): con `presente` se mira que el SDK 16 esté, como señal de que las
 * rutas tienen la forma esperada.
 *
 * El módulo de la llave de quien organiza (`src/llave/`) tampoco viaja sin `VITE_LLAVE`. Con `conLlave` (el valor de la
 * bandera del armado) se tolera lo suyo solo adentro de sus trozos: el código de la cuenta y el verificador de la red del
 * armado. Cada armado con la llave lleva la fila de su red en los mapas y nunca la de la otra: con `1`, nada de la red de
 * prueba (ni su verificador ni `fila-de-prueba.ts`); con `prueba`, nada de la principal (ni su verificador ni
 * `fila-principal.ts`). El kit sigue prohibido en todo armado que no sea el de la página de prueba.
 *
 * Y en ningún armado del sitio, con la llave o sin ella, ni con la página de prueba: lo de las corridas locales del portero
 * (la audiencia de Google de prueba y su ruta de imitaciones).
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const MARCAS = [
  /\/\.pnpm\/smart-account-kit@/,
  /\/\.pnpm\/smart-account-kit-bindings@/,
  /\/\.pnpm\/@simplewebauthn\+browser@/,
  /\/node_modules\/smart-account-kit(-bindings)?\//,
  /\/node_modules\/@simplewebauthn\//,
  /\/src\/prueba-llave\//,
];

/** Textos que identifican la prueba y que no pueden estar en ningún archivo publicado. */
export const TEXTOS_DE_LA_PRUEBA = ["openzeppelin-smart-account-kit", "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F", "c514d35ea67e"];

/** El verificador de la red principal: solo puede viajar dentro del módulo de un armado con `VITE_LLAVE=1`. */
export const VERIFICADOR_PRINCIPAL = "CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR";

/** Todo lo que se busca en el texto de cada archivo: lo de la prueba y el verificador de la red principal. */
const TEXTOS_VIGILADOS = [...TEXTOS_DE_LA_PRUEBA, VERIFICADOR_PRINCIPAL];

/**
 * Lo que tolera un armado con la llave de quien organiza (`--con-llave`, el valor de `VITE_LLAVE`), y solo dentro de los trozos
 * del módulo de la llave (los que nombran `src/llave/` en su mapa): el código de la cuenta y el verificador de la red del
 * armado. El de la otra red queda prohibido en todo archivo, como el kit.
 */
export const TEXTOS_DE_LA_LLAVE = {
  1: ["c514d35ea67e", VERIFICADOR_PRINCIPAL],
  prueba: ["c514d35ea67e", "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F"],
};

/** La fila de cada red en los mapas: un armado con la llave lleva la propia y nunca la de la otra red. */
export const FILAS_DE_LA_LLAVE = {
  1: { propia: "fila-principal.ts", ajena: "fila-de-prueba.ts" },
  prueba: { propia: "fila-de-prueba.ts", ajena: "fila-principal.ts" },
};

/**
 * Lo de las corridas locales del portero, que ningún armado del sitio puede traer (con la llave, sin ella o con la página de
 * prueba): la audiencia de Google de prueba y la ruta de sus imitaciones.
 */
export const TEXTOS_DE_LAS_CORRIDAS_LOCALES = ["prueba.tinkazo.invalid", "/__prueba"];

/**
 * Lo que solo puede ejecutar el armado local de la llave (`VITE_LLAVE=prueba`): la marca con que el auditor de sus pantallas pide
 * el camino de Google con la cuenta de prueba (`src/ui/llave-sello.ts`). En el código de cualquier otro armado no puede estar. En
 * un mapa de fuentes sí (es el texto de la fuente, que el armado borra del código).
 */
export const TEXTOS_SOLO_DEL_ARMADO_LOCAL = ["tinkazo.llave.prueba.ingreso", "tinkazo.llave.prueba.correo"];

/** Un archivo de la carpeta de la llave del sitio, en un mapa de fuentes. */
const DE_LA_LLAVE = /\/src\/llave\/[^/]+$/;
/** Los archivos chicos de la llave que la herramienta puede llevar sin el módulo (los mismos de `src/llave/en-el-build.ts`). */
export const PUERTA_DE_LA_LLAVE = ["carga.ts", "bandera.ts", "rp.ts", "camino.ts", "dispositivo.ts", "sin-resolver.ts", "otra-pestana.ts", "dueno.ts", "espera.ts", "activada.ts"];
const esDeLaPuerta = (ruta) => PUERTA_DE_LA_LLAVE.some((f) => ruta.endsWith(`/src/llave/${f}`));

const EXTENSIONES_DE_TEXTO = new Set([".js", ".mjs", ".html", ".css", ".json", ".map", ".txt", ".xml", ".webmanifest"]);

/** Una ruta de un mapa de fuentes, con barras normales y una barra delante para que las marcas la reconozcan. */
export function rutaDeFuente(fuente) {
  return `/${String(fuente).replace(/\\/g, "/").replace(/^\/+/, "")}`;
}

export function esMarcaDeLaPrueba(fuente) {
  const ruta = rutaDeFuente(fuente);
  return MARCAS.some((m) => m.test(ruta));
}

function archivos(dir) {
  const salida = [];
  const pendientes = [dir];
  while (pendientes.length) {
    const d = pendientes.pop();
    for (const nombre of readdirSync(d)) {
      const ruta = join(d, nombre);
      if (statSync(ruta).isDirectory()) pendientes.push(ruta);
      else salida.push(ruta);
    }
  }
  return salida;
}

const extension = (ruta) => {
  const i = ruta.lastIndexOf(".");
  return i < 0 ? "" : ruta.slice(i).toLowerCase();
};

/** Las fuentes que nombra un mapa, o un arreglo vacío si no se puede leer. */
function fuentesDeMapa(texto) {
  try {
    const m = JSON.parse(texto);
    return Array.isArray(m.sources) ? m.sources.map(String) : [];
  } catch {
    return [];
  }
}

/** Las fuentes del mapa de un archivo (el `.map` de al lado), o un arreglo vacío. */
function fuentesDelArchivo(ruta) {
  const mapa = `${ruta}.map`;
  return existsSync(mapa) ? fuentesDeMapa(readFileSync(mapa, "utf8")).map(rutaDeFuente) : [];
}

/**
 * Revisa una carpeta construida. Devuelve `{ ok, problemas, hallado }`. Los mensajes no escriben rutas de afuera de la carpeta.
 *
 * - Sin opciones: no puede traer nada de la prueba ni del módulo de la llave (solo los archivos de su puerta pueden figurar en
 *   un mapa), ni ninguno de los textos de la prueba, ni el verificador de la red principal.
 * - Sin `conLlave`, con la prueba o sin ella: tampoco la página de costos (`costos.html`), que cuenta el camino con la llave.
 * - `conLlave` (`"1"` o `"prueba"`, el valor de `VITE_LLAVE`): lo mismo, salvo que los textos de `TEXTOS_DE_LA_LLAVE` se toleran
 *   dentro de los trozos del módulo de la llave, que además tiene que estar (si no, la revisión no tiene qué revisar). Los
 *   mapas nombran la fila de la red del armado y nunca la de la otra (`FILAS_DE_LA_LLAVE`).
 * - `presente`: la prueba tiene que estar entera.
 * - En todos los casos: nada de `TEXTOS_DE_LAS_CORRIDAS_LOCALES`.
 * @param {string} dir
 * @param {{ presente?: boolean, conLlave?: "1" | "prueba" | null }} [o]
 */
export function revisarCarpeta(dir, o = {}) {
  const presente = o.presente === true;
  const conLlave = o.conLlave === "1" || o.conLlave === "prueba" ? o.conLlave : null;
  const toleradosConLlave = conLlave ? TEXTOS_DE_LA_LLAVE[conLlave] : [];
  const problemas = [];
  if (!existsSync(dir)) return { ok: false, problemas: [`no existe la carpeta ${dir}`], hallado: { pagina: false, kit: false, sdk16: false, textos: [], llave: false, filas: [] } };

  const hallado = { pagina: existsSync(join(dir, "prueba", "llave", "index.html")), kit: false, sdk16: false, textos: [], llave: false, filas: [] };
  const archivosDeLaPrueba = existsSync(join(dir, "prueba")) ? archivos(join(dir, "prueba")).length : 0;
  const delKit = /\/\.pnpm\/smart-account-kit@|\/node_modules\/smart-account-kit\//;
  const delSdk16 = /\/\.pnpm\/@stellar\+stellar-sdk@16\./;
  const marcasHalladas = new Set();
  const modulosDeLaLlave = new Set();
  const deLasCorridasLocales = new Set();
  const filas = new Map();

  for (const ruta of archivos(dir)) {
    const ext = extension(ruta);
    if (!EXTENSIONES_DE_TEXTO.has(ext)) continue;
    const relativa = ruta.slice(dir.length).replace(/\\/g, "/").replace(/^\/+/, "");
    const texto = readFileSync(ruta, "utf8");
    if (ext === ".map") {
      for (const f of fuentesDeMapa(texto)) {
        const r = rutaDeFuente(f);
        if (delKit.test(r)) hallado.kit = true;
        if (delSdk16.test(r)) hallado.sdk16 = true;
        if (esMarcaDeLaPrueba(f)) marcasHalladas.add(`${relativa} nombra ${r.split("/").slice(-3).join("/")}`);
        if (DE_LA_LLAVE.test(r) && !esDeLaPuerta(r)) modulosDeLaLlave.add(`${relativa} nombra ${r.split("/").slice(-3).join("/")}`);
        const fila = /\/src\/llave\/(fila-principal\.ts|fila-de-prueba\.ts)$/.exec(r)?.[1];
        if (fila && !filas.has(fila)) filas.set(fila, relativa);
      }
    }
    // Un trozo del módulo de la llave (o su mapa): sus fuentes nombran la carpeta de la llave fuera de la puerta, y nada de la prueba.
    const fuentes = ext === ".map" ? fuentesDeMapa(texto).map(rutaDeFuente) : fuentesDelArchivo(ruta);
    const esDelModulo = fuentes.some((f) => DE_LA_LLAVE.test(f) && !esDeLaPuerta(f)) && !fuentes.some((f) => esMarcaDeLaPrueba(f));
    for (const t of TEXTOS_VIGILADOS) {
      if (!texto.includes(t)) continue;
      hallado.textos.push(t);
      if (conLlave && esDelModulo && toleradosConLlave.includes(t)) {
        if (t === "c514d35ea67e" && ext !== ".map") hallado.llave = true;
        continue;
      }
      marcasHalladas.add(`${relativa} trae ${t}`);
    }
    for (const t of TEXTOS_DE_LAS_CORRIDAS_LOCALES) if (texto.includes(t)) deLasCorridasLocales.add(`${relativa} trae ${t}, que es de una corrida local`);
    if (conLlave !== "prueba" && ext !== ".map") for (const t of TEXTOS_SOLO_DEL_ARMADO_LOCAL) if (texto.includes(t)) deLasCorridasLocales.add(`${relativa} trae ${t}, que solo puede ejecutar el armado local de la llave`);
  }
  hallado.filas = [...filas.keys()].sort();

  for (const m of [...deLasCorridasLocales].slice(0, 10)) problemas.push(m);
  if (!conLlave && existsSync(join(dir, "costos.html"))) problemas.push("sin la llave: la carpeta trae costos.html, que cuenta un camino que todavía no se puede usar");
  if (!presente) {
    if (archivosDeLaPrueba > 0) problemas.push("la carpeta trae la carpeta prueba/");
    for (const m of [...marcasHalladas].slice(0, 10)) problemas.push(m);
    if (!conLlave) for (const m of [...modulosDeLaLlave].slice(0, 5)) problemas.push(`sin la llave: ${m}`);
    if (conLlave && !hallado.llave) problemas.push("con la llave, ningún trozo del módulo trae el código de la cuenta: la revisión no tiene qué revisar");
    if (conLlave) {
      const { propia, ajena } = FILAS_DE_LA_LLAVE[conLlave];
      if (filas.has(ajena)) problemas.push(`con la llave ${conLlave}, ${filas.get(ajena)} nombra ${ajena}, la fila de la otra red`);
      if (!filas.has(propia)) problemas.push(`con la llave ${conLlave}, ningún mapa nombra ${propia}: falta la fila de la red del armado`);
    }
  } else {
    if (!hallado.pagina) problemas.push("falta prueba/llave/index.html: la revisión no tiene qué revisar");
    if (!hallado.kit) problemas.push("ningún mapa de fuentes nombra al kit: las marcas no coinciden con la forma del almacén");
    if (!hallado.sdk16) problemas.push("ningún mapa de fuentes nombra al SDK 16 del kit: las marcas no coinciden con la forma del almacén");
    if (!hallado.textos.includes("c514d35ea67e")) problemas.push("ningún archivo trae el código de la cuenta de la prueba");
  }
  return { ok: problemas.length === 0, problemas, hallado };
}
