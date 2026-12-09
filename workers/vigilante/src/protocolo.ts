/**
 * El protocolo y los costos de la red, mirados cada vez que hace falta: la lógica, sin tocar la red ni a Cloudflare.
 *
 * Compara igual que el detector de GitHub (`scripts/lib/vigilar-red.mjs`, que queda de respaldo, issue 220): el
 * protocolo y los 17 parámetros de costo de Soroban contra la línea base guardada en el portero, con un aviso
 * por cambio y una sola vez. No lo importa acá porque esa librería usa cosas de Node (`node:crypto` y, por la
 * vía de los umbrales, `node:fs`) que en un Worker no hay: las piezas de la comparación están escritas igual y las
 * pruebas las comparan una por una con el detector, para que no se separen. Lo que el detector NO hace y esto sí:
 * validar que lo leído sea de ahora (hora de cierre del ledger) y pasar al siguiente RPC de la lista cuando uno
 * contesta 200 con algo que no sirve. El detector solo cambia de nodo cuando uno no contesta.
 *
 * Dos diferencias de verdad, más allá de la plomería:
 *  - la lectura de una red pide dos cosas chicas (`getLatestLedger` y los ajustes) y nada más: la pendiente de 24
 *    horas del detector trae el ledger de ayer (en mainnet, varios MB) y acá no hace falta, porque el vigilante
 *    no mira los niveles del estado, solo el protocolo y los costos;
 *  - las huellas salen de la Web Crypto (`crypto.subtle.digest`) y no de `node:crypto`: es el mismo SHA-256 del
 *    mismo JSON canónico, así que las huellas de acá y del detector coinciden (las pruebas lo comprueban).
 *
 * Un MB son 10^6 bytes. Un ledger cada cinco segundos, como en el resto del proyecto.
 */

/** Las RPC públicas de cada red, en orden de preferencia, las mismas que usa el detector. */
export const REDES: Record<string, { rpcUrls: string[] }> = {
  testnet: { rpcUrls: ["https://soroban-testnet.stellar.org"] },
  mainnet: {
    rpcUrls: ["https://mainnet.sorobanrpc.com", "https://rpc.lightsail.network/", "https://rpc.ankr.com/stellar_soroban"],
  },
};

/**
 * El id más alto de ajuste que se pide. El protocolo 29 usa del 0 al 17 y el 19 (el 18 no existe); el RPC acepta
 * hasta el 20 y rechaza el 21 con «cannot unmarshal key value». Un id nuevo llega con un protocolo nuevo, que ya
 * salta como cambio de `protocol_version`: ahí se sube este número.
 */
const MAX_SETTING_ID = 20;

/** Los ajustes que cambian solos en cada ledger: no son parámetros. */
const AJUSTES_SOLITARIOS = new Set(["live_soroban_state_size_window", "eviction_iterator"]);

/** `LedgerKey` de un `ConfigSetting`, en base64: tipo 8 y el id, 4 bytes cada uno. */
export function settingKey(id: number): string {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setUint32(0, 8);
  new DataView(buf.buffer).setUint32(4, id);
  let binario = "";
  for (const b of buf) binario += String.fromCharCode(b);
  return btoa(binario);
}

/**
 * Separa lo que devuelve `getLedgerEntries` (con `xdrFormat: "json"`) en los parámetros y el ledger donde cambió
 * cada uno por última vez. La ventana del estado y el iterador de desalojo no son parámetros, aunque el mismo
 * pedido los traiga.
 */
export function parseSettings(entries: unknown): { params: Record<string, unknown>; modified: Record<string, number> } {
  const params: Record<string, unknown> = {};
  const modified: Record<string, number> = {};
  for (const entrada of Array.isArray(entries) ? entries : []) {
    const e = entrada as { keyJson?: { config_setting?: { config_setting_id?: unknown } }; dataJson?: { config_setting?: Record<string, unknown> }; lastModifiedLedgerSeq?: unknown } | null;
    const nombre = e?.keyJson?.config_setting?.config_setting_id;
    const data = e?.dataJson?.config_setting;
    if (typeof nombre !== "string" || !data || typeof data !== "object") continue;
    const valor = nombre in data ? data[nombre] : Object.values(data)[0];
    if (AJUSTES_SOLITARIOS.has(nombre)) continue;
    params[nombre] = valor;
    modified[nombre] = Number(e?.lastModifiedLedgerSeq ?? 0);
  }
  return { params, modified };
}

