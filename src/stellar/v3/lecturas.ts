import { Address, Keypair, xdr } from "@stellar/stellar-sdk";
import { MAX_BATCHES } from "../../protocol/v3/constantes";
import { escribir, leerCampos, type EstructuraLeida, type Leidos } from "./codigo";
import { pedirRpc, type RedV3 } from "./contrato";
import { APERTURA_HECHA, CLAVES, EVENTO, TANDA, type CamposDeAperturaHecha, type CamposDeTanda, type CamposDelEvento } from "./forma";

/**
 * Lo que el contrato v3 guarda de un evento, leído del estado de la red.
 *
 * Todo vive en entradas temporales: la red las borra cuando vence su plazo y no se pueden restaurar. Por eso `null` quiere
 * decir que en ese bloque no está, y nunca que no existió: para eso están los avisos y el historial.
 *
 * Toda lectura dice de qué bloque salió (`bloque`). Dos lecturas seguidas pueden venir de dos nodos y la segunda ser más
 * vieja: quien decide algo con ellas compara ese número.
 */

export type EventoV3 = Leidos<CamposDelEvento> & {
  /** Lo que guardó un contrato más nuevo y esta versión no conoce. */
  readonly otros: EstructuraLeida["otros"];
  /** El último bloque en que la red lo tiene, o desconocido. */
  readonly viveHasta: number | undefined;
};

export type TandaV3 = Leidos<CamposDeTanda> & {
  readonly batch: number;
  readonly otros: EstructuraLeida["otros"];
  readonly viveHasta: number | undefined;
};

/** Lo que contestó `open`. Lo que no vino es desconocido, como en las demás lecturas. */
export type AperturaHechaV3 = Leidos<CamposDeAperturaHecha> & { readonly otros: EstructuraLeida["otros"] };

export interface LecturaDeEvento {
  readonly bloque: number;
  readonly evento: EventoV3 | null;
  /** Las tandas que siguen en el estado, de la primera a la última. */
  readonly tandas: readonly TandaV3[];
}

/** Lo que hace falta para decidir sobre un pedido, todo del mismo bloque. */
export interface Mirada extends LecturaDeEvento {
  /** El último número de secuencia que usó la cuenta, o null si no se pidió o la cuenta no existe en ese bloque. */
  readonly secuencia: bigint | null;
}

/** La clave de una entrada temporal del contrato, en base64 como la espera el RPC. */
function clave(contractId: string, valor: xdr.ScVal): string {
  const contract = new Address(contractId).toScAddress();
  return xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract, key: valor, durability: xdr.ContractDataDurability.temporary })).toXDR("base64");
}

const claveDeEvento = (contractId: string, id: string): string => clave(contractId, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(CLAVES.evento), escribir("huella", id)]));
const claveDeTanda = (contractId: string, id: string, batch: number): string =>
  clave(contractId, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(CLAVES.tanda), escribir("huella", id), escribir("u32", batch)]));

const claveDeCuenta = (cuenta: string): string =>
  xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(cuenta).xdrPublicKey() })).toXDR("base64");

interface Entrada {
  readonly valor: xdr.ScVal;
  readonly viveHasta: number | undefined;
}

/** Lee varias entradas en un solo pedido, así todas salen del mismo bloque. Las que no están, no vienen. */
async function leerEntradas(red: RedV3, claves: readonly string[]): Promise<{ bloque: number; entradas: Map<string, Entrada>; secuencias: Map<string, bigint> }> {
  const r = (await pedirRpc(red, "getLedgerEntries", { keys: claves })) as { entries?: unknown; latestLedger?: unknown };
  const bloque = r.latestLedger;
  if (typeof bloque !== "number" || !Number.isSafeInteger(bloque) || bloque <= 0) throw new Error("rpc-sin-respuesta: la lectura no dice de qué bloque es");
  const entradas = new Map<string, Entrada>();
  const secuencias = new Map<string, bigint>();
  for (const e of Array.isArray(r.entries) ? (r.entries as { key?: unknown; xdr?: unknown; liveUntilLedgerSeq?: unknown }[]) : []) {
    if (typeof e.key !== "string" || typeof e.xdr !== "string") continue;
    const dato = xdr.LedgerEntryData.fromXDR(e.xdr, "base64");
    // Una cuenta no vence: va antes de mirar el plazo.
    if (dato.type === "account") {
      secuencias.set(e.key, dato.account.seqNum);
      continue;
    }
    const viveHasta = typeof e.liveUntilLedgerSeq === "number" ? e.liveUntilLedgerSeq : undefined;
    // Un nodo puede devolver una entrada temporal ya vencida: para el contrato no existe.
    if (viveHasta !== undefined && viveHasta < bloque) continue;
    if (dato.type === "contractData") entradas.set(e.key, { valor: dato.contractData.val, viveHasta });
  }
  return { bloque, entradas, secuencias };
}

