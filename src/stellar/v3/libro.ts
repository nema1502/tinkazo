import { Account, Contract, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { fetchRound } from "../../protocol/quicknet";
import type { Seen, SeenBatch, SeenEvent } from "../../protocol/v3/auditoria-del-libro";
import { POR_PEDIDO, RESGUARDO, bloqueDelCursor, filtroDe, fueraDeRango, leerAviso, type AvisoCrudo, type AvisoV3, type OpcionesDeAvisos } from "./avisos";
import { escribir, leer } from "./codigo";
import { noSirveElRpc, pedirRpc, type RedV3 } from "./contrato";
import { leerEvento, type LecturaDeEvento } from "./lecturas";

/**
 * Mira en la red un número del libro (docs/libro-numerado.md §8), para `auditBook`. Si algo no contesta, lanza, y la auditoría dice que
 * no se pudo mirar. Si lo que no contesta son los avisos, no lanza y queda dicho: que se usó ya se sabe, y el resto del estado también.
 *
 * Primero el evento y su tanda, que la red guarda unas semanas. Si ya no están, la marca de la clave durable dice si ese número se
 * abrió, y los avisos, que duran unos 7 días, qué pasó. Más allá hace falta el recibo.
 *
 * Cada pregunta la puede contestar otro nodo. Con uno atrasado, un número usado figura libre y uno grabado, sin grabar. Por eso nada
 * vale si es de un bloque anterior al de la hora con que se mira, y los avisos tienen que llegar hasta el bloque en que se lo vio usado.
 *
 * Un servidor lleno o atrasado se arregla en segundos: cada pregunta espera y se repite (`conPausas`).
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
/** Suman un minuto y algo: un servidor público atiende tantos pedidos por minuto, y hay que llegar al minuto que sigue. */
const ESPERAS_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 32_000] as const;
const esperar = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));

type ConPausas = <T extends { readonly bloque: number }>(desde: number, preguntar: () => Promise<T>) => Promise<T>;
/**
 * Pregunta hasta que conteste con ese bloque o uno posterior, y espera entre una vez y otra. Si se acaban las pausas, lanza, y las
 * preguntas que siguen ya no esperan hasta que alguna conteste: con la red caída, una serie de mil no es mil veces la misma espera.
 *
 * Va una por cada clase de pregunta, para toda la recorrida: que ande una no dice nada de las otras.
 */
function conPausas({ dormir = esperar }: Pausas): ConPausas {
  let rendido = false;
  return async (desde, preguntar) => {
    for (let i = 0; ; i++) {
      let porque: unknown = new Error("rpc-sin-respuesta: contesta un nodo atrasado");
      try {
        const respuesta = await preguntar();
        if (respuesta.bloque >= desde) {
          rendido = false;
          return respuesta;
        }
      } catch (e) {
        // Un nodo atrasado también contesta que ese bloque está fuera de lo que tiene.
        if (!noSirveElRpc(e) && !fueraDeRango(e)) throw e;
        porque = e;
      }
      const pausa = rendido ? undefined : ESPERAS_MS[i];
      if (pausa === undefined) {
        rendido = true;
        throw porque;
      }
      await dormir(pausa);
    }
  };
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
  const e = enteros({ openedAt: evento.openedAt, flags: evento.flags, maxBatches: evento.maxBatches, devices: evento.devices, notBefore: evento.notBefore, endsAt: evento.endsAt, tailDays: evento.tailDays, terms: evento.terms, listLock: evento.listLock, batches: evento.batches, closed: evento.closed });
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
  const e = enteros({ openedAt: a.opened_at, flags: a.flags, maxBatches: a.max_batches, devices: a.devices, notBefore: a.not_before, endsAt: a.ends_at, tailDays: a.tail_days, terms: a.terms, listLock: a.list_lock });
  const grabada = salio ? enteros({ randomness: salio.randomness, selected: salio.selected }) : { randomness: null, selected: null };
  const first: SeenBatch | null = uno ? { ...enteros({ round: uno.round, count: uno.count, commitment: uno.commitment, prizes: uno.prizes, alternates: uno.alternates }), ...grabada } : null;
  const fin = cierre ? enteros({ batches: cierre.batches, absent: cierre.absent }) : null;
  return { ...e, meta: a.meta ?? null, batches: Math.max(sellos.length, fin?.batches ?? 0), closed: fin !== null, absent: fin?.absent ?? null, first };
}

/** Los cuatro avisos que cuentan un evento, en una sola búsqueda. */
const TODOS = (["opened", "sealed", "drawn", "closed"] as const).map((name) => filtroDe({ name }));

/** Desde qué bloque se puede buscar: el más viejo que guarda la red, y un poco después para que no se borre en el camino. */
async function elMasViejo(red: RedV3): Promise<number> {
  const { oldestLedger, latestLedger } = await pedirRpc(red, "getHealth");
  if (!esBloque(oldestLedger) || !esBloque(latestLedger)) throw new Error("rpc-sin-respuesta: la red no dice qué bloques guarda");
  return Math.min(oldestLedger + RESGUARDO, latestLedger);
}

interface AvisosDelContrato {
  /** Lee hasta ese bloque, por lo menos. Si no puede, lanza, y lo que alcanzó a leer queda. */
  readonly llegar: (bloque: number) => Promise<void>;
  /** Lo leído hasta ahora de un evento, del más viejo al más nuevo. */
  readonly de: (id: string) => readonly AvisoV3[];
}
/**
 * Los avisos del contrato, leídos una sola vez para todos los números. La red los busca de a 10.000 bloques y guarda unos 120.000: de a
 * un número, una serie de mil serían miles de pedidos.
 *
 * Va de a una página. Lo que ya llegó no se pide de nuevo: si una falla, se espera y se repite esa, y si no hay caso, quien pregunta
 * después sigue desde ahí. Volver a la primera, con un servidor que admite menos pedidos que páginas, sería no terminar nunca.
 */
