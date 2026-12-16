/**
 * Lo que la llave le pregunta a la red, aparte de `Red` (`../red.ts`, que no se toca): simular con el modo de autorización,
 * el último ledger con su hora de cierre y la lectura de entradas. Y `archivadasDe`, que dice qué entradas archivadas
 * restaura sola una invocación: desde el protocolo 23 eso viene en `archivedSorobanEntries` de los datos de la simulación
 * (índices sobre la huella de escritura) y ya no en `restorePreamble`, que el portero de hoy es lo único que mira.
 *
 * Una interfaz chica (`RedLlave`) para probar lo que viene sin red, y una implementación (`RpcRedLlave`) que habla JSON-RPC
 * con la lista de RPC en orden, como `RpcRed`: si uno se corta, tarda, contesta 429 o 5xx, o da un error del propio RPC,
 * sigue con el siguiente. Una respuesta que no tiene la forma esperada es un error de red (`ErrorDeRed`), nunca un dato a
 * medias.
 *
 * Para la creación de cuentas (paquete C), además: la secuencia de una cuenta G leída de la red, el envío y la consulta de una
 * transacción. El envío sigue la regla de `RpcRed` (un rechazo no se repite en otro nodo) y dice además si un nodo anterior
 * pudo haber recibido el sobre (`incierto`): un corte, un tiempo vencido, un 5xx o una respuesta que no se leyó. Entonces el
 * rechazo de un nodo siguiente no prueba que no entró. La consulta, ante NOT_FOUND, les pregunta a todos (uno rezagado puede no
 * tenerla todavía) y devuelve la hora de cierre del último ledger que vio el que más avanzó. Lo único que manda algo es
 * `enviar`.
 */
import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import { type Envio, ErrorDeRed, codigoDelRechazo } from "../red";

export type ModoDeAutorizacion = "enforce" | "record" | "record_allow_nonroot";

export type SimulacionLlave =
  | {
      ok: true;
      minResourceFee: number;
      /** El `SorobanTransactionData` en base64: los recursos y la huella que calculó la red. */
      datos: string;
      /** Las entradas de autorización que devolvió la simulación, en base64. */
      auth: string[];
      /** El valor que devuelve la invocación (`ScVal` en base64), o null. */
      retorno: string | null;
      /** El ledger contra el que se simuló, o null si el RPC no lo dijo. */
      ledger: number | null;
    }
  | { ok: false; motivo: "fallaria"; detalle: string; codigoContrato?: number }
  /** Lo archivado que no se restaura solo (un RPC que todavía manda `restorePreamble`): no se arma nada. */
  | { ok: false; motivo: "restaurar"; detalle: string };

export interface UltimoLedger {
  secuencia: number;
  /** La hora de cierre, en segundos, o null si el RPC no la dio. */
  cierreS: number | null;
  protocolo: number | null;
}

export interface EntradaLeida {
  /** La `LedgerKey` en base64, como se pidió. */
  clave: string;
  /** El `LedgerEntryData` en base64. */
  datos: string;
  ultimaModificacion: number;
  /** Hasta qué ledger vive, o null si el RPC no lo dijo (una cuenta clásica no tiene). */
  vivaHasta: number | null;
}

export interface LecturaDeEntradas {
  ledger: number;
  /** Por `LedgerKey` en base64. La que no está no existe o está archivada. */
  entradas: Map<string, EntradaLeida>;
}

/**
 * En qué quedó una transacción, buscada por su hash (el de la interna encuentra también su aumento de comisión). Si entró, el
 * ledger, el sobre que entró (base64) y lo que cobró la red, si el RPC los dio. En NOT_FOUND, `cierreS` es la hora de cierre
 * (segundos de la red) del último ledger que vio el RPC que más avanzó: una transacción vencida antes de esa hora ya no entra. Y
 * `completa` dice si todos los RPC contestaron NOT_FOUND: si alguno no contestó, no se sabe si la tiene.
 */
