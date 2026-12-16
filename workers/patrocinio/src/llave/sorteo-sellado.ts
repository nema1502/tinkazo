/**
 * Si la entrada de un sello se usó, contado por el sorteo que dejó en el contrato, para cuando la firma ya venció.
 *
 * La entrada del nonce es temporal: vive hasta el vencimiento de la firma (`vence_ledger`) y después desaparece, también si se
 * usó. Pasado ese ledger, que no esté no prueba nada. Pero la firma ya no puede entrar nunca más, y lo que deja un sello que entró
 * es persistente: su sorteo en el contrato (`DataKey::Raffle(n)`, la entrada de datos del sorteo que la lista blanca le deja
 * escribir al sello). La pregunta es entonces si quedó sellado un sorteo de esa organizadora con esa misma intención (los seis
 * argumentos de `seal`).
 *
 * Dónde buscarlo: la simulación del sello reservó el número que el contrato iba a dar (`NextId`) y lo dejó en la parte de
 * escritura de la huella del sobre (`sorteoDelSobre`). Si el sobre entró, escribió justo ese número. Si alguien mandó la misma
 * entrada en otra transacción, después de esa simulación, su sorteo tiene ese número o uno mayor. Así que se leen los sorteos
 * desde ese número (`clavesDeLaVentana`), y la lectura alcanza (`completa`) cuando llega a un número que todavía no existe o a un
 * sorteo sellado después del vencimiento de la firma: los números van en orden, y después de ahí la entrada ya no pudo entrar.
 *
 * Sin sobre (el ajeno que vio la simulación: la entrada ya estaba usada antes de que el portero mandara nada) no hay número
 * reservado. Entonces se busca hacia atrás desde el `NextId` del contrato (`siguienteDelContrato`, en su instancia): el sorteo del
 * tercero se selló antes de que la simulación viera el nonce usado, así que tiene un número menor. Hacia atrás no hay un sorteo
 * que corte la búsqueda: no se sabe en qué ledger se firmó la entrada (el tope de vida de la firma se mide al recibir el pedido,
 * no al firmar), así que pudo usarse mucho antes. Negarlo pide leer todos los sorteos hasta el número 1 (`juzgarHaciaAtras`
 * juzga cada ventana y dice si se leyó entera).
 *
 * Puro, sin red: arma las claves y juzga una lectura (`juzgarVentana`, `juzgarHaciaAtras`). Quien lee es `sellar.ts`, en todos
 * los RPC.
 */
import { Address, hash, xdr } from "@stellar/stellar-sdk/base";
import type { LecturaDeEntradas } from "./red-llave";

/** Cuántos sorteos se leen desde el que reservó la simulación: muchos más de los que se sellan en la vida de una firma. */
export const VENTANA_DE_SORTEOS = 100;

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/** El número de una clave `Raffle(n)` (el `ScVal` de un `DataKey` del contrato), o null si es otra clave. */
function numeroDeLaClave(v: xdr.ScVal): bigint | null {
  if (v.type !== "scvVec" || !Array.isArray(v.vec) || v.vec.length !== 2) return null;
  const [nombre, numero] = v.vec as xdr.ScVal[];
  if (!nombre || !numero || nombre.type !== "scvSymbol" || String(nombre.sym) !== "Raffle" || numero.type !== "scvU64") return null;
  return numero.u64;
}

/**
 * El sorteo que reservó la simulación de un sello: el contrato y el número de la única clave `Raffle(n)` de la parte de escritura
 * de la interna del sobre (con o sin el aumento de comisión). null si el sobre no se lee o no trae exactamente una.
 */
