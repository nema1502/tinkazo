/**
 * Lo que el módulo de la llave le pide al RPC de la red, sin el portero: el último ledger (leído en dos nodos) y las
 * lecturas simuladas del control en vivo. JSON-RPC a mano con un `fetch` que se puede cambiar, como
 * `src/stellar/chequeo-red.ts`.
 *
 * Varios RPC en orden: si uno se corta, tarda de más, contesta un estado que no es 2xx (también un 4xx: un proxy mal puesto o
 * el límite de cuerpo de ese proveedor), algo que no se lee (también un `result` nulo o que no es un objeto), o un error de
 * JSON-RPC (un límite de uso, un método que ese nodo no tiene), se prueba el siguiente: eso es del nodo, no de la cuenta.
 * Si todos fallan, se corta al final. El error de una simulación (`simulateTransaction` que contesta con
 * su `error`) también puede ser del nodo (se le agotó el tiempo, está atrasado, la transacción cae fuera de su ventana), así
 * que también prueba el siguiente. Sale como `RespuestaDeLaRed` solo si es un error del contrato, que es igual en todos los
 * nodos, o si todos los nodos contestaron con un error.
 */
import { Account, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { plazoDe } from "./plazo";

/** Una cuenta cualquiera para simular: la simulación no firma ni gasta nada (la misma que usa `seals.ts`). */
export const CUENTA_DE_CONSULTA = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Un RPC que no contestó, o que contestó algo que no se puede leer: no dice nada de la cuenta. */
export class SinRespuestaDelRpc extends Error {
  constructor(detalle: string) {
    super(`rpc-${detalle}`);
    this.name = "SinRespuestaDelRpc";
  }
}

/**
 * La simulación corrió y falló (el `error` de `simulateTransaction`): un error del contrato, o el que dieron todos los nodos.
 * Lleva el texto que dio la red.
 */
export class RespuestaDeLaRed extends Error {
  readonly texto: string;
  constructor(texto: string) {
    super("rpc-respuesta");
    this.name = "RespuestaDeLaRed";
    this.texto = texto.slice(0, 500);
  }
}

/** Si el texto de una simulación es un error del contrato (`Error(Contract, #n)`): la corrida es la misma en todos los nodos. */
export const esErrorDelContrato = (texto: string): boolean => /Error\(Contract, #\d+\)/.test(texto);

/**
 * Lo que dice `revisar` del resultado de un nodo: que sirve (null), que es un error de ese nodo con su texto (se prueba el
 * siguiente, y si todos lo dan, sale como respuesta de la red), o que no se puede leer (se prueba el siguiente, y si nadie
 * contesta algo que sirva, es sin respuesta).
 */
export type JuicioDelNodo = null | { error: string } | { ilegible: string };

export interface LlamadorRpc {
  /**
   * Llama a `metodo` en los RPC, en orden, y devuelve el primer resultado que sirve. Con `revisar`, un resultado que es un
   * error del nodo o que no se lee prueba el siguiente (`JuicioDelNodo`).
   */
  llamar<T>(metodo: string, params: unknown, revisar?: (resultado: T) => JuicioDelNodo): Promise<T>;
  /**
   * Lo mismo, pero en paralelo: pregunta a `cuantos` nodos a la vez, y el que falla pasa al siguiente de la lista, hasta
   * juntar `cuantos` resultados que sirven, de nodos distintos. Devuelve los que juntó (al menos uno), en el orden en que
   * llegaron: si los demás no contestan, vale el que contestó. Sin ninguno, lanza como `llamar`.
   */
  llamarEnVarios?<T>(metodo: string, params: unknown, cuantos: number, revisar?: (resultado: T) => JuicioDelNodo): Promise<T[]>;
}

export interface OpcionesDelRpc {
  fetch?: typeof fetch;
  /** Cuánto se espera cada pedido, en milisegundos. */
  topeMs?: number;
}

/** Lo que dio un nodo: un resultado que sirve, un error del nodo con su texto, o algo que hace probar el siguiente. */
type Intento<T> = { tipo: "bien"; resultado: T } | { tipo: "error"; texto: string } | { tipo: "siguiente"; detalle: string };

export function crearLlamadorRpc(urls: readonly string[], o: OpcionesDelRpc = {}): LlamadorRpc {
  const lista = [...new Set(urls)];
  if (lista.length === 0) throw new Error("rpc-sin-direcciones");
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const topeMs = o.topeMs ?? 8000;
  const siguiente = (detalle: string): Intento<never> => ({ tipo: "siguiente", detalle });

  async function intentar<T>(url: string, metodo: string, params: unknown, revisar?: (resultado: T) => JuicioDelNodo): Promise<Intento<T>> {
    // El plazo cubre el pedido y la lectura del cuerpo, y su reloj se suelta al terminar con este nodo.
    const plazo = plazoDe(topeMs);
    let cuerpo: unknown;
    try {
      let r: Response;
      try {
        r = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params }), signal: plazo.signal });
      } catch {
        return siguiente("corte");
      }
      // Cualquier estado que no es 2xx es de ese nodo, también un 4xx (un proxy mal puesto, una ruta que cambió, el límite de
      // cuerpo de ese proveedor): el siguiente puede atender. Si todos fallan, se corta al final.
      if (!r.ok) return siguiente(`http-${r.status}`);
      try {
        cuerpo = await r.json();
      } catch {
        return siguiente("ilegible");
      }
    } finally {
      plazo.soltar();
    }
    if (typeof cuerpo !== "object" || cuerpo === null) return siguiente("ilegible");
    const c = cuerpo as { result?: unknown; error?: unknown };
    // Un error de JSON-RPC es del nodo (un límite, un método que no tiene): el siguiente puede contestar.
    if (c.error !== undefined && c.error !== null) {
      const codigo = (c.error as { code?: unknown }).code;
      return siguiente(`jsonrpc-${typeof codigo === "number" && Number.isSafeInteger(codigo) ? codigo : "error"}`);
    }
    // Un resultado que falta, es nulo o no es un objeto no se puede leer: lo contesta mal ese nodo.
    if (typeof c.result !== "object" || c.result === null) return siguiente(c.result === undefined ? "sin-resultado" : "resultado-ilegible");
    const resultado = c.result as T;
    const juicio = revisar ? revisar(resultado) : null;
    if (juicio !== null && "error" in juicio) return { tipo: "error", texto: juicio.error };
    if (juicio !== null) return siguiente(juicio.ilegible);
    return { tipo: "bien", resultado };
  }

  async function llamarEnVarios<T>(metodo: string, params: unknown, cuantos: number, revisar?: (resultado: T) => JuicioDelNodo): Promise<T[]> {
    let ultimo = "corte";
    const errores: string[] = [];
    const juntados: T[] = [];
    let proximo = 0;
    // `cuantos` a la vez, en paralelo: cada uno toma el nodo que sigue en la lista hasta que uno le contesta algo que sirve.
    // Con uno es la lista en orden.
    const uno = async (): Promise<void> => {
      while (proximo < lista.length) {
        const url = lista[proximo++] as string;
        const i = await intentar<T>(url, metodo, params, revisar);
        if (i.tipo === "bien") {
          juntados.push(i.resultado);
          return;
        }
        if (i.tipo === "error") {
          errores.push(i.texto);
          ultimo = "error-del-nodo";
        } else ultimo = i.detalle;
      }
    };
    await Promise.allSettled(Array.from({ length: Math.max(1, Math.min(cuantos, lista.length)) }, uno));
    if (juntados.length > 0) return juntados;
    if (errores.length === lista.length) throw new RespuestaDeLaRed(errores[errores.length - 1] ?? "error");
    throw new SinRespuestaDelRpc(ultimo);
  }

  return {
    llamar: async <T>(metodo: string, params: unknown, revisar?: (resultado: T) => JuicioDelNodo): Promise<T> => (await llamarEnVarios<T>(metodo, params, 1, revisar))[0] as T,
    llamarEnVarios,
  };
}