export interface ConsultaLlave {
  status: "SUCCESS" | "FAILED" | "NOT_FOUND";
  ledger?: number;
  sobre?: string;
  feeCharged?: number;
  cierreS?: number;
  completa?: boolean;
  /**
   * En NOT_FOUND, lo que cubrió cada RPC que contestó NOT_FOUND: la hora de cierre de su ledger más viejo y la de su último
   * (segundos de la red). Un RPC cuyo ledger más viejo cerró antes de que la transacción se mandara y cuyo último cerró después de
   * su vencimiento prueba solo que no entró: la habría visto. Los RPC que no dieron las dos horas no figuran.
   */
  ventanas?: Array<{ desdeS: number; hastaS: number }>;
  /**
   * Lo que devolvió la invocación de una transacción que entró (el `ScVal` en base64 de la meta), si el RPC trajo la meta y se
   * pudo leer. En un sello, el número del sorteo (paquete D).
   */
  retorno?: string;
}

/** El valor que devolvió la invocación, del `resultMetaXdr` de un `getTransaction` (meta v3 o v4), en base64; o null. Nunca lanza. */
export function retornoDeLaMeta(meta: unknown): string | null {
  if (typeof meta !== "string" || !meta) return null;
  try {
    const m = xdr.TransactionMeta.fromXdr(meta, "base64");
    if (m.type !== "v3" && m.type !== "v4") return null;
    const r = m.value.sorobanMeta?.returnValue ?? null;
    return r ? r.toXdr("base64") : null;
  } catch {
    return null;
  }
}

/** Qué lecturas cuentan en `leerEnTodos` y cuál alcanza sola. */
export interface OpcionesDeLectura {
  /** Si una lectura sirve (por ejemplo, la de un ledger después del vencimiento de una firma). Las que no, no cuentan. */
  sirve?: (l: LecturaDeEntradas) => boolean;
  /** Si una lectura que sirve ya es una prueba: se devuelve en el acto, sin esperar a los demás RPC. */
  basta?: (l: LecturaDeEntradas) => boolean;
}

/** Lo que contesta un RPC a `getLedgerEntries`. */
type RespuestaDeEntradas = { entries?: unknown; latestLedger?: unknown };

/**
 * Las entradas de una respuesta de `getLedgerEntries`, por su clave, y el último ledger del RPC. Una entrada que no se pidió, sin
 * su clave o sus datos, o con una clave que ya vino, es una respuesta rota: lanza en vez de tomarla a medias o elegir una de las dos.
 */
function lecturaDeEntradas(r: RespuestaDeEntradas, claves: readonly string[]): LecturaDeEntradas {
  const ledger = enteroPositivo(r.latestLedger);
  if (ledger === null) throw new ErrorDeRed("rpc-respuesta");
  const entradas = new Map<string, EntradaLeida>();
  const lista = r.entries === null || r.entries === undefined ? [] : r.entries;
  if (!Array.isArray(lista)) throw new ErrorDeRed("rpc-respuesta");
  for (const e of lista as Array<{ key?: unknown; xdr?: unknown; lastModifiedLedgerSeq?: unknown; liveUntilLedgerSeq?: unknown }>) {
    if (typeof e.key !== "string" || !claves.includes(e.key) || typeof e.xdr !== "string" || !e.xdr) throw new ErrorDeRed("rpc-respuesta");
    if (entradas.has(e.key)) throw new ErrorDeRed("rpc-respuesta");
    const ultima = enteroPositivo(e.lastModifiedLedgerSeq);
    if (ultima === null) throw new ErrorDeRed("rpc-respuesta");
    entradas.set(e.key, { clave: e.key, datos: e.xdr, ultimaModificacion: ultima, vivaHasta: enteroPositivo(e.liveUntilLedgerSeq) });
  }
  return { ledger, entradas };
}

/** Lo que contestó el envío. `incierto`: un nodo anterior pudo haber recibido el sobre, así que un rechazo no prueba nada. */
export type EnvioLlave = Envio & { incierto?: boolean };

