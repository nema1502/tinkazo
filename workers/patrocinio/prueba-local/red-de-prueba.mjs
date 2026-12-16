/**
 * La política común de las salidas de la preparación (`preparar-testnet.mjs`) y del previo (`previo.mjs`): a la red de
 * prueba y a nada más, pedido por pedido.
 *
 *  - Antes de cada pedido, el destino se compara con la lista de anfitriones de la red de prueba (`ANFITRIONES_DE_PRUEBA`,
 *    por origen exacto: esquema, anfitrión y puerto). Con otro destino, o con usuario o clave en la dirección, el pedido no
 *    sale y se lanza.
 *  - Ninguna redirección se sigue: el pedido sale con `redirect: "manual"`, y cualquier respuesta 3xx es un error. Una 307 del
 *    Horizon de la red de prueba hacia el de la red principal no llega a emitir el segundo pedido.
 *  - Cada pedido tiene su tope de tiempo si quien llama no trae el suyo.
 *
 * `fetchDePrueba` es la forma explícita (la usan por defecto `testnet-llave.mjs` y el previo). `instalarFetchDePrueba` la
 * pone en `globalThis.fetch` para todo el proceso: así pasan por ella también los pedidos del SDK de Stellar (`rpc.Server`
 * llama al `fetch` global en cada pedido). La instala `preparar-testnet.mjs`, que no habla con nada más. El corredor no la
 * instala en sí (habla con el portero local por su cuenta), pero la carga con `--import` en cada programa que levanta
 * (`precarga-red.mjs`): ahí, además de la red de prueba, se permite el portero local de esa corrida (`locales`, solo
 * 127.0.0.1 o localhost con su puerto) y otros orígenes exactos que se nombren (`extra`, solo https).
 *
 * `testnet.mjs` no cambia (lo importa `probar.mjs` de hoy, y una prueba fija su huella): el grifo con tope y con esta
 * política es `conGrifo` de acá, y `probar.mjs` la recibe por la precarga.
 */
import { FRASE, GRIFO, HORIZON, RPC_URL } from "../testnet.mjs";

/** Los únicos orígenes a los que salen la preparación y el previo: el RPC, el Horizon y el grifo de la red de prueba. */
export const ANFITRIONES_DE_PRUEBA = Object.freeze([new URL(RPC_URL).origin, new URL(HORIZON).origin, new URL(GRIFO).origin]);

/** El tope de un pedido que no trae el suyo. */
export const TOPE_MS = 20_000;
/** El tope holgado: el del portero local y el de los programas que no son nuestros (`probar.mjs` de hoy esperaba sin tope). */
export const TOPE_HOLGADO_MS = 120_000;

/** La dirección de un pedido de `fetch`: texto, URL o Request. null si no se puede leer. */
function direccionDe(entrada) {
  try {
    if (typeof entrada === "string") return new URL(entrada);
    if (entrada instanceof URL) return new URL(entrada.href);
    if (entrada && typeof entrada.url === "string") return new URL(entrada.url);
  } catch {
    /* una dirección que no se puede leer */
  }
  return null;
}

/** Lanza si `entrada` no va a la red de prueba ni a uno de los orígenes `permitidos`. Devuelve la URL. */
export function exigirRedDePrueba(entrada, permitidos = []) {
  const u = direccionDe(entrada);
  if (!u) throw new Error("salida a la red de prueba: una dirección que no se puede leer");
  if (u.username || u.password) throw new Error(`salida a la red de prueba: ${u.origin} con usuario o clave en la dirección`);
  if (!ANFITRIONES_DE_PRUEBA.includes(u.origin) && !permitidos.includes(u.origin)) throw new Error(`salida a la red de prueba: ${u.origin} no es de la red de prueba, y el pedido no sale`);
  return u;
}

/** Un origen exacto y válido de la forma pedida, o lanza: `local` es http en 127.0.0.1 o localhost con puerto; `extra`, https. */
function origenExacto(x, que) {
  let u;
  try {
    u = new URL(x);
  } catch {
    throw new Error(`salida a la red de prueba: ${que} ${JSON.stringify(String(x))} no es una dirección`);
  }
  const bien = que === "local" ? u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname) && u.port !== "" : u.protocol === "https:";
  if (!bien || u.username || u.password || u.origin !== String(x).replace(/\/$/, "")) throw new Error(`salida a la red de prueba: ${que} ${JSON.stringify(String(x))} no es un origen permitido`);
  return u.origin;
}

/**
 * Un `fetch` con la política: valida el destino (la red de prueba, más los `locales` y los `extra` que se le pasen, por
 * origen exacto), sale con `redirect: "manual"` por `deVerdad` y lanza con cualquier 3xx (o una redirección opaca), sin
 * seguirla. Un pedido que no trae su propia señal lleva `topeMs`, y uno al portero local `topeLocalMs` (holgado: sus pedidos
 * pueden esperar a la red de prueba).
 */
