/**
 * La guarda de salidas del portero local: a qué puede salir el Worker en la corrida de prueba y cómo se anota todo lo que
 * intenta. Lo usa `entrada.mjs` en cada `fetch` del Worker y del objeto, y `correr.mjs` al terminar. Sin red ni Cloudflare:
 * se prueba en Node (`salidas.test.mjs`).
 *
 * - `prueba`: la red de prueba, por origen exacto. Donde el anfitrión es compartido con la red principal (un proveedor que
 *   sirve las dos por ruta), además por ruta exacta. Es lo único que sale de verdad.
 * - `google`: la dirección de las llaves de Google. No sale: la contesta la imitación con las llaves de la corrida.
 * - `principal`: un servidor de la red principal o de producción que el portero conoce (los RPC y el Horizon de la red
 *   principal, el proveedor de cuentas, los porteros publicados) o cualquiera que diga mainnet o pubnet en su nombre. Se
 *   rechaza y hace fallar la corrida.
 * - `otra`: todo lo demás. Se rechaza y también hace fallar la corrida: en la corrida local no se espera ninguna otra salida.
 * - `redireccion`: una salida permitida que contestó con una redirección. La redirección no se sigue (el pedido sale con
 *   `redirect: "manual"`): se anota adónde mandaba y se rechaza. Si mandaba a la red principal, se anota como `principal`.
 *
 * Para la prueba de la llave, la guarda puede además retener las confirmaciones (`RetencionDeConfirmaciones`): la consulta de una
 * transacción a la red de prueba no sale y contesta 503, así una creación mandada queda en el aire hasta que el portero se
 * reinicia. Solo eso: nunca deja salir algo que sin ella no sale.
 *
 * Se anota el origen y la ruta, nunca la consulta ni el cuerpo. Lo anotado tiene un tope: pasado el tope, un destino nuevo de
 * la red de prueba ya no se guarda y la corrida falla por desborde, y uno rechazado se guarda igual (hasta un segundo tope,
 * después del cual también hay desborde). Así nunca queda una salida rechazada sin anotar con la corrida en verde.
 */

/** La red de prueba: lo único que el portero local alcanza de verdad. */
export const PERMITIDAS = Object.freeze([
  Object.freeze({ origen: "https://soroban-testnet.stellar.org" }),
  Object.freeze({ origen: "https://horizon-testnet.stellar.org" }),
  // El segundo RPC de la red de prueba que trae el portero por defecto: el anfitrión también sirve la red principal, así que
  // vale solo esta ruta.
  Object.freeze({ origen: "https://rpc.ankr.com", ruta: "/stellar_testnet_soroban" }),
]);

/** Las llaves públicas de Google: la imitación las sirve, nunca salen. */
export const LLAVES_DE_GOOGLE = "https://www.googleapis.com/oauth2/v3/certs";

/**
 * La red principal y lo de producción que nombra el código del portero (`config.ts`, `servidores.ts`,
 * `src/stellar/deployments.json`, el `wrangler.toml`). Una prueba exige que esta lista los cubra a todos.
 */
export const DE_LA_RED_PRINCIPAL = Object.freeze([
  Object.freeze({ origen: "https://mainnet.sorobanrpc.com" }),
  Object.freeze({ origen: "https://rpc.lightsail.network" }),
  Object.freeze({ origen: "https://horizon.stellar.org" }),
  Object.freeze({ origen: "https://rpc.ankr.com", ruta: "/stellar_soroban" }),
  Object.freeze({ origen: "https://server.api.pollar.xyz" }),
  Object.freeze({ origen: "https://pm.tinkazo.app" }),
  Object.freeze({ origen: "https://p.tinkazo.app" }),
  Object.freeze({ origen: "https://cuenta.tinkazo.app" }),
  Object.freeze({ origen: "https://s.tinkazo.app" }),
]);

const coincide = (u, regla) => u.origin === regla.origen && (regla.ruta === undefined || u.pathname === regla.ruta);

/** La URL de un pedido de `fetch`: texto, URL o Request. null si no se puede leer. */
export function urlDe(entrada) {
  try {
    if (typeof entrada === "string") return new URL(entrada);
    if (entrada instanceof URL) return new URL(entrada.href);
    if (entrada && typeof entrada.url === "string") return new URL(entrada.url);
  } catch {
    /* una dirección que no se puede leer */
  }
  return null;
}

/** Qué es una salida: `prueba`, `google`, `principal` u `otra`. */
export function clasificarSalida(entrada) {
  const u = urlDe(entrada);
  if (!u) return "otra";
  if (u.username || u.password) return "otra";
  if (PERMITIDAS.some((r) => coincide(u, r))) return "prueba";
  if (`${u.origin}${u.pathname}` === LLAVES_DE_GOOGLE) return "google";
  if (DE_LA_RED_PRINCIPAL.some((r) => coincide(u, r))) return "principal";
  if (/mainnet|pubnet/i.test(u.hostname) || /mainnet|pubnet/i.test(u.pathname)) return "principal";
  return "otra";
}

