import { Account, Contract, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { fetchRound } from "../../protocol/quicknet";
import type { Seen, SeenBatch, SeenEvent } from "../../protocol/v3/auditoria-del-libro";
import { deUnEvento, leerAvisos, type AvisoV3, type OpcionesDeAvisos } from "./avisos";
import { escribir, leer } from "./codigo";
import { pedirRpc, type RedV3 } from "./contrato";
import { leerEvento, type LecturaDeEvento } from "./lecturas";

/**
 * Mira en la red un número del libro (docs/libro-numerado.md §8), para `auditBook`. Si algo no contesta, lanza, y la auditoría dice que
 * no se pudo mirar. Puede faltar lo que solo está en los avisos, y queda dicho: que se usó ya se sabe, y las ausencias del cierre no
 * cambian lo demás.
 *
 * Primero el evento y su tanda, que la red guarda unas semanas. Si ya no están, la marca de la clave durable dice si ese número se
 * abrió, y los avisos, que duran unos 7 días, qué pasó. Más allá hace falta el recibo.
 *
 * Cada pregunta la puede contestar otro nodo. Con uno atrasado, un número usado figura libre y uno grabado, sin grabar. Por eso nada
 * vale si es de un bloque anterior al de la hora con que se mira.
 */

/** Una cuenta cualquiera: una simulación no firma, no gasta y no mira si existe. */
const NADIE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const esBloque = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x > 0;

/** El último bloque que cerró y su hora, en segundos. */
async function ultimoBloque(red: RedV3): Promise<{ readonly bloque: number; readonly hora: bigint }> {
  const { sequence, closeTime } = await pedirRpc(red, "getLatestLedger");
  if (!esBloque(sequence) || typeof closeTime !== "string" || !/^[1-9]\d{0,15}$/.test(closeTime)) throw new Error("rpc-sin-respuesta: el bloque no dice cuál es ni su hora");
  return { bloque: sequence, hora: BigInt(closeTime) };
}

type Pausas = Pick<OpcionesDeAvisos, "dormir">;
/** Un nodo atrasado se pone al día en segundos: un bloque tarda unos 5. */
const ESPERAS_MS = [1_000, 2_000, 4_000, 8_000] as const;
const esperar = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));

/** Pregunta hasta que la respuesta sea de ese bloque o de uno posterior. Si no llega, lanza. */
async function alDia<T extends { readonly bloque: number }>(desde: number, preguntar: () => Promise<T>, { dormir = esperar }: Pausas): Promise<T> {
  for (let i = 0; ; i++) {
    const respuesta = await preguntar();
    if (respuesta.bloque >= desde) return respuesta;
    const pausa = ESPERAS_MS[i];
    if (pausa === undefined) throw new Error("rpc-sin-respuesta: contesta un nodo atrasado");
    await dormir(pausa);
  }
}

/**
 * Si ese número durable ya se abrió. Se le pregunta al contrato simulando `durable_key_used`, que contesta que sí también con la marca
 * archivada (docs/protocolo-v3.md §9.4). Leer la entrada suelta puede no encontrarla, y daría por libre un número gastado.
 */
export async function marcaDelNumero(red: RedV3, id: string): Promise<{ readonly bloque: number; readonly usado: boolean }> {
  const tx = new TransactionBuilder(new Account(NADIE, "0"), { fee: "100", networkPassphrase: red.passphrase })
    .addOperation(new Contract(red.contractId).call("durable_key_used", escribir("huella", id)))
    .setTimeout(0)
    .build();
  const r = (await pedirRpc(red, "simulateTransaction", { transaction: tx.toXDR() })) as { results?: { xdr?: unknown }[]; latestLedger?: unknown };
  const valor = r.results?.[0]?.xdr;
  const usado = typeof valor === "string" ? leer("siNo", xdr.ScVal.fromXDR(valor, "base64")) : undefined;
  if (usado === undefined || !esBloque(r.latestLedger)) throw new Error("rpc-sin-respuesta: la marca de la clave no se pudo leer");
  return { bloque: r.latestLedger, usado };
}

/** Que no falte ningún campo: uno desconocido no se completa. */
function enteros<T extends object>(campos: T): { [K in keyof T]-?: Exclude<T[K], undefined> } {
  for (const [campo, valor] of Object.entries(campos)) if (valor === undefined) throw new Error(`v3-ilegible: falta ${campo}`);
  return campos as { [K in keyof T]-?: Exclude<T[K], undefined> };
}

