/**
 * Las piezas de scripts/check-banderas.mjs, sin red ni archivos para poder probarlas.
 *
 * El sitio se construye con variables VITE_ y publica sus banderas en banderas.json. Acá
 * viven cinco cosas: armar y leer ese archivo, leer la tabla de docs/operacion.md, sacar
 * de un texto de código ya empaquetado las variables que quedaron escritas (la lectura de
 * respaldo, para un sitio construido antes de que existiera el archivo), comparar la tabla
 * con lo que trae el sitio, y bajar el sitio con reintentos y un tope de tiempo (la red
 * entra por parámetro, para probarlo sin ella).
 *
 * Regla de oro: el informe de la comparación nunca escribe el valor de una variable
 * reservada (la lista fija de RESERVADAS: montos, cuentas y llaves), diga lo que diga
 * su fila, ni el de una que la tabla no nombra. De las demás, solo escribe el valor
 * del sitio si es uno de los conocidos de VALORES_QUE_SE_ESCRIBEN y, si no, dice
 * que tiene otro valor.
 */

/** El encabezado de la sección de docs/operacion.md que lee la comprobación. */
export const TITULO_SECCION = "Las banderas del sitio y su estado en producción";

/** Lo que dice la columna En producción cuando la variable no está escrita en el sitio. */
export const SIN_DEFINIR = "sin definir";

/** Lo que dice la columna En producción de una variable reservada: solo se comprueba que exista. */
export const DEFINIDA = "definida";

/**
 * Las variables cuyo valor es un monto, una cuenta, una dirección o una llave pública. La tabla de
 * operacion.md dice de ellas `definida` (o `sin definir` si el sitio no la trae) y la comprobación
 * solo mira que existan: su valor nunca se escribe, ni siquiera si fuera un `0` o un `1`.
 * La lista es fija a propósito: no depende de lo que escriba la tabla. Una variable nueva que
 * guarde algo así se suma acá en el mismo cambio. Las banderas de verdad (un 0, un 1, un modo o
 * una red) no van.
 */
export const RESERVADAS = new Set([
  "VITE_COMISION_CUENTA",
  // Las dos del cobro de antes: el sitio ya no las lee y siguen definidas hasta terminar el cambio (docs/operacion.md).
  "VITE_COMISION_MINIMO",
  "VITE_COMISION_PB",
  "VITE_COSTO_PREMIO",
  "VITE_CUENTA_PLANES",
  "VITE_CUENTA_URL",
  "VITE_ENLACES",
  "VITE_EVENTO_EMPRESA_BS",
  "VITE_EVENTO_EMPRESA_PRECIO",
  "VITE_PAGOS_ACTIVO",
  "VITE_PAGOS_CUENTAS",
  "VITE_PATROCINIO_URL",
  "VITE_PATROCINIO_URL_MAINNET",
  "VITE_PATROCINIO_URL_TESTNET",
  "VITE_PLAN_EMPRESA",
  "VITE_POLLAR_PUBLISHABLE_KEY",
  "VITE_POLLAR_PUBLISHABLE_KEY_MAINNET",
  "VITE_POLLAR_PUBLISHABLE_KEY_TESTNET",
  "VITE_PRECIOS",
  "VITE_PREMIO_COSTO",
  "VITE_PREMIO_MINIMO",
  "VITE_RAMPA_CUENTAS",
  "VITE_RAMPA_MINIMO",
  "VITE_RETIRO_COSTO",
  "VITE_RETIRO_COSTO_ANTES",
  "VITE_RETIRO_CUENTA",
  "VITE_V3_CONTRATO",
  "VITE_V3_RPC",
  "VITE_WHATSAPP_EVENTOS",
]);

/** Los únicos valores del sitio que un informe puede escribir en un desajuste de una bandera común. */
const VALORES_QUE_SE_ESCRIBEN = new Set(["", "0", "1", "true", "false", "mainnet", "testnet", "premios", "sintetizada"]);

/**
 * Las variables no reservadas cuyo valor es un número público (se lee en las páginas) y entonces también se puede escribir.
 * Es la única forma de que la tabla diga `5` de `VITE_GRATIS_MES_SORTEOS` y la lectura de banderas.json lo pueda comprobar.
 */
