import { Address, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk";
import { hashDelResultado, leerSobre } from "../../recibo-v3/sobres";
import type { TransaccionVista } from "../../recibo-v3/tipos";
import { senalConPlazo } from "../../senal-con-plazo";
import { HORIZON_URLS } from "../config";
import { pedirRpc, type RedV3 } from "./contrato";

/**
 * Lo que dice de un evento alguien de afuera del recibo: sus transacciones, el código que corre el contrato y, si el recibo no trae el
 * cierre, cuál fue (docs/protocolo-v3.md §13.2).
 *
 * Primero se le pregunta al historial de la red (Horizon), que guarda algo más de un año, y si no contesta o no la tiene, a los nodos
 * (RPC), que guardan unos 7 días. De ninguno se cree el contenido: el sobre se comprueba por su hash en `src/recibo-v3`. Lo que sí se
 * les cree es que la transacción entró, en qué bloque y a qué hora, como en la v2 (docs/amenazas.md).
 *
 * Nada de acá lanza. Lo que no se pudo mirar es `null`, y nunca quiere decir que no existe.
 */

const PLAZO_MS = 8_000;
const INTENTOS = 2;
const ESPERA_MS = 600;
/** Lo que se espera al historial antes de preguntarle también a un nodo. Colgado del todo tarda más de un cuarto de minuto por transacción. */
const PACIENCIA_MS = 3_000;
/** Una transacción de estas pesa unos 20 KB. Una respuesta muchísimo más grande no se lee. */
const MAX_LETRAS = 4_000_000;

const aHex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
type Campos = { readonly [campo: string]: unknown };
const esObjeto = (x: unknown): x is Campos => typeof x === "object" && x !== null && !Array.isArray(x);

/** Un pedido al historial, ya leído como JSON. `null` si no se pudo o si contestó que no la tiene. */
async function pedir(direccion: string): Promise<Campos | null> {
  for (let i = 0; i < INTENTOS; i++) {
    if (i > 0) await new Promise((listo) => setTimeout(listo, ESPERA_MS * i));
    try {
      const r = await fetch(direccion, { signal: senalConPlazo(PLAZO_MS) });
      // Un límite de pedidos o una falla del servidor se vuelve a pedir. Que no la tenga no cambia por preguntar otra vez.
      if (r.status === 429 || r.status === 408 || r.status >= 500) continue;
      if (!r.ok) return null;
      const texto = await r.text();
      const leido: unknown = texto.length > MAX_LETRAS ? null : JSON.parse(texto);
      return esObjeto(leido) ? leido : null;
    } catch {
      /* se cortó: otra vez */
    }
  }
  return null;
}

const HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const segundosDe = (x: unknown): bigint | null => {
  const ms = typeof x === "string" && HORA.test(x) ? Date.parse(x) : NaN;
  return Number.isFinite(ms) && ms > 0 ? BigInt(Math.floor(ms / 1000)) : null;
};
const bloqueDe = (x: unknown): number | null => (typeof x === "number" && Number.isSafeInteger(x) && x > 0 ? x : null);
/** El hash de una de las dos transacciones, si otra cuenta pagó la comisión envolviéndola. */
const suHash = (x: unknown): unknown => (esObjeto(x) ? x.hash : undefined);

/** Una transacción como la da Horizon. `null` si no habla de la que se pidió o si le falta algo. */
export function leerDeHorizon(r: Campos, pedido: string): TransaccionVista | null {
  const bloque = bloqueDe(r.ledger);
  const hora = segundosDe(r.created_at);
  if (typeof r.successful !== "boolean" || bloque === null || hora === null) return null;
  if (![r.hash, suHash(r.inner_transaction), suHash(r.fee_bump_transaction)].includes(pedido)) return null;
  return {
    salioBien: r.successful,
    bloque,
    hora,
    ...(typeof r.envelope_xdr === "string" ? { sobre: r.envelope_xdr } : {}),
    hashDelResultado: typeof r.result_xdr === "string" ? hashDelResultado(r.result_xdr) : null,
  };
}

/** La misma, como la da un nodo. No repite el hash: quien la usa lo comprueba con su sobre. */
export function leerDelNodo(r: Campos): TransaccionVista | null {
  if (r.status !== "SUCCESS" && r.status !== "FAILED") return null;
  const bloque = bloqueDe(r.ledger);
  const hora = typeof r.createdAt === "string" && /^[1-9]\d{0,15}$/.test(r.createdAt) ? BigInt(r.createdAt) : null;
  if (bloque === null || hora === null) return null;
  return {
    salioBien: r.status === "SUCCESS",
    bloque,
    hora,
    ...(typeof r.envelopeXdr === "string" ? { sobre: r.envelopeXdr } : {}),
    hashDelResultado: typeof r.resultXdr === "string" ? hashDelResultado(r.resultXdr) : null,
  };
}

/** Una transacción por su hash, o `null` si nadie la tiene o nadie contestó. */
export async function verTransaccion(red: RedV3, elHash: string): Promise<TransaccionVista | null> {
  const delHistorial = pedir(`${HORIZON_URLS[red.red]}/transactions/${elHash}`).then((r) => r && leerDeHorizon(r, elHash));
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tarda = new Promise<null>((listo) => (reloj = setTimeout(() => listo(null), PACIENCIA_MS)));
  const vista = await Promise.race([delHistorial, tarda]);
  clearTimeout(reloj);
  if (vista) return vista;
  const delNodo = await pedirRpc(red, "getTransaction", { hash: elHash }).catch(() => null);
  // Si el nodo tampoco la tiene, queda lo que conteste el historial, que puede estar lento y no caído.
  return (delNodo && leerDelNodo(delNodo)) ?? delHistorial;
}

/** De a cuántas a la vez: una sala entera abre el mismo enlace por la misma conexión. */
const A_LA_VEZ = 4;

/** Las transacciones que se pudieron ver, por su hash. Si `corte` termina antes, las que hayan llegado hasta ahí. */
export async function verTransacciones(red: RedV3, hashes: readonly string[], corte?: Promise<void>): Promise<Map<string, TransaccionVista>> {
  const vistas = new Map<string, TransaccionVista>();
  const faltan = [...new Set(hashes)];
  const otra = async (): Promise<void> => {
    for (let h = faltan.shift(); h !== undefined; h = faltan.shift()) {
      const v = await verTransaccion(red, h);
      if (v) vistas.set(h, v);
    }
  };
  const todas = Promise.all(Array.from({ length: A_LA_VEZ }, otra));
  await (corte ? Promise.race([todas, corte]) : todas);
  // Lo que no se pidió todavía ya no hace falta.
  faltan.length = 0;
  return new Map(vistas);
}

/* ------------------------------------------------------ el código del contrato */

/** La transacción que creó el contrato, con su sobre. */
export interface Creacion {
  readonly tx: string;
  readonly envelope: string;
}

/**
 * El código que corre el contrato: el sha256 de su `.wasm`, u `otro` si no corre uno propio. Sale de lo que la red guarda de él. Si no lo
 * tiene a mano, alcanza con la transacción que lo creó, porque el contrato no tiene cómo cambiar su código (§13.2, paso 1): su sobre lo
 * trae el historial, y se comprueba con el hash que está en la lista. `null` si no se pudo mirar ninguna de las dos.
 */
export async function codigoDelContrato(red: RedV3, creacion?: Pick<Creacion, "tx">): Promise<string | "otro" | null> {
  try {
    const contract = new Address(red.contractId).toScAddress();
    const clave = new xdr.LedgerKeyContractData({ contract, key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent });
    const r = await pedirRpc(red, "getLedgerEntries", { keys: [xdr.LedgerKey.contractData(clave).toXDR("base64")] });
    const entrada: unknown = Array.isArray(r.entries) ? r.entries[0] : undefined;
    if (esObjeto(entrada) && typeof entrada.xdr === "string") {
      const dato = xdr.LedgerEntryData.fromXDR(entrada.xdr, "base64");
      if (dato.type !== "contractData" || dato.contractData.val.type !== "scvContractInstance") return "otro";
      const { executable } = dato.contractData.val.instance;
      return executable.type === "contractExecutableWasm" ? aHex(executable.wasmHash.value) : "otro";
    }
  } catch {
    /* no contestó, o contestó algo que no se entiende: queda la transacción que lo creó */
  }
  if (!creacion) return null;
  const vista = await verTransaccion(red, creacion.tx);
  return vista?.salioBien && vista.sobre !== undefined ? codigoDeLaCreacion({ tx: creacion.tx, envelope: vista.sobre }, red) : null;
}

/** Con qué código nació ese contrato, según su propia transacción. `null` si no es la que lo creó. */
export function codigoDeLaCreacion({ tx, envelope }: Creacion, red: Pick<RedV3, "contractId" | "passphrase">): string | null {
  try {
    const leida = TransactionBuilder.fromXDR(envelope, red.passphrase);
    const interior = "innerTransaction" in leida ? leida.innerTransaction : leida;
    const op = interior.operations[0];
    if (!([leida, interior].some((t) => aHex(t.hash()) === tx) && interior.operations.length === 1 && op?.type === "invokeHostFunction")) return null;
    if (op.func.type !== "hostFunctionTypeCreateContractV2") return null;
    const { contractIdPreimage, executable } = op.func.createContractV2;
    if (executable.type !== "contractExecutableWasm") return null;
    const networkId = hash(new TextEncoder().encode(red.passphrase));
    const imagen = xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({ networkId, contractIdPreimage }));
    return Address.contract(hash(imagen.toXDR())).toString() === red.contractId ? aHex(executable.wasmHash.value) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------ el cierre que falta */

const POR_PAGINA = 50;
/** Hasta cuántas páginas se siguen. Quien organiza puede mandar las transacciones que quiera después de su evento. */
const PAGINAS = 10;

/** Qué cierre se busca: el de ese número, si lo que cierra se abrió a una hora que puede ser la de este evento. */
export interface EventoPorCerrar {
  readonly numero: string;
  /** `abierto` es la hora de esa apertura, y `hora`, la del bloque en que se cerró, si se supo. */
  readonly esSuya: (abierto: bigint, hora?: bigint) => boolean;
}

/**
 * El hash de la transacción que cerró un evento, buscada en las que mandó quien lo organizó después de la última que trae el recibo. Es
 * para cuando los nodos ya no tienen los avisos. El cierre dice a qué hora se abrió lo que cierra: el de otra apertura del mismo número no
 * es de este recibo. `null` si no apareció: pudo cerrarlo otra cuenta, seguir abierto, o estar más allá de las que se miran.
 *
 * Sin `desdeElBloque` va de la última que mandó hacia atrás: sirve cuando la red no confirma en qué bloque fue nada de ese recibo.
 */
export async function buscarElCierre(red: RedV3, cuenta: string, evento: EventoPorCerrar, desdeElBloque: number | undefined): Promise<string | null> {
  if (!cuenta.startsWith("G")) return null;
  const orden = desdeElBloque === undefined ? "desc" : "asc";
  let cursor = desdeElBloque === undefined ? null : String(BigInt(desdeElBloque) << 32n);
  for (let i = 0; i < PAGINAS; i++) {
    const r = await pedir(`${HORIZON_URLS[red.red]}/accounts/${cuenta}/transactions?order=${orden}&limit=${POR_PAGINA}${cursor === null ? "" : `&cursor=${cursor}`}`);
    const pagina = r?._embedded;
    const filas: readonly unknown[] = esObjeto(pagina) && Array.isArray(pagina.records) ? pagina.records : [];
    for (const fila of filas) {
      if (!esObjeto(fila) || fila.successful !== true || typeof fila.envelope_xdr !== "string") continue;
      const leido = leerSobre(fila.envelope_xdr, red.passphrase, red.contractId);
      if (leido?.llamada?.metodo !== "close") continue;
      const { id, openedAt } = leido.llamada.args;
      if (id === evento.numero && evento.esSuya(openedAt, segundosDe(fila.created_at) ?? undefined)) return leido.hashes[0] ?? null;
    }
    const ultima = filas[filas.length - 1];
    const sigue = esObjeto(ultima) ? ultima.paging_token : undefined;
    // Una página que no viene llena es la última.
    if (filas.length < POR_PAGINA || typeof sigue !== "string" || !/^\d{1,20}$/.test(sigue) || sigue === cursor) return null;
    cursor = sigue;
  }
  return null;
}
