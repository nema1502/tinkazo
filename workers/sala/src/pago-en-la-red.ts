/**
 * Le pregunta a la red si el pago de un premio en camino entró, y si no, si todavía puede entrar (issue 804). De esto depende que un
 * premio se pueda mandar de nuevo, así que la regla es una sola: **nunca dos pagos**. Corre en el Worker y no en el objeto de la sala,
 * que mientras tanto sigue atendiendo.
 *
 * Un pago **no puede entrar nunca más** cuando se cumplen las dos cosas, leídas en la red:
 *
 * 1. La red ya cerró un bloque con hora posterior a la hora límite del pago. Las horas de los bloques nunca bajan, y uno que cierra justo
 *    a la hora límite todavía lo acepta.
 * 2. El pago no está en ningún bloque. Lo dice dos veces seguidas un nodo que guarda la historia completa desde antes de que se apartó, o
 *    la secuencia de la cuenta que paga, leída en un bloque posterior a la hora límite, que sigue por debajo de la del pago: entrar la
 *    habría gastado.
 *
 * Que un nodo no tenga el pago no alcanza: puede estar atrasado, o no guardar esos bloques. Uno que cumple las dos cosas ya es la prueba,
 * y en la red principal se le piden a dos distintos, por si uno contesta mal. Si lo prueba uno solo, porque el otro está caído, atrasado o
 * sin la historia, la respuesta es `uno-dice-nunca`: el premio no se suelta solo, y sí cuando además quien organiza confirma que a quien
 * ganó no le llegó (`premios.ts`). Si no lo prueba ninguno, o uno muestra que el pago entró, la respuesta es `no-se-sabe` y el premio
 * sigue en camino, confirme quien confirme.
 *
 * En la red de prueba hay una sola dirección y no hay plata de verdad: ahí alcanza con ese nodo, y con el reloj de la sala.
 *
 * Que el pago entró, bien o mal, alcanza con que lo muestre uno, si el otro no lo contradice: lo está leyendo en un bloque cerrado, y eso
 * es final. Si entró bien no sale ningún pago más, y si falló gastó su secuencia y no puede entrar otra vez. Pedirle lo mismo a los dos
 * dejaría trabado un pago que se sabe que falló cada vez que un nodo no contesta.
 *
 * El pago viaja envuelto en otra transacción, la del servicio de comisiones. La red lo encuentra igual por su propia huella.
 */
import { StrKey, xdr } from "@stellar/stellar-sdk/base";
import { type LimiteDelPago, type RedDelPago, pagaEsePremio } from "./pago-armado";

/**
 * `entro`: movió la plata. `fallo`: entró y no movió nada, y ya no puede volver a entrar. `nunca`: no entró ni puede entrar.
 * `uno-dice-nunca`: lo mismo, probado por menos nodos de los que hacen falta y sin que ninguno lo contradiga.
 */
export type LoQueDiceLaRed = "entro" | "fallo" | "nunca" | "uno-dice-nunca" | "no-se-sabe";

/** Lo que dice la red junta, y lo que dijo cada nodo, en el orden de las direcciones. */
export interface LoQueSeVio {
  dijo: LoQueDiceLaRed;
  nodos: LoQueDiceUnNodo[];
}

/**
 * Lo que dice un solo nodo. Lo que no prueba nada dice por qué, para el registro: `rechazo-` con el código de su respuesta, `no-contesta`,
 * `no-se-entiende`, `todavia-puede` (el último bloque que vio no pasó la hora límite), `sin-historia`, `sin-hora` (del pago se sabe solo
 * la huella) y `otro-pago` (entró, y no es el de ese premio).
 */
export type LoQueDiceUnNodo =
  | "entro"
  | "fallo"
  | "nunca"
  | `rechazo-${number}`
  | "no-contesta"
  | "no-se-entiende"
  | "todavia-puede"
  | "sin-historia"
  | "sin-hora"
  | "otro-pago";