/** `{ a: { b: 1 } }` aplanado queda `{ "a.b": 1 }`, con los índices en las listas: `x[3].y`. Igual que el detector. */
export function flatten(value: unknown, path = "", out: Record<string, unknown> = {}): Record<string, unknown> {
  if (Array.isArray(value) && value.length > 0) {
    value.forEach((v, i) => flatten(v, `${path}[${i}]`, out));
  } else if (value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length > 0) {
    for (const [k, v] of Object.entries(value)) flatten(v, path ? `${path}.${k}` : k, out);
  } else {
    out[path] = value;
  }
  return out;
}

export interface Campo {
  path: string;
  before: unknown;
  after: unknown;
}

export interface Cambio {
  /** El nombre del parámetro: `contract_ledger_cost_v0`, `protocol_version`, etc. */
  name: string;
  kind: "added" | "removed" | "changed";
  fields: Campo[];
  total: number;
  /** El ledger donde cambió por última vez, y cuántos minutos van, de lo que trae cada lectura. */
  ledger: number | null;
  minutesAgo: number | null;
}

/**
 * Qué parámetros cambiaron entre la línea base y lo que dice la red hoy. Cada cambio nombra el parámetro y,
 * campo por campo, el antes y el ahora. Igual que el detector (`scripts/lib/vigilar-red.mjs`), campo por campo.
 */
export function diffParams(base: Record<string, unknown>, current: Record<string, unknown>): Delta[] {
  const nombres = [...new Set([...Object.keys(base ?? {}), ...Object.keys(current ?? {})])].sort();
  const cambios: Delta[] = [];
  for (const nombre of nombres) {
    if (!(nombre in (base ?? {}))) {
      cambios.push({ name: nombre, kind: "added", fields: [{ path: "", before: undefined, after: (current as Record<string, unknown>)[nombre] }], total: 1 });
    } else if (!(nombre in (current ?? {}))) {
      cambios.push({ name: nombre, kind: "removed", fields: [{ path: "", before: (base as Record<string, unknown>)[nombre], after: undefined }], total: 1 });
    } else {
      const antes = flatten((base as Record<string, unknown>)[nombre]);
      const ahora = flatten((current as Record<string, unknown>)[nombre]);
      const campos: Campo[] = [];
      for (const path of new Set([...Object.keys(antes), ...Object.keys(ahora)])) {
        if (JSON.stringify(antes[path]) !== JSON.stringify(ahora[path])) {
          campos.push({ path, before: antes[path], after: ahora[path] });
        }
      }
      if (campos.length > 0) cambios.push({ name: nombre, kind: "changed", fields: campos, total: campos.length });
    }
  }
  return cambios;
}

/** El cambio sin los tiempos, como o sale de `diffParams`; el de la red llega con el ledger y los minutos. */
export interface Delta {
  name: string;
  kind: "added" | "removed" | "changed";
  fields: Campo[];
  total: number;
}