/** El último ledger que conocen los nodos leídos y cuándo se leyó (milisegundos de este reloj). */
export interface LecturaDelLedger {
  /** El mayor de los nodos leídos: con él se calcula el vencimiento de la firma, así un nodo atrasado no lo acorta. */
  ledger: number;
  /**
   * El menor: con él se decide que una firma ya venció (`no-entro`), así un nodo adelantado o equivocado no la da por
   * vencida antes de tiempo.
   */
  menor: number;
  leidoEn: number;
  /** La hora de cierre del más nuevo, en segundos, si el nodo la dice: con ella se sabe si el reloj del aparato está corrido. */
  cierre?: number;
}

/** Un número de ledger: un entero en el JSON, nunca un booleano, un texto ni una lista. */
const esLedger = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 1;

const ledgerLegible = (r: { sequence?: unknown }): JuicioDelNodo => (esLedger(r.sequence) ? null : { ilegible: "ledger-ilegible" });

/**
 * El último ledger, leído en dos nodos a la vez: el mayor para el vencimiento de la firma y el menor para decidir que ya
 * venció (`LecturaDelLedger`). Si el segundo no contesta, vale el primero para los dos. Un nodo que contesta algo que no es
 * un ledger prueba el siguiente. `leidoEn` es la hora de la primera lectura que sirve: desde ahí se cuentan los ledgers que
 * pasaron.
 */