/** Lo que se anota de una salida: su clase y el origen con la ruta, sin la consulta. */
export function anotacion(entrada) {
  const u = urlDe(entrada);
  return { clase: clasificarSalida(entrada), destino: u ? `${u.origin}${u.pathname}` : "(ilegible)" };
}

/** Cuántos destinos distintos se guardan, y cuántos rechazados más allá de ese tope. */
export const MAX_DESTINOS = 5000;
export const MAX_RECHAZADOS_DE_MAS = 1000;

/**
 * Lo anotado de una corrida: un destino por clase, con cuántas veces se intentó. Pasado `MAX_DESTINOS`, un destino nuevo de
 * la red de prueba o de Google no se guarda y marca `desbordado`; uno rechazado (principal, otra o redirección) se guarda
 * igual, hasta `MAX_RECHAZADOS_DE_MAS` más, y después también marca `desbordado`. Nunca se pierde una salida sin que se note.
 */
export class RegistroDeSalidas {
  #anotadas = new Map();
  #desbordado = false;
  #sinGuardar = 0;
  #max;
  #maxRechazados;
  /**
   * Un nombre al azar de este arranque: si el Worker se recarga, el registro nace otra vez vacío y con otro nombre. Nace con
   * lo primero que se anota o se pide, no al crear el registro: la entrada lo crea al cargar el módulo, y ahí el Worker no
   * deja generar nada al azar (solo dentro de un pedido).
   */
  #arranque = null;

  constructor({ max = MAX_DESTINOS, maxRechazados = MAX_RECHAZADOS_DE_MAS } = {}) {
    this.#max = max;
    this.#maxRechazados = maxRechazados;
  }

  get arranque() {
    this.#arranque ??= crypto.randomUUID();
    return this.#arranque;
  }