const NUMEROS_PUBLICOS = new Map([
  ["VITE_GRATIS_MES_SORTEOS", /^(?:[1-9]|10)$/],
  ["VITE_EVENTO_EMPRESA_PERSONAS", /^\d{1,4}$/],
]);

/** Las variables que pone el sistema de publicación: no son banderas y no se leen ni se muestran. */
export const esDelSistema = (nombre) => nombre.startsWith("VITE_VERCEL_");

/** ¿Un informe o banderas.json pueden escribir este valor? Nunca el de una reservada. */
export function sePuedeEscribir(variable, valor) {
  if (RESERVADAS.has(variable)) return false;
  if (VALORES_QUE_SE_ESCRIBEN.has(valor)) return true;
  const numero = NUMEROS_PUBLICOS.get(variable);
  return numero !== undefined && numero.test(valor);
}

/**
 * El contenido de banderas.json, que el armado publica junto al sitio para que la vigilancia lea las banderas sin
 * depender del código empaquetado. `entorno` es el de ese armado. Trae cada variable `VITE_` menos las del sistema de
 * publicación, con las claves ordenadas (dos armados con el mismo entorno dan el mismo archivo). El valor va escrito solo
 * si `sePuedeEscribir`. Si no, y la variable no está vacía, va `definida`: un monto, una cuenta o una llave nunca se escriben.
 */
export function banderasDelArmado(entorno) {
  const salida = {};
  for (const nombre of Object.keys(entorno).sort()) {
    if (!nombre.startsWith("VITE_") || esDelSistema(nombre)) continue;
    const valor = String(entorno[nombre] ?? "");
    salida[nombre] = valor === "" ? "" : sePuedeEscribir(nombre, valor) ? valor : DEFINIDA;
  }
  return salida;
}

/** Cómo se llama el archivo que el armado deja junto al sitio con sus banderas. */
export const ARCHIVO_DE_BANDERAS = "banderas.json";

/**
 * Lee el texto de banderas.json. Devuelve `{ variables, nombresDeMas }` o `{ motivo }`. `variables` es un Map nombre a
 * valor, igual al de `sacarVariables`, sin las del sistema de publicación. `nombresDeMas` lista, solo por su nombre, las
 * variables con un valor que el armado de hoy no escribiría (el archivo pudo salir de un armado con otras listas, o estar
 * filtrando algo): el archivo no se descarta por eso, sus variables sirven igual para comparar con la tabla, y quien lo
 * lee avisa aparte. `motivo` dice, sin mostrar contenido, por qué el texto no sirve.
 */
export function leerArchivoDeBanderas(texto) {
  let datos;
  try {
    datos = JSON.parse(String(texto));
  } catch {
    return { motivo: "no es JSON" };
  }
  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) {
    return { motivo: "no es un objeto con variables" };
  }
  const variables = new Map();
  const nombresDeMas = [];
  for (const [nombre, valor] of Object.entries(datos)) {
    if (!/^VITE_\w+$/.test(nombre)) return { motivo: "trae una clave que no es una variable VITE_" };
    if (typeof valor !== "string") return { motivo: `el valor de ${nombre} no es un texto` };
    if (esDelSistema(nombre)) continue;
    if (valor !== "" && valor !== DEFINIDA && !sePuedeEscribir(nombre, valor)) nombresDeMas.push(nombre);
    variables.set(nombre, valor);
  }
  return { variables, nombresDeMas };
}

const limpiarCelda = (c) => c.trim().replace(/^`+|`+$/g, "").trim();

/**
 * La sección de banderas de operacion.md: sus filas y la frase de la lectura.
 * Devuelve `{ encontrada, lectura, filas, problemas }`. Cada fila trae
 * `variable`, `sinLaVariable` y `produccion` (un valor escrito, `definida` o `sin definir`).
 */