/** El pago por el que se pregunta. Sin `limite` se apartó solo con su huella: se puede saber si entró, pero no que ya no puede. */
export interface PagoPorMirar {
  tx: string;
  limite: LimiteDelPago | null;
  /**
   * El premio que ese pago tiene que haber pagado, si la sala no lo leyó antes de que saliera: que haya entrado no alcanza, porque la huella
   * puede ser la de cualquier otro pago. Sin destino o sin monto no hay con qué compararlo.
   */
  premio?: { red: RedDelPago; destino: string | null; monto: string | null };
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

/** El nodo contestó, pero no con un resultado. */
class NodoRechaza extends Error {
  constructor(readonly codigo: number) {
    super("rpc sin respuesta");
  }
}

/** Una pregunta a un nodo. Lanza si no contesta con un resultado. */
async function preguntar(rpc: string, method: string, params: object, signal: AbortSignal, f: typeof fetch): Promise<Respuesta> {
  const r = await f(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal });
  if (!r.ok) throw new NodoRechaza(r.status);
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

/** Le pregunta a un solo nodo. */
async function segunUnNodo(rpc: string, { tx, limite, premio }: PagoPorMirar, f: typeof fetch): Promise<LoQueDiceUnNodo> {
  try {
    const signal = AbortSignal.timeout(TOPE_MS);
    for (let vez = 1; ; vez++) {
      const r = await preguntar(rpc, "getTransaction", { hash: tx }, signal, f);
      if (r.status === "SUCCESS" || r.status === "FAILED") {
        // Sin venir envuelto, la respuesta tiene que ser la de esta huella.
        if (r.feeBump !== true && r.txHash !== undefined && r.txHash !== tx) return "no-se-entiende";
        if (r.status === "FAILED") return "fallo";
        return premio === undefined || pagaEsePremio(r.envelopeXdr, premio) ? "entro" : "otro-pago";
      }
      const cierre = entero(r.latestLedgerCloseTime);
      const bloque = entero(r.latestLedger);
      if (r.status !== "NOT_FOUND" || cierre === null || bloque === null) return "no-se-entiende";
      if (limite === null) return "sin-hora";
      if (cierre <= limite.vence) return "todavia-puede";
      const historia = entero(r.oldestLedgerCloseTime);
      if (historia === null || historia > limite.vence - HISTORIA_S) {
        const secuencia = await secuenciaDe(rpc, limite.origen, bloque, signal, f);
        return secuencia !== null && secuencia < BigInt(limite.secuencia) ? "nunca" : "sin-historia";
      }
      // El nodo busca el pago y recién después lee la hora de su último bloque: si se puso al día en el medio, el pago puede estar en uno
      // que todavía no miró. Con la segunda respuesta ya lo buscó en todos.
      if (vez === 2) return "nunca";
    }
  } catch (e) {
    return e instanceof NodoRechaza ? `rechazo-${e.codigo}` : "no-contesta";
  }
}

/** Le pregunta a todos los nodos a la vez y junta lo que dicen. `hacenFalta` es cuántos tienen que probar que ya no puede entrar. Nunca lanza. */
export async function mirarElPago(pago: PagoPorMirar, rpcs: readonly string[], hacenFalta: number, f: typeof fetch): Promise<LoQueSeVio> {
  // La misma dirección dos veces es un solo nodo.
  const direcciones = [...new Set(rpcs.map((rpc) => rpc.replace(/\/+$/, "")))];
  const dicen = await Promise.all(direcciones.map((rpc) => segunUnNodo(rpc, pago, f)));
  const [entro, fallo] = [dicen.includes("entro"), dicen.includes("fallo")];
  const nunca = dicen.filter((d) => d === "nunca").length;
  const juntos = (): LoQueDiceLaRed => {
    if (entro || fallo) return (entro && fallo) || nunca > 0 ? "no-se-sabe" : entro ? "entro" : "fallo";
    if (nunca === 0) return "no-se-sabe";
    return nunca >= hacenFalta ? "nunca" : "uno-dice-nunca";
  };
  return { dijo: juntos(), nodos: dicen };
}