/** JSON con las llaves en orden: el mismo valor da siempre el mismo texto, venga como venga. */
function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(",")}]`;
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    return `{${Object.keys(valor)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico((valor as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(valor);
}

/**
 * La huella de un valor: el sha256 de su JSON canónico. Con la Web Crypto y no con `node:crypto`, que en un
 * Worker no hay. Es la misma huella que estampa el detector: las pruebas lo comprueban.
 */
export async function huella(valor: unknown): Promise<string> {
  const texto = canonico(valor);
  const digesto = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  let hex = "";
  for (const b of new Uint8Array(digesto)) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/** La huella de cada parámetro por separado: dice cuáles cambiaron entre un aviso y el siguiente. */
async function huellasDe(params: Record<string, unknown>): Promise<Record<string, string>> {
  const porUno: Record<string, string> = {};
  for (const [nombre, valor] of Object.entries(params)) porUno[nombre] = await huella(valor);
  return porUno;
}

/** Los parámetros cuya huella es distinta, o que están en uno solo de los dos, en orden. */
function cambiados(before: Record<string, string>, after: Record<string, string>): string[] {
  const nombres = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...nombres].filter((nombre) => before[nombre] !== after[nombre]).sort();
}

// ---------- la lectura de una red ----------

/** Lo que se lee de una red con dos pedidos: el ledger nuevo y los ajustes, nada más. */
export interface Lectura {
  protocol: number;
  ledger: number;
  closeTime: number;
  /** El protocolo y los parámetros, como los arma el detector: `protocol_version` va adentro. */
  params: Record<string, unknown>;
  modified: Record<string, number>;
}

/** La forma del `call` que arman `makeCaller` y quien la copia: el resultado del RPC o un error. */
export type Llamada = (
  metodo: string,
  params: unknown,
  extra?: {
    attempts?: number;
    /**
     * Mira lo que contestó un RPC. Si devuelve un motivo, esa respuesta cuenta como una falla de ese nodo (no se
     * reintenta en el mismo) y el llamador pasa al siguiente de la lista.
     */
    validar?: (resultado: unknown, nodo?: string) => string | null;
  },
) => Promise<unknown>;

/** Los ajustes, menos ids de los que un RPC acepte: vuelve a pedir solo hasta el que tiene, como el detector. */
async function leerAjustes(call: Llamada, validar: (resultado: unknown, nodo?: string) => string | null): Promise<unknown> {
  let count = MAX_SETTING_ID + 1;
  for (;;) {
    try {
      return await call(
        "getLedgerEntries",
        { keys: Array.from({ length: count }, (_, id) => settingKey(id)), xdrFormat: "json" },
        { validar },
      );
    } catch (e) {
      // Un RPC más viejo que el protocolo rechaza los ids que no conoce y dice cuál es el primero
      // («... at index 17»): se vuelve a pedir hasta ahí.
      const index = Number(/at index (\d+)/.exec(e instanceof Error ? e.message : "")?.[1]);
      if (!(index > 0 && index < count)) throw e;
      count = index;
    }
  }
}

/** Un ledger o una hora que se pueda comparar sin aceptar NaN, infinito ni un valor con decimales. */
const numeroEntero = (valor: unknown): valor is number => typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0;

/**
 * Por qué una lectura no se puede comparar, o null si está entera: el protocolo y los números se leen. Un parámetro
 * que la línea base tiene y la lectura no, no es una lectura a medias: es un parámetro que la red quitó, y sale en
 * la comparación como un cambio (`removed`).
 */
export function problemaDeLectura(lectura: Lectura): string | null {
  if (
    !numeroEntero(lectura.protocol) ||
    lectura.protocol < 1 ||
    !numeroEntero(lectura.ledger) ||
    lectura.ledger < 1 ||
    !numeroEntero(lectura.closeTime) ||
    lectura.closeTime < 1
  ) {
    return "la lectura trae un número que no se puede leer";
  }
  if (!Object.values(lectura.modified).every(numeroEntero)) return "la lectura trae un número que no se puede leer";
  if (lectura.params.protocol_version !== lectura.protocol) return "la lectura no trae un protocolo que se pueda comparar";
  return null;
}

/** Un ledger cerrado hace más que esto, contra el reloj del Worker, viene de un nodo atrasado o roto. */
export const ATRASO_MAXIMO_S = 600;

/** Un ledger que dice haberse cerrado más allá de esto en el futuro, también: el reloj del nodo o el del Worker están mal. */
export const ADELANTO_MAXIMO_S = 120;

/**
 * Si un ledger cerrado a esa hora es de ahora, o null. Se mide por la hora de cierre y no por el número de ledger: un
 * número solo se puede comparar con otro guardado, y el guardado puede estar atrasado, adelantado o ser de otra red
 * (testnet vuelve a empezar de tanto en tanto, con una hora de cierre fresca y un ledger bajo).
 */
export function problemaDeFrescura(closeTime: number, ahoraMs: number): string | null {
  const diferencia = Math.floor(ahoraMs / 1000) - closeTime;
  if (diferencia > ATRASO_MAXIMO_S) {
    return `ledger cerrado hace ${Math.round(diferencia / 60)} minutos, más viejo que el límite de ${ATRASO_MAXIMO_S / 60}`;
  }
  if (-diferencia > ADELANTO_MAXIMO_S) {
    return `ledger que dice haberse cerrado dentro de ${Math.round(-diferencia / 60)} minutos: el reloj del nodo o el del vigilante no andan bien`;
  }
  return null;
}

/** El campo de un resultado del RPC, o por qué no sirve: falta, o no es un número entero positivo. */
function campoEntero(resultado: Record<string, unknown>, campo: string): string | null {
  const valor = resultado[campo];
  if (valor === undefined || valor === null || valor === "") return `no trae ${campo}`;
  const n = Number(valor);
  return numeroEntero(n) && n >= 1 ? null : `trae un ${campo} que no se puede leer`;
}

/**
 * Lo que tiene que cumplir la respuesta de `getLatestLedger` de cada nodo: el ledger, el protocolo y la hora de
 * cierre se leen, y el ledger es de ahora. Un nodo que no lo cumple cuenta como caído: se prueba con el siguiente.
 */
export function problemaDelUltimoLedger(resultado: unknown, ahoraMs: number): string | null {
  if (!resultado || typeof resultado !== "object" || Array.isArray(resultado)) return "no trae un ledger que se pueda leer";
  const r = resultado as Record<string, unknown>;
  const problemas = ["sequence", "protocolVersion", "closeTime"].map((campo) => campoEntero(r, campo)).filter((m) => m !== null);
  if (problemas.length > 0) return problemas.join(", ");
  return problemaDeFrescura(Number(r.closeTime), ahoraMs);
}

/** Cuántos ledgers puede ir atrás el `latestLedger` de los ajustes respecto del ledger ya leído (un minuto). */
export const AJUSTES_ATRASO_MAXIMO_LEDGERS = 12;

/** Y cuántos adelante: entre un pedido y el otro pueden pasar reintentos con espera, así que es más holgado (10 minutos). */
export const AJUSTES_ADELANTO_MAXIMO_LEDGERS = 120;

/**
 * Lo mismo para `getLedgerEntries`: trae los parámetros, los ledgers de cambio se leen y el nodo estaba al día. Un
 * nodo atrasado contesta ajustes viejos aunque otro ya diga que hay un ledger nuevo: su `latestLedger` tiene que estar
 * a pocos ledgers del `sequence` ya leído.
 */
export function problemaDeLosAjustes(resultado: unknown, sequence: number): string | null {
  const { params, modified } = parseSettings((resultado as { entries?: unknown } | null)?.entries);
  if (Object.keys(params).length === 0) return "no trae los parámetros (¿cambió el formato?)";
  if (!Object.values(modified).every((n) => numeroEntero(n))) return "trae un lastModifiedLedgerSeq que no se puede leer";
  const crudo = (resultado as { latestLedger?: unknown } | null)?.latestLedger;
  if (crudo === undefined || crudo === null || crudo === "") return "no trae latestLedger";
  const latestLedger = Number(crudo);
  if (!numeroEntero(latestLedger) || latestLedger < 1) return "trae un latestLedger que no se puede leer";
  if (sequence - latestLedger > AJUSTES_ATRASO_MAXIMO_LEDGERS) {
    return `latestLedger ${latestLedger} está ${sequence - latestLedger} ledgers atrás del ledger ${sequence} ya leído (el límite es ${AJUSTES_ATRASO_MAXIMO_LEDGERS})`;
  }
  if (latestLedger - sequence > AJUSTES_ADELANTO_MAXIMO_LEDGERS) {
    return `latestLedger ${latestLedger} está ${latestLedger - sequence} ledgers adelante del ledger ${sequence} ya leído (el límite es ${AJUSTES_ADELANTO_MAXIMO_LEDGERS})`;
  }
  return null;
}

/**
 * La lectura de una red: dos pedidos y nada más. Cada respuesta se valida dentro del pedido (`validar`): un nodo que
 * contesta 200 con un ledger viejo, sin hora de cierre, con números ilegibles o con ajustes de un nodo atrasado
 * cuenta como caído y el llamador prueba el siguiente. Solo si ninguno da una respuesta fresca y legible falla, con el
 * motivo de cada nodo. El reloj (`ahoraMs`, el del Worker) se fija una sola vez, antes de pedir nada: así un nodo ya
 * aceptado no se tira por los segundos que tardó el segundo pedido.
 *
 * El segundo pedido prueba primero el mismo nodo que contestó el primero. Si cae a otro, se le pide `getLatestLedger`
 * a ese otro (ya es el primero de la lista) y los ajustes se revalidan contra su ledger.
 */
export async function leerRed(call: Llamada, ahoraMs: number): Promise<Lectura> {
  let nodoDelUltimo: string | undefined;
  const pedirUltimo = async () =>
    (await call("getLatestLedger", {}, {
      validar: (r, nodo) => {
        const problema = problemaDelUltimoLedger(r, ahoraMs);
        if (problema === null) nodoDelUltimo = nodo;
        return problema;
      },
    })) as { sequence: unknown; protocolVersion: unknown; closeTime: unknown };

  let latest = await pedirUltimo();
  let nodoDeLosAjustes: string | undefined;
  const ajustes = await leerAjustes(call, (r, nodo) => {
    const problema = problemaDeLosAjustes(r, Number(latest.sequence));
    if (problema === null) nodoDeLosAjustes = nodo;
    return problema;
  });
  if (nodoDeLosAjustes !== undefined && nodoDelUltimo !== undefined && nodoDeLosAjustes !== nodoDelUltimo) {
    // Los ajustes salieron de otro nodo: ya es el primero de la lista, así que contesta su propio ledger. Se revalida contra ese.
    latest = await pedirUltimo();
    const problema = problemaDeLosAjustes(ajustes, Number(latest.sequence));
    if (problema) throw new Error(`getLedgerEntries: ${nodoDeLosAjustes}: ${problema}`);
  }
  const { params, modified } = parseSettings((ajustes as { entries?: unknown }).entries);
  const protocol = Number(latest.protocolVersion);
  const lectura: Lectura = {
    protocol,
    ledger: Number(latest.sequence),
    closeTime: Number(latest.closeTime),
    params: { protocol_version: protocol, ...params },
    modified,
  };
  // Por si el llamador no valida (el del detector no lo hace): lo mismo, ya con la lectura armada y el mismo reloj.
  if (Object.keys(params).length === 0) throw new Error("la respuesta del RPC no trae los parámetros (¿cambió el formato?)");
  const problema = problemaDeLectura(lectura) ?? problemaDeFrescura(lectura.closeTime, ahoraMs);
  if (problema) throw new Error(`la respuesta del RPC no se puede leer: ${problema}`);
  return lectura;
}

// ---------- la línea base y el estado de lo avisado ----------

/** La línea base, como la sirve el portero (`/v1/patrocinio/linea-base`) y la guarda el repositorio. */
export interface LineaBase {
  version: unknown;
  updated: unknown;
  networks: Record<string, { params: Record<string, unknown> }>;
}

/** La línea base a partir del texto que contestó el portero, o null si no se entiende. */
export function lineaBaseDe(texto: string): LineaBase | null {
  let j: Record<string, unknown>;
  try {
    const crudo: unknown = JSON.parse(texto);
    if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return null;
    j = crudo as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!j.networks || typeof j.networks !== "object" || Array.isArray(j.networks)) return null;
  const redes: Record<string, { params: Record<string, unknown> }> = {};
  for (const [red, bloques] of Object.entries(j.networks as Record<string, unknown>)) {
    if (!bloques || typeof bloques !== "object" || Array.isArray(bloques)) return null;
    const params = (bloques as Record<string, unknown>).params;
    if (!params || typeof params !== "object" || Array.isArray(params)) return null;
    redes[red] = { params: params as Record<string, unknown> };
  }
  if (Object.keys(redes).length === 0) return null;
  return { version: j.version, updated: j.updated, networks: redes };
}

/** Una entrada de lo avisado: la huella del estado de la red (`state`), de la línea base (`base`) y de cada parámetro (`params`). */
export interface Avisado {
  state: string;
  base: string;
  params?: Record<string, string>;
}

/** Lo que el paso recuerda de poder mirar una red, aparte de los cambios que ya avisó. */
export interface ObservacionRed {
  /** Vueltas seguidas sin una lectura completa y actualizada. */
  sinMirar: number;
  /** Si ya salió el aviso de esta racha. */
  avisoSinMirar: boolean;
}

/** Lo mismo para la línea base, que es una sola para las dos redes. */
export interface ObservacionBase {
  sinMirar: number;
  avisoSinMirar: boolean;
}

/** Lo que el paso recuerda entre vueltas. Vive en la misma entrada del KV que antes, con campos opcionales nuevos. */
export interface EstadoProtocolo {
  v: 1;
  el: Record<string, Avisado>;
  observadas?: Record<string, ObservacionRed>;
  miradaBase?: ObservacionBase;
}

const HUELLA = /^[0-9a-f]{64}$/;

export const estadoVacio = (): EstadoProtocolo => ({ v: 1, el: {} });

/** Una observación guardada solo si todos sus números y su marca se entienden. */
function observacionDe(valor: unknown): ObservacionRed | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const o = valor as Record<string, unknown>;
  // Un estado guardado por una versión anterior trae además `ultimoLedger`: se ignora.
  if (!numeroEntero(o.sinMirar) || typeof o.avisoSinMirar !== "boolean") return null;
  return { sinMirar: o.sinMirar, avisoSinMirar: o.avisoSinMirar };
}

/** El estado a partir del texto del KV. Lo que no se entiende se descarta, entrada por entrada. */
export function estadoDe(texto: string): EstadoProtocolo {
  const estado = estadoVacio();
  let j: Record<string, unknown>;
  try {
    const crudo: unknown = JSON.parse(texto);
    if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return estado;
    j = crudo as Record<string, unknown>;
  } catch {
    return estado;
  }
  const el = j.el;
  if (el && typeof el === "object" && !Array.isArray(el)) {
    for (const [red, entrada] of Object.entries(el as Record<string, unknown>)) {
      if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) continue;
      const o = entrada as Record<string, unknown>;
      if (typeof o.state !== "string" || !HUELLA.test(o.state) || typeof o.base !== "string" || !HUELLA.test(o.base)) continue;
      const avisado: Avisado = { state: o.state, base: o.base };
      if (o.params && typeof o.params === "object" && !Array.isArray(o.params)) {
        const params = Object.fromEntries(
          Object.entries(o.params as Record<string, unknown>).filter(([, p]) => typeof p === "string" && HUELLA.test(p)),
        );
        if (Object.keys(params).length > 0) avisado.params = params as Record<string, string>;
      }
      estado.el[red] = avisado;
    }
  }
  if (j.observadas && typeof j.observadas === "object" && !Array.isArray(j.observadas)) {
    const observadas: Record<string, ObservacionRed> = {};
    for (const [red, valor] of Object.entries(j.observadas as Record<string, unknown>)) {
      const observacion = observacionDe(valor);
      if (observacion) observadas[red] = observacion;
    }
    if (Object.keys(observadas).length > 0) estado.observadas = observadas;
  }
  const base = observacionDe(j.miradaBase);
  if (base) estado.miradaBase = { sinMirar: base.sinMirar, avisoSinMirar: base.avisoSinMirar };
  return estado;
}

/** El estado como texto, para el KV. */
export function textoDeEstado(estado: EstadoProtocolo): string {
  return JSON.stringify(estado);
}

// ---------- la ronda: qué avisar y qué queda ----------

/** Qué efecto tiene entregar el aviso. Si no sale por ningún canal, el paso deshace solo esa marca. */
export type TipoAvisoProtocolo = "cambio" | "sin-base" | "recuperada-base" | "sin-red" | "recuperada-red";

/** Un aviso interno, por cambio de red o por la salud de la propia vigilancia. */
export interface Aviso {
  red: string;
  tipo: TipoAvisoProtocolo;
  asunto: string;
  texto: string;
  /** Solo en un cambio: lo que queda avisado para esa red en cuanto sale el aviso. */
  avisado?: Avisado;
}

export interface ErrorDeRed {
  red: string;
  /** Por qué no se pudo mirar: el motivo del corte del RPC, o que no hay línea base de esa red. */
  motivo: string;
}

export interface ConsignaProtocolo {
  /** Las redes que se miran, en orden: testnet y mainnet. */
  redes: string[];
  /** Lo que se leyó de cada red, o nada si no se pudo. */
  lecturas: Record<string, Lectura | undefined>;
  /** Por qué no se pudo leer cada red que falta. */
  fallas: Record<string, string>;
  base: LineaBase;
  /** La hora del reloj del Worker, en milisegundos: con ella se sabe si el ledger leído es de ahora. */
  ahora: number;
  /** Lo avisado hasta ahora. */
  estado: EstadoProtocolo;
}

export interface RondaProtocolo {
  avisos: Aviso[];
  errores: ErrorDeRed[];
  /** Lo que queda después de la ronda: lo nuevo avisado más lo que se conserva de antes. */
  siguiente: EstadoProtocolo;
}

const MINUTOS = (ledgers: number): number => (ledgers * 5) / 60;

/** Cuánto hace, con el tiempo en minutos: la misma forma que en el detector. */
function hace(minutos: number | null): string {
  if (minutos === null) return "";
  if (minutos < 120) return `hace ${minutos} min`;
  if (minutos < 48 * 60) return `hace ${Math.round((minutos / 60) * 10) / 10} h`;
  return `hace ${Math.round((minutos / 1440) * 10) / 10} días`;
}

function mostrar(valor: unknown): string {
  if (valor === undefined) return "(ausente)";
  const texto = typeof valor === "string" ? valor : JSON.stringify(valor);
  return texto.length > 60 ? `${texto.slice(0, 57)}...` : texto;
}

/** Una línea por parámetro cambiado: el nombre, cuándo cambió y los primeros tres campos, con el resto en un recuento. */
export function describir(c: Cambio): string {
  const cuando = c.ledger ? ` (ledger ${c.ledger}, ${hace(c.minutesAgo)})` : "";
  if (c.kind === "added") return `${c.name}${cuando}: parámetro nuevo, vale ${mostrar(c.fields[0]?.after)}`;
  if (c.kind === "removed") return `${c.name}: ya no está en la red (valía ${mostrar(c.fields[0]?.before)})`;
  const campos = c.fields
    .slice(0, 3)
    .map((f) => `${f.path || "valor"} ${mostrar(f.before)} -> ${mostrar(f.after)}`)
    .join(", ");
  const mas = c.total > 3 ? ` y ${c.total - 3} más` : "";
  return `${c.name}${cuando}: ${campos}${mas}`;
}

/** El aviso para una red: el asunto para la pantalla bloqueada y el texto con el detalle y el camino a seguir. */
function mensajeDe(red: string, cambios: Cambio[], otraVez: string[]): { asunto: string; texto: string } {
  const cuenta = cambios.length === 1 ? "cambió 1 parámetro" : `cambiaron ${cambios.length} parámetros`;
  const protocoloCambio = cambios.some((c) => c.name === "protocol_version");
  const asunto = `${protocoloCambio ? "La red de Stellar cambió de protocolo" : "La red de Stellar cambió los costos"} (${red})`;
  const por = cambios.map(describir);
  const quePaso = otraVez.length > 0
    ? `${red}: ${cuenta} contra la línea base guardada en el portero, y cambió otra vez desde el último aviso: ${otraVez.slice(0, 5).join(", ")}.`
    : `${red}: ${cuenta} contra la línea base guardada en el portero.`;
  const texto = [
    quePaso,
    ...por.map((p) => `- ${p}`),
    "",
    `Si el cambio es legítimo: corré node scripts/vigilar-red.mjs --actualizar-base --red ${red}, ` +
    "commiteá scripts/vigilar-red.base.json y desplegá el portero con la línea nueva. El detector de GitHub queda como respaldo.",
    "El despliegue pide la palabra de quien lleva la operación.",
  ].join("\n");
  return { asunto, texto };
}

/** Seis vueltas de diez minutos sin lectura son una hora sin vigilancia. */
export const VUELTAS_SIN_MIRAR_PARA_AVISAR = 6;

/** Copia el estado para que una ronda no pise lo leído del KV mientras decide. */
function copiaDeEstado(estado: EstadoProtocolo): EstadoProtocolo {
  const copia: EstadoProtocolo = { v: 1, el: { ...estado.el } };
  if (estado.observadas) {
    copia.observadas = Object.fromEntries(Object.entries(estado.observadas).map(([red, o]) => [red, { ...o }]));
  }
  if (estado.miradaBase) copia.miradaBase = { ...estado.miradaBase };
  return copia;
}

const observacionInicial = (): ObservacionRed => ({ sinMirar: 0, avisoSinMirar: false });

const observacionAnterior = (estado: EstadoProtocolo, red: string): ObservacionRed => estado.observadas?.[red] ?? observacionInicial();

function guardarObservacion(estado: EstadoProtocolo, red: string, observacion: ObservacionRed): void {
  estado.observadas = { ...(estado.observadas ?? {}), [red]: observacion };
}

/**
 * Una lectura buena borra la observación de la red: sin racha no hay nada que recordar, y así un estado sano es
 * siempre el mismo texto y el KV no se escribe en cada vuelta.
 */
function reiniciarObservacion(estado: EstadoProtocolo, red: string): void {
  if (!estado.observadas) return;
  const { [red]: _borrada, ...resto } = estado.observadas;
  if (Object.keys(resto).length > 0) estado.observadas = resto;
  else delete estado.observadas;
}

/** El aviso por una racha sin lectura de una red. No afirma que el protocolo ni los costos hayan cambiado. */
function avisoSinRed(red: string, motivo: string, seguidas: number): Aviso {
  return {
    red,
    tipo: "sin-red",
    asunto: `El vigilante no puede mirar la red (${red})`,
    texto: `El vigilante lleva ${seguidas} vueltas seguidas sin poder mirar ${red}. Motivo: ${motivo}. Revisá el nodo y el registro del vigilante.`,
  };
}

/** Suma una falla y avisa una sola vez desde la sexta. Lo avisado de cambios queda intacto. */
function anotarFalla(red: string, motivo: string, estado: EstadoProtocolo, avisos: Aviso[], errores: ErrorDeRed[]): void {
  errores.push({ red, motivo });
  const anterior = observacionAnterior(estado, red);
  const actual: ObservacionRed = { ...anterior, sinMirar: anterior.sinMirar + 1 };
  if (actual.sinMirar >= VUELTAS_SIN_MIRAR_PARA_AVISAR && !actual.avisoSinMirar) {
    actual.avisoSinMirar = true;
    avisos.push(avisoSinRed(red, motivo, actual.sinMirar));
  }
  guardarObservacion(estado, red, actual);
}

/**
 * Una vuelta sin línea base. No se pide nada a las redes y solo avanza la racha de esa lectura compartida, así no
 * llegan tres avisos por la misma causa.
 */
export function vigilarSinBase(o: { estado: EstadoProtocolo; motivo: string }): RondaProtocolo {
  const avisos: Aviso[] = [];
  const siguiente = copiaDeEstado(o.estado);
  const anterior = o.estado.miradaBase ?? { sinMirar: 0, avisoSinMirar: false };
  const actual = { sinMirar: anterior.sinMirar + 1, avisoSinMirar: anterior.avisoSinMirar };
  if (actual.sinMirar >= VUELTAS_SIN_MIRAR_PARA_AVISAR && !actual.avisoSinMirar) {
    actual.avisoSinMirar = true;
    avisos.push({
      red: "testnet y mainnet",
      tipo: "sin-base",
      asunto: "El vigilante no puede mirar la red",
      texto:
        `El vigilante lleva ${actual.sinMirar} vueltas seguidas sin línea base y no puede mirar testnet ni mainnet. ` +
        `Motivo: ${o.motivo}. Revisá el servicio de comisiones y el registro del vigilante.`,
    });
  }
  siguiente.miradaBase = actual;
  return { avisos, errores: [{ red: "testnet y mainnet", motivo: o.motivo }], siguiente };
}

/**
 * Una ronda entera, sin red ni KV: lo que se leyó de cada red o por qué no se pudo, la línea base y lo que ya se
 * avisó dan los avisos de ahora y lo que queda avisado para la próxima ronda. Un cambio avisa una sola vez: le
 * aviso vale para esta línea base (las huellas del estado y de la base quedan guardadas), así que la misma
 * combinación ya no repite, y una base nueva comprometida lo borra cuando la red coincide con ella.
 */
export async function vigilarProtocolo(o: ConsignaProtocolo): Promise<RondaProtocolo> {
  const avisos: Aviso[] = [];
  const errores: ErrorDeRed[] = [];
  // Lo avisado se conserva por omisión. Las rachas se actualizan aparte, aunque no haya cambios.
  const siguiente = copiaDeEstado(o.estado);
  if (o.estado.miradaBase) {
    if (o.estado.miradaBase.avisoSinMirar) {
      avisos.push({
        red: "testnet y mainnet",
        tipo: "recuperada-base",
        asunto: "El vigilante volvió a mirar la red",
        texto: "El vigilante consiguió de nuevo la línea base y volvió a mirar testnet y mainnet.",
      });
    }
    delete siguiente.miradaBase;
  }
  for (const red of o.redes) {
    const falla = o.fallas[red];
    if (falla) {
      anotarFalla(red, falla, siguiente, avisos, errores);
      continue;
    }
    const lectura = o.lecturas[red];
    if (!lectura) {
      anotarFalla(red, "sin lectura", siguiente, avisos, errores);
      continue;
    }
    const baseRed = o.base.networks?.[red];
    if (!baseRed || !baseRed.params) {
      anotarFalla(
        red,
        `no hay línea base de esta red (node scripts/vigilar-red.mjs --actualizar-base --red ${red})`,
        siguiente,
        avisos,
        errores,
      );
      continue;
    }
    const problema = problemaDeLectura(lectura) ?? problemaDeFrescura(lectura.closeTime, o.ahora);
    if (problema) {
      anotarFalla(red, problema, siguiente, avisos, errores);
      continue;
    }

    // Solo una lectura entera y de ahora reinicia la racha.
    const anteriorObservacion = observacionAnterior(o.estado, red);
    reiniciarObservacion(siguiente, red);
    if (anteriorObservacion.avisoSinMirar) {
      avisos.push({
        red,
        tipo: "recuperada-red",
        asunto: `El vigilante volvió a mirar la red (${red})`,
        texto: `El vigilante consiguió una lectura completa y actualizada de ${red} y volvió a mirar esa red.`,
      });
    }

    const cambios: Cambio[] = diffParams(baseRed.params, lectura.params).map((c) => {
      const ledger = lectura.modified[c.name] ?? null;
      return { ...c, ledger, minutesAgo: ledger !== null ? Math.round(MINUTOS(lectura.ledger - ledger)) : null };
    });
    const huellaEstado = await huella(lectura.params);
    const huellaBase = await huella(baseRed.params);
    const porParametro = await huellasDe(lectura.params);
    const avisado = o.estado.el[red];
    const hayCambios = cambios.length > 0;
    // El aviso vale para esta línea base: si alguien commiteó otra, es un aviso nuevo.
    const mismaBase = hayCambios && avisado?.base === huellaBase;
    const yaAviso = mismaBase && avisado!.state === huellaEstado;
    const desdeAviso = mismaBase && !yaAviso && avisado?.params ? cambiados(avisado.params, porParametro) : [];
    if (hayCambios && !yaAviso) {
      const datos = { state: huellaEstado, base: huellaBase, params: porParametro };
      const mensaje = mensajeDe(red, cambios, desdeAviso);
      avisos.push({ red, tipo: "cambio", ...mensaje, avisado: datos });
      siguiente.el[red] = datos;
      continue;
    }
    // Sin cambios: lo avisado se conserva, salvo que alguien commiteó una base nueva y la red ya coincida con
    // ella. Una entrada vieja queda inofensiva hasta la próxima base y evita repetir el mismo estado.
    const anterior = o.estado.el[red];
    if (anterior && anterior.base === huellaBase) siguiente.el[red] = anterior;
    else if (anterior) delete siguiente.el[red];
  }
  return { avisos, errores, siguiente };
}