export function leerTabla(markdown) {
  const lineas = String(markdown).split(/\r?\n/);
  const inicio = lineas.findIndex((l) => l.trim() === `## ${TITULO_SECCION}`);
  const problemas = [];
  if (inicio < 0) {
    return { encontrada: false, lectura: null, filas: [], problemas: [`falta la sección "${TITULO_SECCION}"`] };
  }
  let fin = lineas.length;
  for (let i = inicio + 1; i < lineas.length; i++) {
    if (/^#{1,2} /.test(lineas[i])) {
      fin = i;
      break;
    }
  }
  const cuerpo = lineas.slice(inicio + 1, fin);
  const texto = cuerpo.join("\n");
  const m = /Leído del sitio publicado el (\d{1,2} de [a-záéíóú]+ de \d{4})/.exec(texto);
  const lectura = m ? m[1] : null;
  if (!lectura) problemas.push("la sección no dice 'Leído del sitio publicado el <fecha>'");

  const filas = [];
  const vistas = new Set();
  let enTabla = false;
  for (const linea of cuerpo) {
    if (!linea.trim().startsWith("|")) {
      enTabla = false;
      continue;
    }
    const celdas = linea.trim().replace(/^\|/, "").replace(/\|$/, "").split("|");
    if (!enTabla) {
      // La primera fila de la tabla es el encabezado y la segunda su raya.
      enTabla = true;
      continue;
    }
    if (celdas.every((c) => /^[\s:-]*$/.test(c))) continue;
    if (celdas.length < 3) {
      problemas.push(`fila con menos de tres columnas: ${linea.trim().slice(0, 60)}`);
      continue;
    }
    const variable = limpiarCelda(celdas[0]);
    const sinLaVariable = celdas[1].trim();
    const produccion = limpiarCelda(celdas[2]);
    if (!/^VITE_[A-Z0-9_]+$/.test(variable)) {
      problemas.push(`la primera columna no es una variable VITE_: ${variable.slice(0, 40)}`);
      continue;
    }
    if (vistas.has(variable)) {
      problemas.push(`${variable} está dos veces en la tabla`);
      continue;
    }
    vistas.add(variable);
    if (!produccion) {
      problemas.push(`${variable} no dice qué hay en producción`);
      continue;
    }
    filas.push({ variable, sinLaVariable, produccion });
  }
  if (!filas.length) problemas.push("la tabla no tiene filas");
  return { encontrada: true, lectura, filas, problemas };
}

/** Lee un literal de JavaScript ya empaquetado desde la posición i. Devuelve `{ valor, fin }` o null. */
function leerLiteral(t, i) {
  const c = t[i];
  if (c === "`" || c === "'" || c === '"') {
    let valor = "";
    let j = i + 1;
    while (j < t.length) {
      const d = t[j];
      if (d === "\\") {
        const s = t[j + 1];
        const mapa = { n: "\n", t: "\t", r: "\r" };
        valor += mapa[s] ?? s;
        j += 2;
        continue;
      }
      if (d === c) return { valor, fin: j + 1 };
      // Una plantilla con expresión no es un valor fijo: no se sabe leer.
      if (c === "`" && d === "$" && t[j + 1] === "{") return null;
      valor += d;
      j++;
    }
    return null;
  }
  const resto = t.slice(i, i + 40);
  let m;
  if ((m = /^!0(?![\w$])/.exec(resto))) return { valor: true, fin: i + m[0].length };
  if ((m = /^!1(?![\w$])/.exec(resto))) return { valor: false, fin: i + m[0].length };
  if ((m = /^void 0(?![\w$])/.exec(resto)) || (m = /^undefined(?![\w$])/.exec(resto))) return { valor: undefined, fin: i + m[0].length };
  if ((m = /^null(?![\w$])/.exec(resto))) return { valor: null, fin: i + m[0].length };
  if ((m = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?(?![\w$])/i.exec(resto))) return { valor: Number(m[0]), fin: i + m[0].length };
  return null;
}

/** Lee una clave (sin comillas o con ellas) desde la posición i. */
function leerClave(t, i) {
  const c = t[i];
  if (c === "'" || c === '"' || c === "`") {
    const l = leerLiteral(t, i);
    return l && typeof l.valor === "string" ? { clave: l.valor, fin: l.fin } : null;
  }
  const m = /^[A-Za-z_$][\w$]*/.exec(t.slice(i, i + 80));
  return m ? { clave: m[0], fin: i + m[0].length } : null;
}

/**
 * Las variables de un objeto `{BASE_URL:..., MODE:..., VITE_X:...}` que el empaquetador
 * deja en el código. Se lee en secuencia, clave por clave, porque el valor de alguna
 * (el mensaje del commit, una configuración con llaves adentro) es texto libre.
 * Devuelve un Map nombre a valor, sin las del sistema, o null si no hay objeto.
 * `error` dice, sin mostrar contenido, por qué no se pudo leer un objeto que empezaba bien.
 */