function delEstado({ evento, tandas }: LecturaDeEvento): SeenEvent | null {
  if (!evento) return null;
  const t = tandas.find((x) => x.batch === 1);
  const e = enteros({ openedAt: evento.openedAt, flags: evento.flags, maxBatches: evento.maxBatches, devices: evento.devices, endsAt: evento.endsAt, terms: evento.terms, listLock: evento.listLock, batches: evento.batches, closed: evento.closed });
  const first: SeenBatch | null = t
    ? enteros({ round: t.round, count: t.count, commitment: t.commitment, prizes: t.prizes, alternates: t.alternates, randomness: t.randomness, selected: t.selected })
    : null;
  // Un texto que no se puede leer no traba a quien audita: queda dicho que no es el de ese número.
  return { ...e, meta: evento.meta ?? null, absent: null, first };
}

type Aviso<N extends AvisoV3["name"]> = Extract<AvisoV3, { name: N }>;
const deTipo = <N extends AvisoV3["name"]>(avisos: readonly AvisoV3[], name: N): Aviso<N>[] => avisos.filter((a): a is Aviso<N> => a.name === name);

/** Lo mismo, armado con los avisos. Sin el de la apertura no se sabe cuántas tandas admitía, y es como no tener nada. */
export function delHistorial(avisos: readonly AvisoV3[]): SeenEvent | null {
  const [a] = deTipo(avisos, "opened");
  if (!a) return null;
  const sellos = deTipo(avisos, "sealed");
  const uno = sellos.find((s) => s.batch === 1);
  const salio = deTipo(avisos, "drawn").find((d) => d.batch === 1);
  const [cierre] = deTipo(avisos, "closed");
  const e = enteros({ openedAt: a.opened_at, flags: a.flags, maxBatches: a.max_batches, devices: a.devices, endsAt: a.ends_at, terms: a.terms, listLock: a.list_lock });
  const grabada = salio ? enteros({ randomness: salio.randomness, selected: salio.selected }) : { randomness: null, selected: null };
  const first: SeenBatch | null = uno ? { ...enteros({ round: uno.round, count: uno.count, commitment: uno.commitment, prizes: uno.prizes, alternates: uno.alternates }), ...grabada } : null;
  const fin = cierre ? enteros({ batches: cierre.batches, absent: cierre.absent }) : null;
  return { ...e, meta: a.meta ?? null, batches: Math.max(sellos.length, fin?.batches ?? 0), closed: fin !== null, absent: fin?.absent ?? null, first };
}

/**
 * Las ausencias de un cierre. El contrato no las guarda en el estado: van en su aviso, que dura unos 7 días. Null si ya no está o si no
 * se pudo buscar, y el informe dice que no se vieron. No es motivo para no contestar lo demás. `desde` es un bloque anterior al cierre.
 */
async function ausenciasDelCierre(red: RedV3, id: string, desde: number, opciones: Pausas): Promise<readonly number[] | null> {
  try {
    const [cierre] = deTipo((await leerAvisos(red, { name: "closed", id }, { ...opciones, desde })).avisos, "closed");
    return cierre?.absent ?? null;
  } catch {
    return null;
  }
}

/**
 * Un bloque que no es posterior a la apertura. La hora de cada bloque es mayor que la del anterior, un segundo como poco: entre dos no hay
 * más bloques que segundos.
 */
const bloqueDeLaApertura = (bloque: number, hora: bigint, abierto: bigint): number => Math.max(1, bloque - Math.max(0, Number(hora - abierto)));

/** La función que mira un número, para `auditBook({ look })`. */
export const mirarElLibro =
  (red: RedV3, opciones: Pausas = {}) =>
  async (id: string): Promise<Seen> => {
    // La hora va primero: si a esa hora el número público ya había nacido y después el evento no lo tiene, nadie lo grabó.
    const { bloque, hora: time } = await ultimoBloque(red);
    const event = delEstado(await alDia(bloque, () => leerEvento(red, id), opciones));
    if (event && (event.batches === 0 || event.first)) {
      return { time, used: true, event: event.closed ? { ...event, absent: await ausenciasDelCierre(red, id, bloqueDeLaApertura(bloque, time, event.openedAt), opciones) } : event };
    }
    if (!event && !(await alDia(bloque, () => marcaDelNumero(red, id), opciones)).usado) return { time, used: false, event: null };
    // Se abrió y falta algo: lo que quede está en los avisos. Si no se los puede leer, lo que ya se sabe no se pierde.
    try {
      const { avisos } = await alDia(bloque, async () => {
        const lectura = await leerAvisos(red, deUnEvento(id), opciones);
        return { bloque: lectura.hasta, avisos: lectura.avisos };
      }, opciones);
      return { time, used: true, event: delHistorial(avisos) ?? event };
    } catch {
      return { time, used: true, event, cutShort: true };
    }
  };

/** La firma de una ronda, para `auditBook({ signatureOf })`. Null si ningún servidor de drand la dio. */
export async function firmaDeLaRonda(round: bigint): Promise<string | null> {
  if (round > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return fetchRound(Number(round), { attempts: 4, delayMs: 500 })
    .then((r) => r.signature)
    .catch(() => null);
}