export async function leerUltimoLedger(rpc: LlamadorRpc, ahora: () => number = Date.now): Promise<LecturaDelLedger> {
  let primera: number | null = null;
  const revisar = (r: { sequence?: unknown }): JuicioDelNodo => {
    const juicio = ledgerLegible(r);
    if (juicio === null && primera === null) primera = ahora();
    return juicio;
  };
  const lecturas = rpc.llamarEnVarios
    ? await rpc.llamarEnVarios<{ sequence?: unknown; closeTime?: unknown }>("getLatestLedger", {}, 2, revisar)
    : [await rpc.llamar<{ sequence?: unknown; closeTime?: unknown }>("getLatestLedger", {}, revisar)];
  const ledgers = lecturas.map((r) => r.sequence).filter(esLedger);
  if (ledgers.length === 0) throw new SinRespuestaDelRpc("ledger-ilegible");
  const cierre = Math.max(0, ...lecturas.map((r) => Number(r.closeTime)).filter((s) => Number.isSafeInteger(s) && s > 0));
  return { ledger: Math.max(...ledgers), menor: Math.min(...ledgers), leidoEn: primera ?? ahora(), ...(cierre > 0 ? { cierre } : {}) };
}

/** Lo que devolvió una simulación de solo lectura. */
export interface LecturaSimulada {
  /** Lo que devolvería la función: el XDR en base64 de su ScVal. */
  retorno: string;
  /**
   * Los datos de la transacción que armó la simulación (XDR en base64 de `SorobanTransactionData`), si vinieron: su huella
   * dice qué entradas leyó la corrida y, desde el protocolo 23, cuáles están archivadas (`archivedSorobanEntries`).
   */
  datos: string | null;
}

type Simulacion = { error?: unknown; results?: unknown; transactionData?: unknown };

/** Si un retorno es el XDR de un ScVal que se decodifica entero. */
function esScValLegible(retorno: string): boolean {
  try {
    xdr.ScVal.fromXdr(retorno, "base64");
    return true;
  } catch {
    return false;
  }
}

/**
 * Lo que dice una simulación de su nodo: un error del contrato sirve (es el mismo en todos), otro error es del nodo, y una
 * simulación sin `results[0].xdr` de texto, con un retorno que no se decodifica como ScVal, o con un `error` que no es
 * texto, no se puede leer. En los dos últimos casos se prueba el nodo siguiente: lo ilegible es de ese nodo, no de la cuenta.
 */
export function revisarSimulacion(s: Simulacion): JuicioDelNodo {
  if (s.error !== undefined && s.error !== null && typeof s.error !== "string") return { ilegible: "simulacion-error-ilegible" };
  if (typeof s.error === "string" && s.error !== "") return esErrorDelContrato(s.error) ? null : { error: s.error };
  const primero: unknown = Array.isArray(s.results) ? s.results[0] : undefined;
  const retorno = typeof primero === "object" && primero !== null ? (primero as { xdr?: unknown }).xdr : undefined;
  if (typeof retorno !== "string" || retorno === "") return { ilegible: "simulacion-sin-retorno" };
  return esScValLegible(retorno) ? null : { ilegible: "simulacion-retorno-ilegible" };
}

/**
 * Simula una llamada de solo lectura a `contrato`. Si la simulación falla con un error del contrato, o falla en todos los
 * nodos, lanza `RespuestaDeLaRed` con el texto del error: es lo único que la lanza. Un error del nodo prueba el siguiente.
 */
export async function simularConDatos(rpc: LlamadorRpc, passphrase: string, contrato: string, funcion: string, args: xdr.ScVal[] = [], revisar: (s: Simulacion) => JuicioDelNodo = revisarSimulacion): Promise<LecturaSimulada> {
  const tx = new TransactionBuilder(new Account(CUENTA_DE_CONSULTA, "0"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(Operation.invokeContractFunction({ contract: contrato, function: funcion, args }))
    .setTimeout(30)
    .build();
  const r = await rpc.llamar<Simulacion>("simulateTransaction", { transaction: tx.toXDR() }, revisar);
  if (typeof r.error === "string" && r.error !== "") throw new RespuestaDeLaRed(r.error);
  const primero: unknown = Array.isArray(r.results) ? r.results[0] : undefined;
  const retorno = typeof primero === "object" && primero !== null ? (primero as { xdr?: unknown }).xdr : undefined;
  if (typeof retorno !== "string" || retorno === "") throw new SinRespuestaDelRpc("simulacion-sin-retorno");
  return { retorno, datos: typeof r.transactionData === "string" && r.transactionData !== "" ? r.transactionData : null };
}

/** Lo mismo, solo con lo que devolvería la función (el XDR en base64 de su ScVal). */
export async function simularLectura(rpc: LlamadorRpc, passphrase: string, contrato: string, funcion: string, args: xdr.ScVal[] = []): Promise<string> {
  return (await simularConDatos(rpc, passphrase, contrato, funcion, args)).retorno;
}