export function crearFetchDePrueba(deVerdad, { locales = [], extra = [], topeMs = TOPE_MS, topeLocalMs = TOPE_HOLGADO_MS } = {}) {
  const deLaMaquina = locales.map((x) => origenExacto(x, "local"));
  const permitidos = [...deLaMaquina, ...extra.map((x) => origenExacto(x, "extra"))];
  return async (entrada, init = {}) => {
    const u = exigirRedDePrueba(entrada, permitidos);
    const signal = init?.signal ?? AbortSignal.timeout(deLaMaquina.includes(u.origin) ? topeLocalMs : topeMs);
    const r = await deVerdad(entrada, { ...init, redirect: "manual", signal });
    if (r.type === "opaqueredirect" || (r.status >= 300 && r.status <= 399)) {
      try {
        await r.body?.cancel();
      } catch {
        /* el cuerpo de una redirección no importa */
      }
      let hacia = "(sin destino)";
      try {
        hacia = new URL(r.headers.get("Location") ?? "", u.href).origin;
      } catch {
        /* un destino que no se puede leer */
      }
      throw new Error(`salida a la red de prueba: ${u.origin} contestó ${r.status || "una redirección"} hacia ${hacia}, y no se sigue`);
    }
    return r;
  };
}

/** El `fetch` de este proceso antes de instalar nada: el que sale de verdad. */
const fetchOriginal = globalThis.fetch;
/** El `fetch` con la política que está puesto en `globalThis`, o null, y sus topes y orígenes de más. */
let politicaInstalada = null;
let topes = null;

/** El `fetch` con la política sobre el de verdad. */
export const fetchDePrueba = crearFetchDePrueba((...a) => fetchOriginal(...a));

/**
 * Pone la política en `globalThis.fetch` para todo el proceso, también para el SDK. `deVerdad` es el que sale (el original si
 * no se dice: una prueba pasa uno de mentira), y `locales` y `extra` los orígenes que se permiten además de la red de prueba.
 * Devuelve cómo sacarla.
 */
export function instalarFetchDePrueba({ deVerdad = null, locales = [], extra = [], topeMs = TOPE_MS } = {}) {
  const anterior = globalThis.fetch;
  const propia = deVerdad || locales.length || extra.length || topeMs !== TOPE_MS;
  globalThis.fetch = propia ? crearFetchDePrueba(deVerdad ?? ((...a) => fetchOriginal(...a)), { locales, extra, topeMs }) : fetchDePrueba;
  politicaInstalada = globalThis.fetch;
  topes = { topeMs, topeLocalMs: TOPE_HOLGADO_MS, locales: [...locales], extra: [...extra] };
  return () => {
    globalThis.fetch = anterior;
    politicaInstalada = null;
    topes = null;
  };
}

/** Lo que tiene la política instalada: sus topes y los orígenes de más que permite. null si no hay una instalada. */
export function politicaDeEsteProceso() {
  return politicaInstalada && globalThis.fetch === politicaInstalada ? topes : null;
}

/** Lanza si la política no está en `globalThis.fetch`: lo que manda transacciones por el SDK no corre sin ella. */
export function exigirPoliticaInstalada() {
  if (!politicaInstalada || globalThis.fetch !== politicaInstalada) throw new Error("la política de salidas a la red de prueba no está instalada (instalarFetchDePrueba): no se manda nada por el SDK sin ella");
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Fondos del grifo de la red de prueba para `cuenta` (una G o un Keypair), con la política y un tope por intento: un grifo que
 * acepta la conexión y no contesta cuenta como un intento fallido más.
 */
export async function conGrifo(cuenta, { fetchFn = fetchDePrueba, intentos = 5, esperaMs = 2500, topeMs = TOPE_MS } = {}) {
  const g = typeof cuenta === "string" ? cuenta : cuenta.publicKey();
  let ultimo = "";
  for (let i = 0; i < intentos; i++) {
    try {
      const r = await fetchFn(`${GRIFO}/?addr=${g}`, { signal: AbortSignal.timeout(topeMs) });
      if (r.ok) return;
      ultimo = `contestó ${r.status}`;
    } catch (e) {
      ultimo = String(e?.name === "TimeoutError" ? `no contestó en ${Math.round(topeMs / 1000)} s` : (e?.message ?? e));
    }
    if (i < intentos - 1) await dormir(esperaMs);
  }
  throw new Error(`el grifo de la red de prueba no fondeó ${g.slice(0, 6)} (${ultimo})`);
}

export { FRASE, GRIFO, HORIZON, RPC_URL };