function avisosDelContrato(red: RedV3, opciones: Pausas): AvisosDelContrato {
  const porId = new Map<string, AvisoV3[]>();
  const insistir = conPausas(opciones);
  let desde: number | null = null;
  let cursor: string | null = null;
  let hasta = 0;
  let enCurso: Promise<void> | null = null;

  const pagina = async (): Promise<{ bloque: number; mirado: number; cursor: string; avisos: AvisoV3[] }> => {
    if (cursor === null) desde ??= await elMasViejo(red);
    const r = await pedirRpc(red, "getEvents", {
      ...(cursor === null ? { startLedger: desde } : {}),
      filters: [{ type: "contract", contractIds: [red.contractId], topics: TODOS }],
      pagination: { limit: POR_PEDIDO, ...(cursor === null ? {} : { cursor }) },
    }).catch((e: unknown) => {
      // Esperando, el bloque del principio se pudo borrar: la próxima vez se pregunta de nuevo cuál es.
      if (fueraDeRango(e)) desde = null;
      throw e;
    });
    if (!esBloque(r.latestLedger) || !Array.isArray(r.events) || typeof r.cursor !== "string" || r.cursor === cursor) throw new Error("rpc-sin-respuesta: la búsqueda no avanza");
    // Una página llena puede haber quedado a mitad de un bloque: ese todavía no está entero.
    const mirado = bloqueDelCursor(r.cursor) - (r.events.length < POR_PEDIDO ? 0 : 1);
    return { bloque: r.latestLedger, mirado, cursor: r.cursor, avisos: (r.events as AvisoCrudo[]).map(leerAviso).filter((a) => a !== null) };
  };
  const avanzar = async (bloque: number): Promise<void> => {
    const p = await insistir(bloque, pagina);
    for (const a of p.avisos) {
      const suyos = porId.get(a.id) ?? [];
      if (!suyos.some((x) => x.numero === a.numero)) porId.set(a.id, [...suyos, a]);
    }
    cursor = p.cursor;
    hasta = Math.min(p.mirado, p.bloque);
  };
  return {
    de: (id) => porId.get(id) ?? [],
    llegar: async (bloque) => {
      while (hasta < bloque) {
        enCurso ??= avanzar(bloque).finally(() => {
          enCurso = null;
        });
        await enCurso;
      }
    },
  };
}

/** La función que mira un número, para `auditBook({ look })`. Conviene una sola por recorrida: los avisos se leen una vez para todos. */
export function mirarElLibro(red: RedV3, opciones: Pausas = {}): (id: string) => Promise<Seen> {
  const avisos = avisosDelContrato(red, opciones);
  const [pedirHora, pedirEvento, pedirMarca] = [conPausas(opciones), conPausas(opciones), conPausas(opciones)];

  /** El evento con las ausencias de su cierre: el contrato no las guarda en el estado. Si no se pudo buscar el aviso, queda dicho. */
  const conCierre = async (event: SeenEvent, bloque: number, id: string): Promise<SeenEvent> => {
    if (!event.closed) return event;
    const llego = await avisos.llegar(bloque).then(
      () => true,
      () => false,
    );
    const [cierre] = deTipo(avisos.de(id), "closed");
    return cierre || llego ? { ...event, absent: cierre?.absent ?? null } : { ...event, absentUnread: true };
  };
  /** Lo que anunció, si su apertura ya se leyó y se entiende. Que no se vea un sello o un cierre no dice que no estén. */
  const soloLaApertura = (id: string): SeenEvent | null => {
    try {
      return delHistorial(deTipo(avisos.de(id), "opened"));
    } catch {
      return null;
    }
  };
  const estaEntero = (event: SeenEvent | null): event is SeenEvent => event !== null && (event.batches === 0 || event.first !== null);

  return async (id) => {
    // La hora va primero: si a esa hora el número público ya había nacido y después el evento no lo tiene, nadie lo grabó.
    const { bloque, hora: time } = await pedirHora(0, () => ultimoBloque(red));
    const leerDesde = (desde: number): Promise<LecturaDeEvento> => pedirEvento(desde, () => leerEvento(red, id));
    const primera = await leerDesde(bloque);
    let event = delEstado(primera);
    let visto = primera.bloque;
    if (!event) {
      const marca = await pedirMarca(bloque, () => marcaDelNumero(red, id));
      if (!marca.usado) return { time, used: false, event: null };
      visto = Math.max(visto, marca.bloque);
    }
    // Ya se sabe que se usó. Lo que falle desde acá no borra eso.
    try {
      // La marca es de un bloque posterior: puede que en el medio se haya abierto. No está borrado, hay que leerlo de nuevo.
      if (!event && visto > primera.bloque) {
        const segunda = await leerDesde(visto);
        event = delEstado(segunda);
        visto = segunda.bloque;
      }
      if (estaEntero(event)) return { time, used: true, event: await conCierre(event, visto, id) };
      // Se abrió y falta algo: lo que quede está en los avisos. Sin el de la apertura no sirven los demás.
      await avisos.llegar(visto);
      return { time, used: true, event: delHistorial(avisos.de(id)) ?? event };
    } catch {
      return { time, used: true, event: event ?? soloLaApertura(id), cutShort: true };
    }
  };
}

/** La firma de una ronda, para `auditBook({ signatureOf })`. Null si ningún servidor de drand la dio. */
export async function firmaDeLaRonda(round: bigint): Promise<string | null> {
  if (round > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return fetchRound(Number(round), { attempts: 4, delayMs: 500 })
    .then((r) => r.signature)
    .catch(() => null);
}