export function sorteoDelSobre(sobre: string): { contrato: string; id: bigint } | null {
  try {
    const e = xdr.TransactionEnvelope.fromXdr(sobre, "base64");
    const interna = e.type === "envelopeTypeTxFeeBump" ? e.value.tx.innerTx : e;
    if (interna.type !== "envelopeTypeTx" || interna.value.tx.ext.type !== "sorobanData") return null;
    const halladas: Array<{ contrato: string; id: bigint }> = [];
    for (const k of interna.value.tx.ext.value.resources.footprint.readWrite) {
      if (k.type !== "contractData") continue;
      const id = numeroDeLaClave(k.contractData.key);
      if (id !== null) halladas.push({ contrato: Address.fromScAddress(k.contractData.contract).toString(), id });
    }
    return halladas.length === 1 ? (halladas[0] ?? null) : null;
  } catch {
    return null;
  }
}

/** Las claves (`LedgerKey` en base64) de los sorteos `desde`, `desde + 1`… del contrato, `cuantos` en total. */
export function clavesDeLaVentana(contrato: string, desde: bigint, cuantos = VENTANA_DE_SORTEOS): string[] {
  const direccion = Address.fromString(contrato).toScAddress();
  return Array.from({ length: cuantos }, (_, i) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: direccion,
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Raffle"), xdr.ScVal.scvU64(desde + BigInt(i))]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    ).toXdr("base64"),
  );
}

/** La clave (`LedgerKey` en base64) de la instancia del contrato del sorteo: donde guarda `NextId`. */
export function claveDeLaInstancia(contrato: string): string {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({ contract: Address.fromString(contrato).toScAddress(), key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent }),
  ).toXdr("base64");
}

/**
 * El `NextId` del contrato (el número que va a dar al sorteo siguiente) de una lectura de su instancia (`claveDeLaInstancia`), o
 * null si no está o no tiene la forma del contrato (`DataKey::NextId`, un u64). Un contrato que todavía no selló nada no lo tiene
 * guardado: vale 1, como el `unwrap_or(1)` de `seal`.
 */
export function siguienteDelContrato(l: LecturaDeEntradas, clave: string): bigint | null {
  const e = l.entradas.get(clave);
  if (!e) return null;
  try {
    const d = xdr.LedgerEntryData.fromXdr(e.datos, "base64");
    if (d.type !== "contractData" || d.contractData.val.type !== "scvContractInstance") return null;
    for (const x of d.contractData.val.instance.storage ?? []) {
      const k = x.key;
      if (k.type === "scvVec" && Array.isArray(k.vec) && k.vec.length === 1 && k.vec[0]?.type === "scvSymbol" && String(k.vec[0].sym) === "NextId") {
        return x.val.type === "scvU64" ? x.val.u64 : null;
      }
    }
    return 1n;
  } catch {
    return null;
  }
}

/** Las claves de los sorteos `desde`, `desde - 1`… hacia atrás, sin pasar del 1, `cuantos` como mucho, y si llega al 1. */
export function ventanaHaciaAtras(contrato: string, desde: bigint, cuantos = VENTANA_DE_SORTEOS): { claves: string[]; llegaAlUno: boolean } {
  const n = desde < 1n ? 0 : Number(desde < BigInt(cuantos) ? desde : BigInt(cuantos));
  return { claves: n > 0 ? clavesDeLaVentana(contrato, desde - BigInt(n - 1), n).reverse() : [], llegaAlUno: desde - BigInt(n) < 1n };
}

/** Lo que importa de un sorteo guardado: su número, la intención de sus seis argumentos y el ledger en que se selló. */
export interface SorteoGuardado {
  id: bigint;
  /** sha256 del `ScVal` vector de los argumentos de `seal` en su orden, en hex: lo mismo que `intencion` de un pedido. */
  intencion: string;
  selladoEn: number;
}

/**
 * Un sorteo guardado en el contrato (el `LedgerEntryData` en base64 de `Raffle(n)`), o null si no tiene la forma del contrato. La
 * intención se arma con los mismos `ScVal` que guardó el contrato, en el orden de los argumentos de `seal`: organizer, list_hash,
 * count, num_winners, round y meta.
 */
