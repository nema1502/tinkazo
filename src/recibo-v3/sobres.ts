import { Address, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk";
import type { CloseArgs, FirstSeal, OpenArgs, SealArgs } from "../protocol/v3/evento";
import { leer, leerCampos } from "../stellar/v3/codigo";
import { APERTURA, PRIMERA_TANDA, SELLO, type Tipo, type Valores } from "../stellar/v3/forma";
import { leerAviso, type AvisoV3 } from "../stellar/v3/avisos";

/**
 * Los argumentos de una llamada, sacados de su transacción (docs/protocolo-v3.md §13.2, paso 2).
 *
 * El sobre ata sus argumentos: con la frase de la red da el hash de la transacción, y otro sobre da otro. El resultado también: la
 * red guarda el SHA-256 del valor devuelto y los avisos. Acá se leen los dos y se rehacen esos dos hashes. Que la transacción
 * entró y salió bien no sale de acá: lo dice el historial.
 */

const aHex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Los argumentos de una llamada sin la hora del bloque ni el número de sala, que no van en el sobre. */
export type AperturaDelSobre = Omit<OpenArgs, "time" | "room">;
export type SelloDelSobre = Omit<SealArgs, "time"> & { readonly id: string };
export type CierreDelSobre = Omit<CloseArgs, "time"> & { readonly id: string };

export type LlamadaDelSobre =
  | { readonly metodo: "open"; readonly args: AperturaDelSobre }
  | { readonly metodo: "seal"; readonly args: SelloDelSobre }
  | { readonly metodo: "close"; readonly args: CierreDelSobre }
  /** Una llamada directa al contrato que no abre, no sella y no cierra, o con argumentos que no se entienden. */
  | { readonly metodo: "otra" };

export interface SobreLeido {
  /** El hash de la transacción y el de la de adentro, si otra cuenta pagó la comisión envolviéndola. */
  readonly hashes: readonly string[];
  /** La llamada, si es la operación de la transacción y va directo al contrato. `null` si vino de otra forma. */
  readonly llamada: LlamadaDelSobre | null;
  /** Llama a algún contrato, a este o a otro que por dentro lo pudo llamar. Un pago no llama a ninguno. */
  readonly aUnContrato: boolean;
  /** Campos que vinieron en los argumentos y esta versión no conoce. El contrato los ignora (§9.5). */
  readonly deMas: readonly string[];
}

/** El texto corto. El contrato no mira que sea texto: lo que no se entiende se lee con reemplazo (§11). */
function textoCorto(campos: xdr.ScVal): string {
  const fila = campos.type === "scvMap" ? (campos.map ?? []).find((f) => f.key.type === "scvSymbol" && f.key.sym.toString() === "meta") : undefined;
  return fila?.val.type === "scvString" ? new TextDecoder().decode(Uint8Array.from(fila.val.str.bytes)) : "";
}

class NoSeEntiende extends Error {}

/** Todos los campos de la tabla. Falta uno solo y no se entiende, salvo la firma anterior, que puede faltar. */
function estructura(tabla: { readonly [campo: string]: Tipo }, valor: xdr.ScVal, deMas: string[]): { readonly [campo: string]: unknown } {
  const leida = leerCampos(tabla, valor);
  if (leida === null) throw new NoSeEntiende();
  deMas.push(...Object.keys(leida.otros));
  const campos: { [campo: string]: unknown } = { ...leida.campos };
  if (campos.meta === undefined) campos.meta = textoCorto(valor);
  if ("prevSignature" in campos) campos.prevSignature ??= null;
  for (const [campo, x] of Object.entries(campos)) {
    if (x === undefined || (x === null && campo !== "listLock" && campo !== "prevSignature")) throw new NoSeEntiende();
  }
  return campos;
}

function suelto<T extends Tipo>(tipo: T, valor: xdr.ScVal | undefined): Valores[T] {
  const x = valor && leer(tipo, valor);
  if (x === undefined || x === null) throw new NoSeEntiende();
  return x as Valores[T];
}

function llamadaDe(metodo: string, args: readonly xdr.ScVal[], deMas: string[]): LlamadaDelSobre {
  try {
    const [a, b, c, d, e] = args;
    if (metodo === "open" && args.length === 5 && c && d) {
      const first = d.type === "scvVoid" ? null : (estructura(PRIMERA_TANDA, d, deMas) as unknown as FirstSeal);
      const setup = estructura(APERTURA, c, deMas) as unknown as Omit<AperturaDelSobre, "organizer" | "key" | "first" | "validUntil">;
      return { metodo, args: { ...setup, organizer: suelto("cuenta", a), key: suelto("huella", b), first, validUntil: suelto("u64", e) } };
    }
    if (metodo === "seal" && args.length === 4 && d) {
      const sello = estructura(SELLO, d, deMas) as unknown as Omit<SelloDelSobre, "by" | "id" | "batch">;
      return { metodo, args: { ...sello, by: suelto("cuenta", a), id: suelto("huella", b), batch: suelto("u32", c) } };
    }
    if (metodo === "close" && args.length === 5) {
      return { metodo, args: { by: suelto("cuenta", a), id: suelto("huella", b), openedAt: suelto("u64", c), batches: suelto("u32", d), absent: suelto("lineas", e) } };
    }
  } catch (error) {
    if (!(error instanceof NoSeEntiende)) throw error;
  }
  return { metodo: "otra" };
}

/** Lee un sobre en base64 y rehace su hash con la frase de la red. `null` si no es una transacción. */
export function leerSobre(sobre: string, frase: string, contrato: string): SobreLeido | null {
  try {
    const tx = TransactionBuilder.fromXDR(sobre, frase);
    const interior = "innerTransaction" in tx ? tx.innerTransaction : tx;
    const hashes = [...new Set([aHex(tx.hash()), aHex(interior.hash())])];
    const deMas: string[] = [];
    const op = interior.operations[0];
    let llamada: LlamadaDelSobre | null = null;
    if (interior.operations.length === 1 && op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract") {
      const { contractAddress, functionName, args } = op.func.invokeContract;
      if (Address.fromScAddress(contractAddress).toString() === contrato) llamada = llamadaDe(functionName.toString(), args, deMas);
    }
    return { hashes, llamada, aUnContrato: interior.operations.some((o) => o.type === "invokeHostFunction"), deMas };
  } catch {
    return null;
  }
}

export interface ResultadoLeido {
  /** El hash que la red guarda de este resultado. */
  readonly hash: string;
  /** Los avisos del contrato, en su orden. Los de otros contratos de la misma transacción no van. */
  readonly avisos: readonly AvisoV3[];
}

/** Lee los bytes del resultado de una transacción. `null` si no son eso. */
export function leerResultado(resultado: string, contrato: string, tx: Pick<OrigenDeLaTransaccion, "hash" | "bloque">): ResultadoLeido | null {
  try {
    const imagen = xdr.InvokeHostFunctionSuccessPreImage.fromXDR(resultado, "base64");
    const avisos = imagen.events.flatMap((e, i) => {
      if (e.type.name !== "contract" || e.contractId === null || Address.contract(e.contractId.value).toString() !== contrato) return [];
      const { topics, data } = e.body.v0;
      const aviso = leerAviso({
        id: `${i}`,
        txHash: tx.hash,
        ledger: tx.bloque ?? 0,
        topic: topics.map((t) => t.toXDR("base64")),
        value: data.toXDR("base64"),
      });
      return aviso ? [aviso] : [];
    });
    return { hash: aHex(hash(imagen.toXDR())), avisos };
  } catch {
    return null;
  }
}

interface OrigenDeLaTransaccion {
  readonly hash: string;
  readonly bloque?: number | undefined;
}

export interface ResultadoDeLaRed {
  /** Los bytes que van al recibo, en base64. */
  readonly resultado: string;
  /** El hash que guardó la red. Es el del resultado: si no lo fuera, esto da `null`. */
  readonly hash: string;
}

/**
 * De lo que contesta el RPC por una transacción que salió bien (`resultXdr` y `resultMetaXdr`), los bytes que van al recibo. La red
 * guarda los avisos unos 7 días, así que se piden y se guardan esa misma noche. `null` si no se pudo, o si los bytes no dan el hash.
 */
export function resultadoDeLaRed(resultXdr: string, resultMetaXdr: string): ResultadoDeLaRed | null {
  try {
    const guardado = hashDelResultado(resultXdr);
    const meta = xdr.TransactionMeta.fromXDR(resultMetaXdr, "base64");
    if (meta.type !== "v4" || guardado === null) return null;
    const returnValue = meta.v4.sorobanMeta?.returnValue;
    const events = meta.v4.operations[0]?.events;
    if (!returnValue || !events) return null;
    const imagen = new xdr.InvokeHostFunctionSuccessPreImage({ returnValue, events });
    return aHex(hash(imagen.toXDR())) === guardado ? { resultado: imagen.toXDR("base64"), hash: guardado } : null;
  } catch {
    return null;
  }
}

/** El hash del valor devuelto y los avisos, como quedó en el resultado de la transacción. `null` si no salió bien. */
export function hashDelResultado(resultXdr: string): string | null {
  try {
    const { result } = xdr.TransactionResult.fromXDR(resultXdr, "base64");
    const deOperaciones =
      result.type === "txSuccess" ? result.results : result.type === "txFeeBumpInnerSuccess" && result.innerResultPair.result.result.type === "txSuccess" ? result.innerResultPair.result.result.results : [];
    const op = deOperaciones[0];
    if (op?.type !== "opInner" || op.tr.type !== "invokeHostFunction") return null;
    const r = op.tr.invokeHostFunctionResult;
    return r.type === "invokeHostFunctionSuccess" ? aHex(r.success.value) : null;
  } catch {
    return null;
  }
}
