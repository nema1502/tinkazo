/**
 * Le pregunta a la red si el pago de un premio en camino entró, y si no, si todavía puede entrar (issue 804). De esto depende que un
 * premio se pueda mandar de nuevo, así que la regla es una sola: **nunca dos pagos**. Corre en el Worker y no en el objeto de la sala,
 * que mientras tanto sigue atendiendo.
 *
 * Un pago **no puede entrar nunca más** cuando se cumplen las dos cosas, leídas en la red:
 *
 * 1. La red ya cerró un bloque con hora posterior a la hora límite del pago. Las horas de los bloques solo suben, y uno que cierra justo
 *    a la hora límite todavía lo acepta.
 * 2. El pago no está en ningún bloque. Lo dice un nodo que guarda la historia completa desde antes de que se apartó, o la secuencia de la
 *    cuenta que paga, leída en un bloque posterior a la hora límite, que sigue por debajo de la del pago: entrar la habría gastado.
 *
 * Y lo tienen que decir dos nodos distintos. Que un nodo no tenga el pago no alcanza: puede estar atrasado, o no guardar esos bloques.
 *
 * Con un nodo caído, atrasado, sin la historia, que no se entiende o que contradice al otro, la respuesta es `no-se-sabe` y el premio
 * sigue en camino. Que el pago entró bien alcanza con que lo muestre uno, si el otro no lo contradice: con eso no sale ningún pago más.
 *
 * El pago viaja envuelto en otra transacción, la del servicio de comisiones. La red lo encuentra igual por su propia huella.
 */
import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import type { LimiteDelPago } from "./pago-armado";

/** `entro`: movió la plata. `fallo`: entró y no movió nada, y ya no puede volver a entrar. `nunca`: no entró ni puede entrar. */
export type LoQueDiceLaRed = "entro" | "fallo" | "nunca" | "no-se-sabe";

/** El pago por el que se pregunta. Sin `limite` se apartó solo con su huella: se puede saber si entró, pero no que ya no puede. */
export interface PagoPorMirar {
  tx: string;
  limite: LimiteDelPago | null;
}

/** Lo que se espera a cada nodo, con todas sus preguntas. */
const TOPE_MS = 5_000;
/**
 * Desde cuánto antes de la hora límite tiene que guardar la historia un nodo, en segundos. La sala no aparta un pago que viva más de seis
 * minutos (`VIDA_DE_UN_PAGO_MS`): diez cubren desde antes de que se apartó.
 */
const HISTORIA_S = 600;

type Respuesta = Record<string, unknown>;

/** Un número entero y positivo, escrito como número o como texto: los nodos mandan las horas de las dos formas. */
function entero(x: unknown): number | null {
  const n = typeof x === "string" && /^\d{1,15}$/.test(x) ? Number(x) : x;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Una pregunta a un nodo. Lanza si no contesta con un resultado. */
async function preguntar(rpc: string, method: string, params: object, signal: AbortSignal, f: typeof fetch): Promise<Respuesta> {
  const r = await f(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal });
  if (!r.ok) throw new Error("rpc sin respuesta");
  const { result, error } = (await r.json()) as { result?: unknown; error?: unknown };
  if (error !== undefined || !result || typeof result !== "object") throw new Error("rpc con error");
  return result as Respuesta;
}

/** La secuencia de esa cuenta en el bloque `desde` o en uno posterior. `null` si no se pudo leer ahí. */
async function secuenciaDe(rpc: string, cuenta: string, desde: number, signal: AbortSignal, f: typeof fetch): Promise<bigint | null> {
  const accountId = xdr.PublicKey.publicKeyTypeEd25519(new xdr.Uint256Bytes(StrKey.decodeEd25519PublicKey(cuenta)));
  const clave = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId })).toXdr("base64");
  const r = await preguntar(rpc, "getLedgerEntries", { keys: [clave] }, signal, f);
  const bloque = entero(r.latestLedger);
  const entrada = Array.isArray(r.entries) ? (r.entries[0] as { key?: unknown; xdr?: unknown } | undefined) : undefined;
  // Detrás de una dirección puede haber varios servidores: este tiene que haber visto al menos lo mismo que el que contestó por el pago.
  if (bloque === null || bloque < desde || entrada?.key !== clave || typeof entrada.xdr !== "string") return null;
  const datos = xdr.LedgerEntryData.fromXdr(entrada.xdr, "base64");
  return datos.type === "account" ? BigInt(datos.account.seqNum) : null;
}

/** Lo que dice un solo nodo. Con cualquier cosa que no se entienda, `no-se-sabe`. */
async function segunUnNodo(rpc: string, { tx, limite }: PagoPorMirar, f: typeof fetch): Promise<LoQueDiceLaRed> {
  try {
    const signal = AbortSignal.timeout(TOPE_MS);
    const r = await preguntar(rpc, "getTransaction", { hash: tx }, signal, f);
    if (r.status === "SUCCESS" || r.status === "FAILED") {
      // Sin venir envuelto, la respuesta tiene que ser la de esta huella.
      if (r.feeBump !== true && r.txHash !== undefined && r.txHash !== tx) return "no-se-sabe";
      return r.status === "SUCCESS" ? "entro" : "fallo";
    }
    const cierre = entero(r.latestLedgerCloseTime);
    const bloque = entero(r.latestLedger);
    if (r.status !== "NOT_FOUND" || limite === null || cierre === null || bloque === null || cierre <= limite.vence) return "no-se-sabe";
    const historia = entero(r.oldestLedgerCloseTime);
    if (historia !== null && historia <= limite.vence - HISTORIA_S) return "nunca";
    const secuencia = await secuenciaDe(rpc, limite.origen, bloque, signal, f);
    return secuencia !== null && secuencia < BigInt(limite.secuencia) ? "nunca" : "no-se-sabe";
  } catch {
    return "no-se-sabe";
  }
}

/** Le pregunta a todos los nodos a la vez y junta lo que dicen. Nunca lanza. */
export async function mirarElPago(pago: PagoPorMirar, rpcs: readonly string[], f: typeof fetch): Promise<LoQueDiceLaRed> {
  // La misma dirección dos veces es un solo nodo.
  const nodos = [...new Set(rpcs.map((rpc) => rpc.replace(/\/+$/, "")))];
  const dicen = await Promise.all(nodos.map((rpc) => segunUnNodo(rpc, pago, f)));
  if (dicen.includes("entro")) return dicen.includes("fallo") || dicen.includes("nunca") ? "no-se-sabe" : "entro";
  if (dicen.length < 2) return "no-se-sabe";
  if (dicen.every((d) => d === "fallo")) return "fallo";
  return dicen.every((d) => d === "nunca") ? "nunca" : "no-se-sabe";
}