export function leerSorteoGuardado(datos: string): SorteoGuardado | null {
  try {
    const d = xdr.LedgerEntryData.fromXdr(datos, "base64");
    if (d.type !== "contractData") return null;
    const v = d.contractData.val;
    if (v.type !== "scvMap" || !Array.isArray(v.map)) return null;
    const campos = new Map<string, xdr.ScVal>();
    for (const e of v.map) if (e.key.type === "scvSymbol") campos.set(String(e.key.sym), e.val);
    const id = campos.get("id");
    const sellado = campos.get("sealed_ledger");
    const args = ["organizer", "list_hash", "count", "num_winners", "round", "meta"].map((n) => campos.get(n));
    if (!id || id.type !== "scvU64" || !sellado || sellado.type !== "scvU32" || args.some((a) => a === undefined)) return null;
    return { id: id.u64, intencion: hex(hash(xdr.ScVal.scvVec(args as xdr.ScVal[]).toXdr())), selladoEn: Number(sellado.u32) };
  } catch {
    return null;
  }
}

/** Lo que dice una lectura de la ventana: el número del sorteo de esa intención si está, y si la lectura alcanza para negarlo. */
export interface VeredictoDeLaVentana {
  /** El número (decimal) del sorteo sellado con esa intención, o null si no está en la lectura. */
  sellado: string | null;
  /** Si la lectura llega al final de lo que pudo sellar la entrada: un número que no existe, o un sorteo sellado después de `vence`. */
  completa: boolean;
}

/**
 * Juzga una lectura de la ventana (las claves de `clavesDeLaVentana`, en orden) para una intención cuya firma vence en `vence`. Un
 * sorteo que no se lee con la forma del contrato no cuenta como sellado ni como fin de la ventana.
 */
export function juzgarVentana(l: LecturaDeEntradas, claves: readonly string[], intencion: string, vence: number): VeredictoDeLaVentana {
  let completa = false;
  for (const clave of claves) {
    const e = l.entradas.get(clave);
    if (!e) {
      // Ese número todavía no existe: los que siguen, tampoco.
      completa = true;
      break;
    }
    const s = leerSorteoGuardado(e.datos);
    if (!s) continue;
    if (s.intencion === intencion && s.selladoEn <= vence) return { sellado: s.id.toString(), completa: true };
    if (s.selladoEn > vence) {
      completa = true;
      break;
    }
  }
  return { sellado: null, completa };
}

/** Lo que dice una lectura de una ventana hacia atrás: el número del sorteo de esa intención si está, y si se leyó entera. */
export interface VeredictoHaciaAtras {
  /** El número (decimal) del sorteo sellado con esa intención, o null si no está en la lectura. */
  sellado: string | null;
  /**
   * Sin el sorteo, si se leyeron todos los de la ventana con la forma del contrato. Un número que no está en la lectura (archivado,
   * o que ningún RPC trajo) o que no se lee la deja a medias: ese podía ser el sorteo, y la ventana ya no sirve para negarlo.
   */
  entera: boolean;
}

/**
 * Juzga una ventana hacia atrás (las claves de `ventanaHaciaAtras`, del número más alto al más bajo) para una intención cuya firma
 * vence en `vence`: el número del sorteo con esa intención sellado hasta `vence`, o, sin él, si la ventana se leyó entera. Un
 * sorteo viejo no corta nada: no se sabe en qué ledger se firmó la entrada, así que pudo usarse mucho antes. Negarlo pide llegar
 * al número 1 con todas las ventanas enteras, y eso lo decide quien busca (`buscarHaciaAtras` en `sellar.ts`).
 */
export function juzgarHaciaAtras(l: LecturaDeEntradas, claves: readonly string[], intencion: string, vence: number): VeredictoHaciaAtras {
  let entera = true;
  for (const clave of claves) {
    const e = l.entradas.get(clave);
    const s = e ? leerSorteoGuardado(e.datos) : null;
    if (!s) entera = false;
    else if (s.intencion === intencion && s.selladoEn <= vence) return { sellado: s.id.toString(), entera: true };
  }
  return { sellado: null, entera };
}