export interface RedLlave {
  /**
   * Simula una transacción. `modo` es el modo de autorización de una invocación. Con null no se manda ninguno: es lo que piden
   * extender y restaurar (la renta, `renta.ts`), porque el RPC rechaza el modo en las operaciones que no son una invocación.
   * Con `senal`, quien simula la corta (el tope de cada llamada de la renta).
   */
  simular(xdrTx: string, modo: ModoDeAutorizacion | null, senal?: AbortSignal): Promise<SimulacionLlave>;
  ultimoLedger(): Promise<UltimoLedger>;
  /** Con `senal`, quien lee corta la lectura (el presupuesto de la alarma). */
  leerEntradas(claves: string[], senal?: AbortSignal): Promise<LecturaDeEntradas>;
  /**
   * Las mismas entradas leídas en todos los RPC a la vez: una entrada está si cualquiera de los que contestan la tiene, y el
   * ledger es el más alto de ellos. Con `o.sirve`, una lectura que no la cumple no cuenta (como si ese RPC no contestara). Con
   * `o.basta`, la primera lectura que la cumple se devuelve en el acto, sin esperar a los demás: es una prueba. Lanza `ErrorDeRed`
   * si ninguno contesta con sentido.
   */
  leerEnTodos(claves: string[], senal?: AbortSignal, o?: OpcionesDeLectura): Promise<LecturaDeEntradas>;
  /** Las `LedgerKey` (base64) que la invocación restaura sola. Lanza `DatosIlegibles` si los datos no se pueden leer. */
  archivadasDe(datos: string): string[];
  /** La secuencia de una cuenta G (la de su última transacción), leída de la red cada vez, o null si la cuenta no existe. */
  secuencia(cuenta: string, senal?: AbortSignal): Promise<bigint | null>;
  /**
   * Manda un sobre. Un error del propio RPC no se repite en otro nodo: un sobre rechazado no se le manda a otro. Con `senal`, quien
   * manda la corta: un corte después de mandar deja el envío `incierto`, como cualquier corte.
   */
  enviar(xdrTx: string, senal?: AbortSignal): Promise<EnvioLlave>;
  /** Con `senal`, quien pregunta corta la consulta (el presupuesto de la alarma). */
  consultar(hash: string, senal?: AbortSignal): Promise<ConsultaLlave>;
}

/** Los datos de una simulación que no se pueden leer, o que nombran una entrada que no está en su huella. */
export class DatosIlegibles extends Error {
  constructor() {
    super("datos-ilegibles");
    this.name = "DatosIlegibles";
  }
}

/**
 * Las entradas archivadas que restaura sola la invocación, como `LedgerKey` en base64: los índices de
 * `archivedSorobanEntries` sobre la huella de escritura. Sin la extensión (`v0`), ninguna. Un índice fuera de la huella o
 * repetido es un dato roto: lanza, y quien llama no arma nada.
 */
export function archivadasDe(datos: string): string[] {
  let d: xdr.SorobanTransactionData;
  try {
    d = xdr.SorobanTransactionData.fromXdr(datos, "base64");
  } catch {
    throw new DatosIlegibles();
  }
  if (d.ext.type !== "resourceExt") return [];
  const escritura = d.resources.footprint.readWrite;
  const vistos = new Set<number>();
  return d.ext.resourceExt.archivedSorobanEntries.map((i) => {
    const clave = escritura[i];
    if (!clave || vistos.has(i)) throw new DatosIlegibles();
    vistos.add(i);
    return clave.toXdr("base64");
  });
}

const TIEMPO_MS = 8000;
/** Lo más que se pide en una lectura: el tope de `getLedgerEntries`. */
export const MAX_CLAVES = 200;

/** La señal de un pedido a un RPC: corta a los `TIEMPO_MS` o cuando corte `senal`, lo que pase primero. */
function senalDelPedido(senal?: AbortSignal): AbortSignal {
  const tope = AbortSignal.timeout(TIEMPO_MS);
  if (!senal) return tope;
  if (typeof AbortSignal.any === "function") return AbortSignal.any([tope, senal]);
  const c = new AbortController();
  const cortar = () => c.abort();
  tope.addEventListener("abort", cortar, { once: true });
  senal.addEventListener("abort", cortar, { once: true });
  if (senal.aborted) cortar();
  return c.signal;
}

const enteroPositivo = (x: unknown): number | null => {
  const n = typeof x === "string" && /^\d{1,15}$/.test(x) ? Number(x) : x;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
};

export class RpcRedLlave implements RedLlave {
  private readonly urls: readonly string[];
  private readonly pedir: typeof fetch;

  constructor(urls: readonly string[], pedir: typeof fetch = (...a) => fetch(...a)) {
    this.urls = urls;
    this.pedir = pedir;
  }