  #guardar(a) {
    void this.arranque;
    const clave = `${a.clase} ${a.destino}`;
    const previa = this.#anotadas.get(clave);
    if (previa) {
      previa.veces += 1;
      return;
    }
    const rechazada = a.clase !== "prueba" && a.clase !== "google";
    const tope = rechazada ? this.#max + this.#maxRechazados : this.#max;
    if (this.#anotadas.size >= tope) {
      this.#desbordado = true;
      this.#sinGuardar += 1;
      return;
    }
    this.#anotadas.set(clave, { ...a, veces: 1 });
  }

  /** Anota una salida y devuelve su clase y su destino. */
  anotar(entrada) {
    const a = anotacion(entrada);
    this.#guardar(a);
    return a;
  }

  /** Anota una redirección que no se siguió: `principal` si mandaba a la red principal, `redireccion` si no. */
  anotarRedireccion(hacia) {
    const a = anotacion(hacia);
    const r = { clase: a.clase === "principal" ? "principal" : "redireccion", destino: a.destino };
    this.#guardar(r);
    return r;
  }

  resumen() {
    return { salidas: [...this.#anotadas.values()], desbordado: this.#desbordado, sinGuardar: this.#sinGuardar, arranque: this.arranque };
  }
}

const rechazo = (error, estado = 599) => new Response(JSON.stringify({ error }), { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });

/** Los RPC de la red de prueba: las salidas permitidas que hablan JSON-RPC (Horizon no tiene `getTransaction`). */
const RPC_DE_PRUEBA = PERMITIDAS.filter((r) => r.origen !== "https://horizon-testnet.stellar.org");

/**
 * Si un pedido es la consulta de una transacción a un RPC de la red de prueba: un POST con el cuerpo en texto JSON cuyo método es
 * `getTransaction`. Lo que no se puede leer en el momento (un `Request` con su cuerpo, un flujo, un texto que no es JSON) no lo es.
 */
export function esConsultaDeTransaccion(entrada, init) {
  const u = urlDe(entrada);
  if (!u || u.username || u.password || !RPC_DE_PRUEBA.some((r) => coincide(u, r))) return false;
  if (String(init?.method ?? "GET").toUpperCase() !== "POST" || typeof init?.body !== "string") return false;
  try {
    return JSON.parse(init.body)?.method === "getTransaction";
  } catch {
    return false;
  }
}

/**
 * La retención de las confirmaciones, para dejar a propósito una creación en el aire (la prueba de la llave la pone con
 * `POST /__prueba/retener`). Puesta, la consulta de una transacción a un RPC de la red de prueba no sale: la guarda la contesta
 * con 503, como un RPC caído, y la cuenta. Todo lo demás sale igual que sin ella, también el envío: la transacción entra a la
 * red de verdad y el portero no se entera mientras siga puesta. Vive en la memoria de este arranque, así que un portero que se
 * reinicia nace sin ella. Nunca deja salir algo que sin ella no sale: se mira después de la clase de la salida.
 */
export class RetencionDeConfirmaciones {
  #puesta = false;
  #retenidas = 0;

  /** La pone solo con `true`; cualquier otra cosa la saca. */
  poner(puesta) {
    this.#puesta = puesta === true;
  }

  /** Si este pedido no sale (y entonces lo cuenta): con la retención puesta y la consulta de una transacción. */
  retiene(entrada, init) {
    if (!this.#puesta || !esConsultaDeTransaccion(entrada, init)) return false;
    this.#retenidas += 1;
    return true;
  }

  resumen() {
    return { confirmaciones: this.#puesta, retenidas: this.#retenidas };
  }
}

/**
 * El `fetch` de la corrida local. Anota cada salida en `registro`; a la red de prueba sale por `deVerdad` con
 * `redirect: "manual"`, y si la respuesta es una redirección no la sigue: anota adónde mandaba y contesta 599. La dirección
 * de las llaves de Google la contesta `llavesDeGoogle()`. Todo lo demás, 599 sin salir. Con `retencion` puesta, la consulta de
 * una transacción a la red de prueba tampoco sale: 503 (`RetencionDeConfirmaciones`).
 */
export function crearFetchDeLaGuarda({ registro, deVerdad, llavesDeGoogle, retencion = null }) {
  return async (entrada, init) => {
    const a = registro.anotar(entrada);
    if (a.clase === "google") return llavesDeGoogle();
    if (a.clase !== "prueba") return rechazo("sin-salida-en-la-prueba");
    if (retencion?.retiene(entrada, init)) return rechazo("retenida-en-la-prueba", 503);
    const r = await deVerdad(entrada, { ...(init ?? {}), redirect: "manual" });
    if (r.status < 300 || r.status > 399) return r;
    let hacia = "(sin destino)";
    try {
      hacia = new URL(r.headers.get("Location") ?? "", urlDe(entrada)?.href).href;
    } catch {
      /* un destino que no se puede leer se anota como tal */
    }
    registro.anotarRedireccion(hacia);
    return rechazo("redireccion-en-la-prueba");
  };
}

/**
 * Lo anotado por la guarda del portero local en `base` (`GET /__prueba/salidas`), o null si no contestó 200, no se pudo leer
 * o no contestó en `topeMs`: un Worker que acepta la conexión y se cuelga no deja al corredor esperando para siempre.
 */
export async function leerSalidas(base, { fetchFn = fetch, topeMs = 10_000 } = {}) {
  try {
    const r = await fetchFn(`${base}/__prueba/salidas`, { signal: AbortSignal.timeout(topeMs) });
    return r.status === 200 ? await r.json() : null;
  } catch {
    return null;
  }
}

/**
 * El juicio del corredor sobre lo anotado, el `resumen()` del registro tal como lo devuelve `/__prueba/salidas`. Falla:
 *  - `formaMala`: si no es un objeto con la lista de salidas y `desbordado` verdadero o falso (un 404, un null, otra cosa);
 *  - `sinPrueba`: si no hay ninguna salida a la red de prueba, porque el corredor siempre lee el saldo por ahí al arrancar:
 *    un registro vacío es uno que se perdió (por ejemplo, el Worker se recargó);
 *  - `principal`: las que fueron a la red principal o a producción;
 *  - `rechazadas`: todas las que no eran de la red de prueba ni de las llaves de Google;
 *  - `desbordado`: si el registro se llenó y algo quedó sin anotar.
 */
export function juzgarSalidas(resumen) {
  const formaMala = !resumen || typeof resumen !== "object" || Array.isArray(resumen) || !Array.isArray(resumen.salidas) || typeof resumen.desbordado !== "boolean";
  const lista = formaMala ? [] : resumen.salidas;
  const desbordado = !formaMala && resumen.desbordado;
  const principal = lista.filter((s) => s?.clase === "principal").map((s) => s.destino);
  const rechazadas = lista.filter((s) => s?.clase !== "prueba" && s?.clase !== "google").map((s) => s?.destino);
  const sinPrueba = !formaMala && !lista.some((s) => s?.clase === "prueba");
  return {
    ok: !formaMala && !sinPrueba && principal.length === 0 && rechazadas.length === 0 && !desbordado,
    principal: [...new Set(principal)],
    rechazadas: [...new Set(rechazadas)],
    desbordado,
    formaMala,
    sinPrueba,
  };
}