function abrirEntrada(tabla: Parameters<typeof leerCampos>[0], entrada: Entrada): EstructuraLeida {
  const leida = leerCampos(tabla, entrada.valor);
  // Una entrada que ni siquiera es una estructura no es de este contrato: no se inventa un evento desconocido.
  if (!leida) throw new Error("v3-ilegible: la entrada no tiene la forma del contrato v3");
  return leida;
}

function tandaDe(batch: number, entrada: Entrada): TandaV3 {
  const { campos, otros } = abrirEntrada(TANDA, entrada);
  return { ...(campos as Leidos<CamposDeTanda>), batch, otros, viveHasta: entrada.viveHasta };
}

/**
 * El evento y las tandas que se pidan, en un solo pedido: lo que se ve es de un mismo bloque. Una tanda es del evento con la
 * regla de `get_batch` (§9.4): sin el evento no hay ninguna, y una que él no selló es vieja, de otra apertura de la misma clave.
 */
async function leerJuntos(red: RedV3, id: string, cuales: readonly number[], cuenta: string | null = null): Promise<Mirada> {
  const delEvento = claveDeEvento(red.contractId, id);
  const deTandas = cuales.map((batch) => ({ batch, llave: claveDeTanda(red.contractId, id, batch) }));
  const deLaCuenta = cuenta === null ? null : claveDeCuenta(cuenta);
  const { bloque, entradas, secuencias } = await leerEntradas(red, [delEvento, ...deTandas.map((t) => t.llave), ...(deLaCuenta === null ? [] : [deLaCuenta])]);
  const secuencia = (deLaCuenta === null ? undefined : secuencias.get(deLaCuenta)) ?? null;
  const suya = entradas.get(delEvento);
  if (!suya) return { bloque, evento: null, tandas: [], secuencia };
  const { campos, otros } = abrirEntrada(EVENTO, suya);
  const evento: EventoV3 = { ...(campos as Leidos<CamposDelEvento>), otros, viveHasta: suya.viveHasta };
  // Si no se sabe cuántas selló, van las que están: desconocido no es cero.
  const selladas = evento.batches ?? MAX_BATCHES;
  const tandas = deTandas.flatMap(({ batch, llave }) => {
    const entrada = entradas.get(llave);
    return entrada && batch <= selladas ? [tandaDe(batch, entrada)] : [];
  });
  return { bloque, evento, tandas, secuencia };
}

/** El evento con todas sus tandas. */
export async function leerEvento(red: RedV3, id: string): Promise<LecturaDeEvento> {
  const { bloque, evento, tandas } = await leerJuntos(red, id, Array.from({ length: MAX_BATCHES }, (_, i) => i + 1));
  return { bloque, evento, tandas };
}

/** Los eventos de esos números que siguen en el estado, sin sus tandas y en un solo pedido: la red admite hasta 200 entradas. */
export async function leerEventos(red: RedV3, ids: readonly string[]): Promise<Map<string, EventoV3>> {
  const numeros = new Map(ids.map((id) => [claveDeEvento(red.contractId, id), id]));
  const { entradas } = await leerEntradas(red, [...numeros.keys()]);
  const eventos = new Map<string, EventoV3>();
  for (const [llave, entrada] of entradas) {
    const id = numeros.get(llave);
    if (id === undefined) continue;
    const { campos, otros } = abrirEntrada(EVENTO, entrada);
    eventos.set(id, { ...(campos as Leidos<CamposDelEvento>), otros, viveHasta: entrada.viveHasta });
  }
  return eventos;
}

/**
 * El evento, las tandas que se pidan y el número de secuencia de una cuenta, en un solo pedido. Que salgan del mismo bloque es lo
 * que deja decidir: si ahí la cuenta ya usó la secuencia de un pedido y el evento sigue igual, ese pedido no entra más.
 */
export const mirarEvento = (red: RedV3, id: string, cuales: readonly number[], cuenta: string): Promise<Mirada> => leerJuntos(red, id, cuales, cuenta);

/** Una sola tanda. */
export async function leerTanda(red: RedV3, id: string, batch: number): Promise<{ readonly bloque: number; readonly tanda: TandaV3 | null }> {
  const { bloque, tandas } = await leerJuntos(red, id, [batch]);
  return { bloque, tanda: tandas[0] ?? null };
}

/**
 * Lo que devolvió `open`, sacado del resultado de su transacción, o `null` si no es una estructura. De acá o del evento sale la
 * hora de la apertura (`openedAt`) que pide el cierre. Lo que da una simulación no sirve: es de otro bloque (§3).
 */
export function leerAperturaHecha(valor: xdr.ScVal): AperturaHechaV3 | null {
  const leida = leerCampos(APERTURA_HECHA, valor);
  return leida && { ...(leida.campos as Leidos<CamposDeAperturaHecha>), otros: leida.otros };
}