  /**
   * Un pedido a un solo RPC: su resultado, o un `ErrorDeRed` con lo que pasó. `recibio` dice si el nodo pudo haber recibido el
   * pedido (un corte, un tiempo vencido, un 5xx o una respuesta que no se leyó), y `propio`, si fue un error del propio RPC.
   */
  private async uno<T>(url: string, metodo: string, params: unknown, senal?: AbortSignal): Promise<{ ok: true; resultado: T } | { ok: false; error: ErrorDeRed; recibio: boolean; propio: boolean }> {
    if (senal?.aborted) return { ok: false, error: new ErrorDeRed("rpc-cortado"), recibio: false, propio: false };
    const cuerpo = JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, ...(params === undefined ? {} : { params }) });
    let r: Response;
    try {
      r = await this.pedir(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: cuerpo, signal: senalDelPedido(senal) });
    } catch (e) {
      return { ok: false, error: new ErrorDeRed("rpc-corte", { cause: e }), recibio: true, propio: false };
    }
    if (r.status === 429) return { ok: false, error: new ErrorDeRed("rpc-429"), recibio: false, propio: false };
    if (r.status >= 500) return { ok: false, error: new ErrorDeRed(`rpc-${r.status}`), recibio: true, propio: false };
    let j: { result?: T; error?: unknown };
    try {
      j = (await r.json()) as typeof j;
    } catch (e) {
      return { ok: false, error: new ErrorDeRed("rpc-respuesta", { cause: e }), recibio: true, propio: false };
    }
    if (j.error !== undefined) return { ok: false, error: new ErrorDeRed("rpc-error"), recibio: true, propio: true };
    if (j.result === undefined || j.result === null) return { ok: false, error: new ErrorDeRed("rpc-vacio"), recibio: true, propio: false };
    return { ok: true, resultado: j.result };
  }

  /** Una lectura: con cualquier falla de un RPC (corte, tiempo, 429, 5xx, error propio, respuesta sin resultado) sigue con el siguiente. */
  private async llamar<T>(metodo: string, params?: unknown, senal?: AbortSignal): Promise<T> {
    let ultimo: unknown = new ErrorDeRed("sin-rpc");
    for (const url of this.urls) {
      const r = await this.uno<T>(url, metodo, params, senal);
      if (r.ok) return r.resultado;
      ultimo = r.error;
    }
    throw ultimo;
  }

  async simular(xdrTx: string, modo: ModoDeAutorizacion | null, senal?: AbortSignal): Promise<SimulacionLlave> {
    const pedido = modo === null ? { transaction: xdrTx } : { transaction: xdrTx, authMode: modo };
    const r = await this.llamar<{ error?: unknown; minResourceFee?: unknown; restorePreamble?: unknown; transactionData?: unknown; results?: unknown; latestLedger?: unknown }>("simulateTransaction", pedido, senal);
    if (typeof r.error === "string" && r.error) {
      const codigo = /Error\(Contract, #(\d{1,4})\)/.exec(r.error)?.[1];
      return { ok: false, motivo: "fallaria", detalle: r.error.slice(0, 200), ...(codigo ? { codigoContrato: Number(codigo) } : {}) };
    }
    if (r.restorePreamble) return { ok: false, motivo: "restaurar", detalle: "restaurar-aparte" };
    if (typeof r.transactionData !== "string" || !r.transactionData) throw new ErrorDeRed("rpc-sin-datos");
    // El RPC lo manda como texto; uno viejo, como número. Cero vale (una invocación sin recursos de pago).
    const minimo = r.minResourceFee === "0" || r.minResourceFee === 0 ? 0 : enteroPositivo(r.minResourceFee);
    if (minimo === null) throw new ErrorDeRed("rpc-sin-minimo");
    const resultados = Array.isArray(r.results) ? (r.results as Array<{ xdr?: unknown; auth?: unknown }>) : [];
    const primero = resultados[0];
    const auth = primero?.auth ?? [];
    if (!Array.isArray(auth) || !auth.every((a): a is string => typeof a === "string")) throw new ErrorDeRed("rpc-respuesta");
    return {
      ok: true,
      minResourceFee: minimo,
      datos: r.transactionData,
      auth,
      retorno: typeof primero?.xdr === "string" && primero.xdr ? primero.xdr : null,
      ledger: enteroPositivo(r.latestLedger),
    };
  }

  async ultimoLedger(): Promise<UltimoLedger> {
    const r = await this.llamar<{ sequence?: unknown; closeTime?: unknown; protocolVersion?: unknown }>("getLatestLedger");
    const secuencia = enteroPositivo(r.sequence);
    if (secuencia === null) throw new ErrorDeRed("rpc-sin-ledger");
    return { secuencia, cierreS: enteroPositivo(r.closeTime), protocolo: enteroPositivo(r.protocolVersion) };
  }

  async leerEntradas(claves: string[], senal?: AbortSignal): Promise<LecturaDeEntradas> {
    if (claves.length < 1 || claves.length > MAX_CLAVES || new Set(claves).size !== claves.length) throw new RangeError("claves");
    return lecturaDeEntradas(await this.llamar<RespuestaDeEntradas>("getLedgerEntries", { keys: claves }, senal), claves);
  }

  /**
   * Lee en todos los RPC a la vez, cada uno con el tope de su pedido. Cada lectura se mira apenas llega: una respuesta rota, o
   * una que `o.sirve` no toma, no cuenta. La primera que `o.basta` da por prueba se devuelve en el acto (las demás siguen su curso
   * y no se miran). Si no hay prueba, se espera a todos y se devuelve la junta: las entradas de cualquiera y el ledger más alto.
   * Si ninguno contesta con algo que sirva, lanza el error del último.
   */
  leerEnTodos(claves: string[], senal?: AbortSignal, o: OpcionesDeLectura = {}): Promise<LecturaDeEntradas> {
    if (claves.length < 1 || claves.length > MAX_CLAVES || new Set(claves).size !== claves.length) return Promise.reject(new RangeError("claves"));
    return new Promise((resolver, rechazar) => {
      let ultimo: unknown = new ErrorDeRed("sin-rpc");
      let junta: LecturaDeEntradas | null = null;
      let faltan = this.urls.length;
      let listo = false;
      const terminar = (): void => {
        if (listo || --faltan > 0) return;
        listo = true;
        if (junta) resolver(junta);
        else rechazar(ultimo);
      };
      if (faltan === 0) {
        rechazar(ultimo);
        return;
      }
      for (const url of this.urls) {
        this.uno<RespuestaDeEntradas>(url, "getLedgerEntries", { keys: claves }, senal)
          .then((q) => {
            if (listo) return;
            if (!q.ok) {
              ultimo = q.error;
              return;
            }
            let l: LecturaDeEntradas;
            try {
              l = lecturaDeEntradas(q.resultado, claves);
            } catch (e) {
              ultimo = e;
              return;
            }
            if (o.sirve && !o.sirve(l)) {
              ultimo = new ErrorDeRed("rpc-no-sirve");
              return;
            }
            if (o.basta?.(l)) {
              listo = true;
              resolver(l);
              return;
            }
            if (!junta) junta = { ledger: l.ledger, entradas: new Map(l.entradas) };
            else {
              for (const [k, e] of l.entradas) if (!junta.entradas.has(k)) junta.entradas.set(k, e);
              if (l.ledger > junta.ledger) junta = { ledger: l.ledger, entradas: junta.entradas };
            }
          })
          .catch((e: unknown) => {
            ultimo = e;
          })
          .finally(terminar);
      }
    });
  }

  archivadasDe(datos: string): string[] {
    return archivadasDe(datos);
  }

  async secuencia(cuenta: string, senal?: AbortSignal): Promise<bigint | null> {
    if (!StrKey.isValidEd25519PublicKey(cuenta)) throw new RangeError("cuenta");
    const clave = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(cuenta) as never) })).toXdr("base64");
    const leida = (await this.leerEntradas([clave], senal)).entradas.get(clave);
    if (!leida) return null;
    let datos: xdr.LedgerEntryData;
    try {
      datos = xdr.LedgerEntryData.fromXDR(leida.datos, "base64");
    } catch {
      throw new ErrorDeRed("rpc-respuesta");
    }
    if (datos.type !== "account") throw new ErrorDeRed("rpc-respuesta");
    const s = BigInt(String(datos.value.seqNum));
    if (s < 0n) throw new ErrorDeRed("rpc-respuesta");
    return s;
  }

  /**
   * Manda un sobre a los RPC en orden, como `RpcRed.enviar`: si uno se corta, tarda, da 429 o 5xx, prueba el siguiente, y un
   * error del propio RPC corta enseguida (un sobre rechazado no se le manda a otro). Dice `incierto` si un nodo anterior pudo
   * haberlo recibido: un 429 no, porque el nodo no lo tomó.
   */
  async enviar(xdrTx: string, senal?: AbortSignal): Promise<EnvioLlave> {
    let ultimo: unknown = new ErrorDeRed("sin-rpc");
    let incierto = false;
    for (const url of this.urls) {
      const r = await this.uno<{ status?: unknown; errorResultXdr?: unknown }>(url, "sendTransaction", { transaction: xdrTx }, senal);
      if (!r.ok) {
        if (r.propio) throw r.error;
        if (r.recibio) incierto = true;
        ultimo = r.error;
        continue;
      }
      // Un status que no se conoce (o que falta) es un ERROR sin código, y un ERROR cuyo resultado no se lee también queda sin
      // código: quien manda no lo toma como un rechazo definitivo.
      const s = r.resultado.status;
      const status = s === "PENDING" || s === "DUPLICATE" || s === "TRY_AGAIN_LATER" ? s : "ERROR";
      const codigo = s === "ERROR" && typeof r.resultado.errorResultXdr === "string" ? codigoDelRechazo(r.resultado.errorResultXdr) : undefined;
      return { status, ...(codigo ? { codigo } : {}), ...(incierto ? { incierto: true } : {}) };
    }
    throw ultimo;
  }

  /**
   * En qué quedó una transacción, preguntada a todos los RPC a la vez (con el tope de cada pedido, así uno colgado no suma su
   * espera a la de los demás). La primera en el orden de la lista que diga SUCCESS o FAILED decide. Un NOT_FOUND no (uno rezagado
   * puede no tenerla todavía): si ninguno la tiene, NOT_FOUND con la hora de cierre más nueva que dieron y lo que cubrió cada uno
   * (`ventanas`). Si ninguno contestó algo con sentido, lanza.
   */
  async consultar(hash: string, senal?: AbortSignal): Promise<ConsultaLlave> {
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new RangeError("hash");
    let ultimo: unknown = new ErrorDeRed("sin-rpc");
    let noEsta = false;
    let cierre: number | null = null;
    const ventanas: Array<{ desdeS: number; hastaS: number }> = [];
    type Respuesta = { status?: unknown; ledger?: unknown; envelopeXdr?: unknown; resultXdr?: unknown; resultMetaXdr?: unknown; latestLedgerCloseTime?: unknown; oldestLedgerCloseTime?: unknown };
    const todas = await Promise.all(this.urls.map((url) => this.uno<Respuesta>(url, "getTransaction", { hash }, senal)));
    for (const q of todas) {
      if (q.ok && (q.resultado.status === "SUCCESS" || q.resultado.status === "FAILED")) return this.encontrada(q.resultado.status, q.resultado);
    }
    for (const q of todas) {
      if (!q.ok) {
        ultimo = q.error;
        continue;
      }
      const r = q.resultado;
      if (r.status === "NOT_FOUND") {
        noEsta = true;
        const c = enteroPositivo(r.latestLedgerCloseTime);
        if (c !== null && (cierre === null || c > cierre)) cierre = c;
        const desde = enteroPositivo(r.oldestLedgerCloseTime);
        if (c !== null && desde !== null && desde <= c) ventanas.push({ desdeS: desde, hastaS: c });
        continue;
      }
      ultimo = new ErrorDeRed("rpc-respuesta");
    }
    if (!noEsta) throw ultimo;
    const completa = todas.every((q) => q.ok && q.resultado.status === "NOT_FOUND");
    return { status: "NOT_FOUND", ...(cierre !== null ? { cierreS: cierre } : {}), completa, ...(ventanas.length ? { ventanas } : {}) };
  }

  /** Una transacción que entró, con su ledger, el sobre que entró, lo que cobró la red y lo que devolvió su invocación. */
  private encontrada(status: "SUCCESS" | "FAILED", r: { ledger?: unknown; envelopeXdr?: unknown; resultXdr?: unknown; resultMetaXdr?: unknown }): ConsultaLlave {
    const retorno = status === "SUCCESS" ? retornoDeLaMeta(r.resultMetaXdr) : null;
    const ledger = enteroPositivo(r.ledger);
    let cobrado: number | undefined;
    if (typeof r.resultXdr === "string" && r.resultXdr) {
      try {
        const n = Number(xdr.TransactionResult.fromXDR(r.resultXdr, "base64").feeCharged);
        cobrado = Number.isSafeInteger(n) && n >= 0 ? n : undefined;
      } catch {
        cobrado = undefined;
      }
    }
    return {
      status,
      ...(ledger !== null ? { ledger } : {}),
      ...(typeof r.envelopeXdr === "string" && r.envelopeXdr ? { sobre: r.envelopeXdr } : {}),
      ...(cobrado !== undefined ? { feeCharged: cobrado } : {}),
      ...(retorno !== null ? { retorno } : {}),
    };
  }
}