export function sacarVariables(codigo) {
  const texto = String(codigo);
  const reInicio = /\{(["'`]?)BASE_URL\1:/g;
  let hallado = null;
  let m;
  while ((m = reInicio.exec(texto))) {
    const vars = new Map();
    let i = m.index + 1;
    let ok = false;
    for (;;) {
      const k = leerClave(texto, i);
      if (!k || texto[k.fin] !== ":") break;
      const v = leerLiteral(texto, k.fin + 1);
      if (!v) break;
      if (k.clave.startsWith("VITE_") && !esDelSistema(k.clave)) vars.set(k.clave, v.valor);
      i = v.fin;
      if (texto[i] === ",") {
        i++;
        continue;
      }
      if (texto[i] === "}") ok = true;
      break;
    }
    if (ok) {
      hallado = vars;
      break;
    }
  }
  return hallado;
}

/** Los archivos de código que nombra la portada: el script de entrada y los modulepreload. */
export function archivosDeLaPortada(html) {
  const salida = new Set();
  const reTag = /<(script|link)\b[^>]*>/gi;
  let m;
  while ((m = reTag.exec(String(html)))) {
    const tag = m[0];
    const esScript = /^<script/i.test(tag) && /\btype\s*=\s*["']module["']/i.test(tag);
    const esPre = /^<link/i.test(tag) && /\brel\s*=\s*["']modulepreload["']/i.test(tag);
    if (!esScript && !esPre) continue;
    const ref = /\b(?:src|href)\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (ref && /\.m?js(?:\?|$)/.test(ref[1])) salida.add(ref[1]);
  }
  return [...salida];
}

/** Los archivos .js que un código empaquetado nombra con ruta relativa a su carpeta (./x.js). */
export function referenciasRelativas(codigo) {
  const salida = new Set();
  const re = /["'`]\.\/([\w.-]+\.js)["'`]/g;
  let m;
  while ((m = re.exec(String(codigo)))) salida.add(m[1]);
  return [...salida];
}

/** Cuánto puede tardar en total la lectura del sitio: pasado esto el guion falla con su propio mensaje. */
export const TOPE_TOTAL_MS = 90_000;
/** Cuánto se espera a un solo archivo en cada intento. */
export const TIEMPO_POR_INTENTO_MS = 15_000;
/** Cuántas veces más se pide un archivo que no bajó, antes de darlo por caído. */
export const REINTENTOS = 2;
/** La espera corta entre un intento y el siguiente. */
export const ESPERA_ENTRE_INTENTOS_MS = 1_500;
/** Cuántos archivos se bajan a la vez. */
export const SIMULTANEOS = 6;

const dormirDeVerdad = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** El error de una lectura que se quedó sin el tiempo total: el guion lo cuenta aparte de un corte del sitio. */
export class SinTiempo extends Error {
  constructor(mensaje = "se acabó el tiempo total de la lectura") {
    super(mensaje);
    this.name = "SinTiempo";
    this.sinTiempo = true;
  }
}

/**
 * Baja un texto con reintentos: una respuesta que no es 2xx, un corte de red o un archivo que no termina
 * de llegar se piden de nuevo (`reintentos` veces más, con una espera corta) antes de dar el archivo por caído.
 * `limite` es la hora (en milisegundos, la de `ahora()`) en que se acaba el tiempo total: ningún intento ni
 * ninguna espera pasan de ahí, y si ya pasó se lanza `SinTiempo`. Una respuesta cuyo código está en `sinReintentarEn`
 * (por ejemplo 404, de un archivo que el sitio todavía no trae) se da por definitiva: no se reintenta, no gasta
 * espera, y el error lleva ese código en `estado`. El mensaje del error dice solo cuántos
 * intentos se hicieron y qué respondió el sitio: nunca el contenido de lo que se bajó. Todo lo de afuera
 * (`fetchFn`, `ahora`, `dormir`) se puede reemplazar para probarlo sin red.
 */
export async function bajarConReintentos(url, opciones = {}) {
  const {
    fetchFn = fetch,
    reintentos = REINTENTOS,
    esperaMs = ESPERA_ENTRE_INTENTOS_MS,
    tiempoMs = TIEMPO_POR_INTENTO_MS,
    limite = Infinity,
    ahora = Date.now,
    dormir = dormirDeVerdad,
    sinReintentarEn = [],
  } = opciones;
  let motivo = "sin respuesta";
  let intentos = 0;
  /** El código de una respuesta que no se reintenta (`sinReintentarEn`): un archivo que no existe no aparece pidiéndolo otra vez. */
  let definitivo = 0;
  for (let n = 0; n <= reintentos; n++) {
    if (n > 0) {
      const espera = Math.min(esperaMs, limite - ahora());
      if (espera <= 0) throw new SinTiempo();
      await dormir(espera);
    }
    const restante = limite - ahora();
    if (restante <= 0) throw new SinTiempo();
    intentos++;
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(Math.max(1, Math.min(tiempoMs, restante))), headers: { "user-agent": "check-banderas" } });
      if (res.ok) return await res.text();
      motivo = `el sitio contestó ${res.status}`;
      if (sinReintentarEn.includes(res.status)) definitivo = res.status;
    } catch (e) {
      motivo = e && (e.name === "TimeoutError" || e.name === "AbortError") ? "no terminó de bajar a tiempo" : "sin respuesta";
    }
    if (definitivo) break;
  }
  const error = new Error(`${motivo}, en ${intentos} ${intentos === 1 ? "intento" : "intentos"}`);
  if (definitivo) error.estado = definitivo;
  throw error;
}

/** Corre `trabajo` sobre cada elemento, con a lo sumo `cuantos` a la vez. Devuelve los resultados en el orden de la lista. */
async function enParalelo(lista, cuantos, trabajo) {
  const resultados = new Array(lista.length);
  let siguiente = 0;
  const obrero = async () => {
    while (siguiente < lista.length) {
      const i = siguiente++;
      resultados[i] = await trabajo(lista[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(cuantos, lista.length) }, obrero));
  return resultados;
}

/** La ruta de un archivo sin su dirección completa ni sus parámetros: es lo que se nombra en un informe. */
export function rutaCorta(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return String(url).slice(0, 80);
  }
}

/**
 * Pide primero banderas.json. Devuelve `{ variables, nombres }` si el sitio lo trae y sirve (`nombres` son las variables
 * con un valor de más, ver `leerArchivoDeBanderas`), o `{ estado, motivo, nombres }` con `estado` en `ausente` (el sitio
 * contestó 404: es un sitio construido antes de que existiera), `no-bajo` (no bajó por otro motivo) o `roto`. Un 404 no
 * se reintenta: `bajar` recibe `{ sinReintentarEn: [404] }`.
 */
async function pedirArchivoDeBanderas(base, bajar) {
  let texto;
  try {
    texto = await bajar(`${base}/${ARCHIVO_DE_BANDERAS}`, { sinReintentarEn: [404] });
  } catch (e) {
    if (e && e.estado === 404) return { estado: "ausente", motivo: "el sitio contestó 404", nombres: [] };
    return { estado: "no-bajo", motivo: e instanceof Error ? e.message : "sin respuesta", nombres: [] };
  }
  const r = leerArchivoDeBanderas(texto);
  if (r.variables) return { variables: r.variables, nombres: r.nombresDeMas };
  return { estado: "roto", motivo: r.motivo, nombres: [] };
}

/**
 * Lee las variables del sitio. Primero pide banderas.json (lo que el armado publica a propósito): si está y sirve, de
 * ahí salen las variables y no se baja ningún código. Si el sitio contesta 404 (uno armado antes de que existiera el
 * archivo), sigue como siempre: baja la portada y sus archivos de código y devuelve las copias del objeto de variables
 * que encuentra. Si el archivo no bajó por otro motivo o viene roto no se busca en el código, porque un sitio nuevo ya
 * no trae ese objeto: se devuelve la fuente `ninguna`, sin copias, y `archivo` dice por qué no se pudo leer. Nada se
 * saltea en silencio: `archivo` dice qué pasó con banderas.json y de dónde salieron los valores (`fuente`: `archivo`,
 * `codigo` o `ninguna`).
 * `bajar(url, opciones)` devuelve el texto de una dirección o lanza un error (el guion le pasa `bajarConReintentos`).
 * Se bajan varios a la vez y todos los que nombra la portada se miran. Solo si ninguno trae el objeto
 * se siguen los enlaces relativos que nombran, por rondas, hasta `maxArchivos`.
 *
 * Nada se saltea en silencio: cada archivo que no bajó queda en `noBajaron` con su ruta y su motivo, y
 * `sinTiempo` dice si la lectura paró porque venció `limite`. La portada que no baja lanza el error.
 * Devuelve `{ fuente, archivo, copias, archivos, noBajaron, sinTiempo }`, con `archivos` los de código que sí bajaron
 * (cero si las variables salieron de banderas.json) y `archivo` igual a `{ estado, motivo, nombres }`, con `estado`
 * `leido` si se usó el archivo (y `nombres` las variables con un valor de más).
 */
export async function leerDelSitio({ base, bajar, maxArchivos = 250, simultaneos = SIMULTANEOS, limite = Infinity, ahora = Date.now }) {
  const delArchivo = await pedirArchivoDeBanderas(base, bajar);
  if (delArchivo.variables) {
    return {
      fuente: "archivo",
      archivo: { estado: "leido", motivo: "", nombres: delArchivo.nombres },
      copias: [delArchivo.variables],
      archivos: 0,
      noBajaron: [],
      sinTiempo: false,
    };
  }
  if (delArchivo.estado !== "ausente") {
    return { fuente: "ninguna", archivo: delArchivo, copias: [], archivos: 0, noBajaron: [], sinTiempo: false };
  }
  const html = await bajar(`${base}/`);
  let ronda = archivosDeLaPortada(html).map((ref) => new URL(ref, `${base}/`).href);
  if (!ronda.length) throw new Error("la portada no nombra ningún archivo de código");
  const vistos = new Set();
  const copias = [];
  const noBajaron = [];
  let archivos = 0;
  let sinTiempo = false;
  while (ronda.length && vistos.size < maxArchivos && !sinTiempo) {
    const lote = [];
    for (const url of ronda) {
      if (vistos.has(url) || vistos.size >= maxArchivos) continue;
      vistos.add(url);
      lote.push(url);
    }
    const hechos = await enParalelo(lote, simultaneos, async (url) => {
      if (ahora() >= limite) return { url, motivo: "no hubo tiempo para pedirlo", tope: true };
      try {
        return { url, codigo: await bajar(url) };
      } catch (e) {
        return { url, motivo: e instanceof Error ? e.message : "sin respuesta", tope: Boolean(e && e.sinTiempo) };
      }
    });
    const siguientes = [];
    for (const h of hechos) {
      if (h.motivo !== undefined) {
        noBajaron.push({ ruta: rutaCorta(h.url), motivo: h.motivo });
        if (h.tope) sinTiempo = true;
        continue;
      }
      archivos++;
      const v = sacarVariables(h.codigo);
      if (v) copias.push(v);
      else for (const rel of referenciasRelativas(h.codigo)) siguientes.push(new URL(rel, h.url).href);
    }
    ronda = copias.length ? [] : siguientes;
  }
  return { fuente: "codigo", archivo: delArchivo, copias, archivos, noBajaron, sinTiempo };
}

/** Los archivos que no bajaron, dichos en una frase: hasta cinco nombres y cuántos más. Vacía si todos bajaron. */
export function describirNoBajaron(noBajaron, nombres = 5) {
  if (!noBajaron.length) return "";
  const lista = noBajaron.slice(0, nombres).map((f) => f.ruta).join(", ");
  const mas = noBajaron.length > nombres ? ` y ${noBajaron.length - nombres} más` : "";
  const cuantos = noBajaron.length === 1 ? "no bajó 1 archivo de código" : `no bajaron ${noBajaron.length} archivos de código`;
  return `${cuantos} (${lista}${mas}), último motivo: ${noBajaron[noBajaron.length - 1].motivo}`;
}

/**
 * Lo que dice la comprobación cuando banderas.json contestó 404 y el código del sitio tampoco trae el objeto de variables.
 * Primero apunta a la publicación (el armado deja banderas.json, y un sitio nuevo debe traerlo) y después a lo otro que
 * puede pasar: un corte de los archivos o un empaquetado que cambió en un sitio viejo.
 */
export function explicarSinVariables(mirados, cortes) {
  const primero =
    `${ARCHIVO_DE_BANDERAS} contestó 404 y el código tampoco trae el objeto de variables: ` +
    `primero hay que revisar que la publicación haya dejado ${ARCHIVO_DE_BANDERAS} (lo deja el armado)`;
  const despues = cortes
    ? `Ojo, ${cortes}: puede ser un corte y no un cambio del empaquetado`
    : "Si el sitio es de antes de ese archivo, puede haber cambiado el empaquetado y habría que enseñarle a esta comprobación dónde mirar";
  return `no se encontró en ${mirados} archivos. ${primero}. ${despues}`;
}

const valorTexto = (v) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v)).slice(0, 40);

/** Cómo se nombra, en un informe, el valor que trae el sitio: nunca el de una reservada ni uno desconocido. */
function mostrar(variable, valor) {
  if (valor === "") return "vacía";
  return sePuedeEscribir(variable, valor) ? valor : "otro valor";
}

/**
 * Compara la tabla con lo que el sitio tiene escrito. `variables` es un Map de
 * `sacarVariables`. Devuelve `{ filas, fallas }`: una entrada por fila con su estado
 * efectivo, y un mensaje por cada diferencia. Nunca escribe un valor reservado.
 */
export function comparar(tabla, variables) {
  const fallas = [];
  const filas = [];
  const nombradas = new Set(tabla.map((f) => f.variable));
  for (const f of tabla) {
    const escrita = variables.has(f.variable);
    const valor = escrita ? valorTexto(variables.get(f.variable)) : "";
    const reservada = RESERVADAS.has(f.variable);
    let ok = true;
    let estado;
    if (f.produccion === SIN_DEFINIR) {
      const prendida = /^(pistas )?prendidas?\b/i.test(f.sinLaVariable);
      // Una variable que el sitio trae vacía se dice vacía: no es la que la fila dice sin definir, pero tampoco trae un valor.
      const comoLaTrae = valor === "" ? "vacía" : "definida";
      const ausente = prendida ? `sin definir, así que está prendida por defecto (${f.sinLaVariable})` : `sin definir, ${f.sinLaVariable}`;
      estado = escrita ? `${comoLaTrae} en el sitio` : ausente;
      if (escrita) {
        ok = false;
        fallas.push(`${f.variable}: la tabla dice '${SIN_DEFINIR}' y el sitio la trae ${comoLaTrae}`);
      }
    } else if (f.produccion === DEFINIDA || reservada) {
      estado = escrita && valor !== "" ? "definida" : escrita ? "vacía" : "sin definir";
      if (!escrita || valor === "") {
        ok = false;
        fallas.push(`${f.variable}: la tabla dice '${DEFINIDA}' y el sitio la trae ${escrita ? "vacía" : "sin definir"}`);
      } else if (f.produccion !== DEFINIDA) {
        // Una reservada con un valor escrito en la tabla: se rechaza la fila sin comparar ni mostrar ningún valor.
        ok = false;
        fallas.push(`${f.variable}: es una variable reservada y su fila debe decir '${DEFINIDA}', no un valor`);
      }
    } else {
      estado = escrita ? `vale ${mostrar(f.variable, valor)}` : "sin definir";
      if (!escrita) {
        ok = false;
        fallas.push(`${f.variable}: la tabla dice que vale ${f.produccion} y el sitio no la trae`);
      } else if (valor !== f.produccion) {
        ok = false;
        fallas.push(`${f.variable}: la tabla dice que vale ${f.produccion} y el sitio trae ${mostrar(f.variable, valor)}`);
      }
    }
    filas.push({ variable: f.variable, ok, estado });
  }
  for (const [nombre, v] of variables) {
    if (esDelSistema(nombre) || nombradas.has(nombre)) continue;
    fallas.push(`${nombre}: el sitio la trae ${valorTexto(v) === "" ? "vacía" : "definida"} y la tabla no la nombra`);
  }
  return { filas, fallas };
}

/**
 * Lo que falta en el repositorio para que la fila VITE_LLAVE en `1` sea cierta: el desplegador de la red principal en
 * `src/llave/fila-principal.ts`. Sin él el sitio lleva el módulo y no se lo ofrece a nadie. `filaPrincipal` es el texto de ese
 * archivo, o `null` si no se pudo leer, y entonces lo dice así. El archivo del portero no se mira: ahí la llave va apagada a propósito y la prende en el Worker su herramienta de
 * despliegue. Que el portero la tenga prendida se pregunta en vivo (`pedirLlaveDelPortero`). Con la fila en otro valor, nada.
 */
export function faltaParaLaLlave(filas, filaPrincipal) {
  if (filas.find((f) => f.variable === "VITE_LLAVE")?.produccion !== "1") return [];
  // Un archivo que no se pudo leer (por ejemplo, porque no se bajó con el repositorio) no es un desplegador que falta.
  if (filaPrincipal === null || filaPrincipal === undefined) return ["leer el desplegador: no se pudo leer src/llave/fila-principal.ts"];
  if (/^\s*desplegador:\s*"G[A-Z2-7]{55}"/m.test(filaPrincipal)) return [];
  return ["el desplegador de la red principal en src/llave/fila-principal.ts"];
}

/** La ruta del portero de la red principal que dice si la llave está prendida: sin sesión contesta 401, y con la llave apagada, 404. */
export const ESTADO_DE_LA_LLAVE = "https://pm.tinkazo.app/v1/llave/estado";
/** El origen desde el que se pregunta, el del sitio: el único que el portero acepta para la llave. */
export const ORIGEN_DE_LA_LLAVE = "https://tinkazo.app";

/**
 * Lee lo que contestó el portero a `GET /v1/llave/estado` sin sesión. `estado` es el código, o `null` si no contestó;
 * `detalle` es lo que se supo en ese caso. 401 es la llave prendida (la ruta existe y pide sesión), 404 es la llave apagada en
 * el portero, y cualquier otra cosa falla diciendo qué contestó. Devuelve `{ ok, motivo }`.
 */
export function leerLlaveDelPortero(estado, detalle = "") {
  if (estado === 401) return { ok: true, motivo: "" };
  if (estado === 404) return { ok: false, motivo: "la llave está apagada en el portero: GET /v1/llave/estado contestó 404" };
  if (typeof estado !== "number") return { ok: false, motivo: `el portero no contestó a GET /v1/llave/estado${detalle ? ` (${detalle})` : ""}` };
  return { ok: false, motivo: `el portero contestó ${estado} a GET /v1/llave/estado, y con la llave prendida contesta 401` };
}

/**
 * Pregunta al portero por la llave: solo `GET`, sin cuerpo ni sesión, con el origen del sitio. No crea ningún desafío ni escribe
 * nada. Lo que no contestó, o contestó 429 o 5xx, se pide de nuevo (`reintentos` veces más); otro código es definitivo. Devuelve
 * `{ estado, detalle }`, con `estado` en `null` si no hubo respuesta. Todo lo de afuera se puede reemplazar para probarlo sin red.
 */
export async function pedirLlaveDelPortero(opciones = {}) {
  const { fetchFn = fetch, reintentos = REINTENTOS, esperaMs = ESPERA_ENTRE_INTENTOS_MS, tiempoMs = TIEMPO_POR_INTENTO_MS, dormir = dormirDeVerdad } = opciones;
  let ultimo = null;
  let motivo = "sin respuesta";
  let intentos = 0;
  for (let n = 0; n <= reintentos; n++) {
    if (n > 0) await dormir(esperaMs);
    intentos++;
    try {
      const res = await fetchFn(ESTADO_DE_LA_LLAVE, {
        method: "GET",
        headers: { origin: ORIGEN_DE_LA_LLAVE, "user-agent": "check-banderas" },
        signal: AbortSignal.timeout(tiempoMs),
      });
      ultimo = res.status;
      // Un 429 es el portero frenando un rato: se pide de nuevo, como un 5xx.
      if (res.status < 500 && res.status !== 429) return { estado: res.status, detalle: "" };
    } catch (e) {
      ultimo = null;
      motivo = e && (e.name === "TimeoutError" || e.name === "AbortError") ? "no contestó a tiempo" : "sin respuesta";
    }
  }
  return { estado: ultimo, detalle: ultimo === null ? `${motivo}, en ${intentos} ${intentos === 1 ? "intento" : "intentos"}` : "" };
}
