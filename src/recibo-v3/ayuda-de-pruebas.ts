import { hexToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Account, Address, Keypair, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk";
import { listHash } from "../protocol/canonical";
import {
  EventV3,
  arrivalsHash,
  eventId,
  programHash,
  roundTimeOf,
  selectEligible,
  type CloseArgs,
  type FirstSeal,
  type OpenArgs,
  type SealArgs,
} from "../protocol/v3";
import { operacionV3, type Llamada } from "../stellar/v3/argumentos";
import { leerAviso, type AvisoV3 } from "../stellar/v3/avisos";
import { escribir, escribirCampos } from "../stellar/v3/codigo";
import { AVISOS, TEMAS, type NombreDeAviso, type Tipo } from "../stellar/v3/forma";
import type { EventoV3 as EventoLeido, TandaV3 } from "../stellar/v3/lecturas";
import type { Recibo, TandaDelRecibo, TransaccionDelRecibo } from "./recibo";
import type { ContratoOficialV3, Testigos, TransaccionVista } from "./tipos";

/**
 * Una red de mentira para probar recibos: contesta lo que contesta la referencia del contrato, y arma transacciones de verdad
 * (sobres firmados, con su hash, y los bytes de su resultado). No viaja en el sitio. Los nombres son inventados.
 */

export const CUENTA = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
export const FRASE = "Red de mentira para probar recibos";
export const CONTRATO = Address.contract(new Uint8Array(32).fill(7)).toString();
export const OTRO_CONTRATO = Address.contract(new Uint8Array(32).fill(8)).toString();
export const WASM = "3c".repeat(32);
export const OFICIAL: ContratoOficialV3 = { red: "testnet", contrato: CONTRATO, wasm: WASM, frase: FRASE };
/** 14 de septiembre de 2026. */
export const T0 = 1_789_568_265n;
export const NADIE = "00".repeat(32);

export const aHex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const QUIEN_PAGA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(9));

/** Los avisos de una llamada, como los escribe el contrato. */
function avisoEnXdr(contrato: string, name: NombreDeAviso, campos: { readonly [campo: string]: unknown }): xdr.ContractEvent {
  const tabla: { readonly [campo: string]: Tipo } = AVISOS[name];
  const temas = Object.keys(TEMAS[name]);
  const delDato = Object.fromEntries(Object.entries(tabla).filter(([campo]) => !temas.includes(campo)));
  return new xdr.ContractEvent({
    ext: xdr.ExtensionPoint.v0(),
    contractId: new xdr.ContractId(new Address(contrato).toBuffer()),
    type: xdr.ContractEventType.contract,
    body: xdr.ContractEventBody.v0(
      new xdr.ContractEventV0({
        topics: [xdr.ScVal.scvSymbol(name), ...temas.map((campo) => escribir(tabla[campo] as Tipo, campos[campo] as never))],
        data: escribirCampos(delDato, campos),
      }),
    ),
  });
}

export interface OpcionesDeLlamada {
  /** La llamada la hace otro contrato: en el sobre va la de él. */
  readonly porDentro?: boolean;
  /** Los milisegundos del cierre de su bloque. */
  readonly ms?: bigint;
}

export class RedDeMentira {
  readonly red = new EventV3();
  readonly historial = new Map<string, TransaccionVista>();
  readonly avisos: AvisoV3[] = [];
  numero = "";
  bloque = 6_000_000;
  private secuencia = 0n;
  private publicados = 0;
  private abrio: OpenArgs | null = null;
  apertura: TransaccionDelRecibo | null = null;
  cierre: TransaccionDelRecibo | null = null;
  readonly tandas: TandaDelRecibo[] = [];
  lista: string[] = [];
  readonly firmasBuenas = new Set<string>();

  constructor(
    readonly sala = 10_001n,
    readonly contrato = CONTRATO,
  ) {}

  /** Arma la transacción de una llamada que pasó, con lo que publicó. */
  private transaccion(llamada: Llamada, hora: bigint, devuelto: xdr.ScVal, op: OpcionesDeLlamada, extra: readonly xdr.ContractEvent[] = []): TransaccionDelRecibo {
    this.secuencia += 1n;
    this.bloque += 10;
    const cuenta = new Account(QUIEN_PAGA.publicKey(), String(this.secuencia));
    const deOtro = op.porDentro ? operacionV3(OTRO_CONTRATO, llamada) : operacionV3(this.contrato, llamada);
    const tx = new TransactionBuilder(cuenta, { fee: "100", networkPassphrase: FRASE }).addOperation(deOtro).setTimeout(0).build();
    tx.sign(QUIEN_PAGA);
    const nuevos = this.red.published.slice(this.publicados);
    this.publicados = this.red.published.length;
    const events = [...extra, ...nuevos.map((p) => avisoEnXdr(this.contrato, p.name, { ...p.topics, ...p.data }))];
    const imagen = new xdr.InvokeHostFunctionSuccessPreImage({ returnValue: devuelto, events });
    const elHash = aHex(tx.hash());
    this.anotarAvisos(events, elHash, hora);
    const sobre = tx.toXDR();
    this.historial.set(elHash, { salioBien: true, bloque: this.bloque, hora, sobre, hashDelResultado: aHex(hash(imagen.toXDR())) });
    return {
      hash: elHash,
      sobre,
      bloque: this.bloque,
      hora,
      ...(op.ms === undefined ? {} : { horaMs: hora * 1000n + op.ms }),
      resultado: imagen.toXDR("base64"),
    };
  }

  private anotarAvisos(events: readonly xdr.ContractEvent[], tx: string, hora: bigint): void {
    for (const e of events) {
      const cierra = Number(hora) * 1000;
      const aviso = leerAviso({
        id: String(this.avisos.length),
        txHash: tx,
        ledger: this.bloque,
        // Una hora que no entra en una fecha no la da ningún nodo.
        ledgerClosedAt: cierra < 8e15 ? new Date(cierra).toISOString() : undefined,
        topic: e.body.v0.topics.map((t) => t.toXDR("base64")),
        value: e.body.v0.data.toXDR("base64"),
      });
      if (aviso) this.avisos.push(aviso);
    }
  }

  abrir(a: Omit<OpenArgs, "room">, op: OpcionesDeLlamada & { readonly etiquetas?: readonly string[] } = {}): void {
    const r = this.red.open({ ...a, room: this.sala });
    if (!r.ok) throw new Error(`la red no abre: ${r.error}`);
    this.abrio = { ...a, room: this.sala };
    this.numero = eventId(a.organizer, a.key, (a.flags & 2) !== 0);
    this.apertura = this.transaccion({ metodo: "open", args: a }, a.time, xdr.ScVal.scvU64(r.room), op);
    if (a.first) this.tandas.push({ sello: null, firma: null, etiquetas: op.etiquetas ?? null, sal: null });
  }

  /** Un contrato que abre y cierra en la misma llamada: una sola transacción, con los avisos de las dos cosas. */
  abrirYCerrar(a: Omit<OpenArgs, "room">, cierre: CloseArgs, etiquetas: readonly string[]): void {
    const abierto = this.red.open({ ...a, room: this.sala });
    if (!abierto.ok) throw new Error(`la red no abre: ${abierto.error}`);
    const cerrado = this.red.close(cierre);
    if (!cerrado.ok) throw new Error(`la red no cierra: ${cerrado.error}`);
    this.abrio = { ...a, room: this.sala };
    this.numero = eventId(a.organizer, a.key, (a.flags & 2) !== 0);
    this.apertura = this.cierre = this.transaccion({ metodo: "open", args: a }, a.time, xdr.ScVal.scvU64(abierto.room), { porDentro: true });
    this.tandas.push({ sello: null, firma: null, etiquetas, sal: null });
  }

  /** Sella. `prevSignature` graba la anterior en la misma llamada, así que su aviso va antes. */
  sellar(a: SealArgs, etiquetas: readonly string[] | null, sal: string | null = null, op: OpcionesDeLlamada = {}): void {
    const r = this.red.seal(a);
    if (!r.ok) throw new Error(`la red no sella la tanda ${a.batch}: ${r.error}`);
    const { time: _hora, ...args } = a;
    const anterior = a.prevSignature ? this.avisoDelNumero(a.batch - 1) : [];
    const sello = this.transaccion({ metodo: "seal", id: this.numero, args }, a.time, xdr.ScVal.scvU64(r.round), op, anterior);
    this.tandas.push({ sello, firma: null, etiquetas, sal });
  }

  /** El número de una tanda, con su firma comprimida. Se da por buena: la comprueba quien revisa. `aparte` lo publica en otra transacción. */
  sale(tanda: number, firma: string, aparte = true): readonly number[] {
    const b = this.red.batches[tanda - 1];
    const suya = this.tandas[tanda - 1];
    if (!b || !suya) throw new Error("esa tanda no está sellada");
    const s = selectEligible(sha256(hexToBytes(firma)), b.drawHash, b.count, b.out, b.prizes + b.alternates);
    b.positions = s.positions;
    b.selected = s.selected;
    this.tandas[tanda - 1] = { ...suya, firma };
    this.firmasBuenas.add(`${b.round} ${firma}`);
    if (aparte) this.anotarAvisos(this.avisoDelNumero(tanda), "ab".repeat(32), roundTimeOf(b.round));
    return s.selected;
  }

  private avisoDelNumero(tanda: number): xdr.ContractEvent[] {
    const b = this.red.batches[tanda - 1];
    const firma = this.tandas[tanda - 1]?.firma;
    if (!b?.selected || !firma) return [];
    return [avisoEnXdr(this.contrato, "drawn", { id: this.numero, batch: tanda, round: b.round, signature: firma, randomness: aHex(sha256(hexToBytes(firma))), selected: b.selected })];
  }

  cerrar(a: CloseArgs, op: OpcionesDeLlamada = {}): void {
    const r = this.red.close(a);
    if (!r.ok) throw new Error(`la red no cierra: ${r.error}`);
    const { time: _hora, ...args } = a;
    this.cierre = this.transaccion({ metodo: "close", id: this.numero, args }, a.time, xdr.ScVal.scvVoid(), op);
  }

  /** Una llamada que el contrato rechaza, puesta en un recibo como si hubiera pasado. El historial no la tiene. */
  laRechazada(llamada: Llamada, hora: bigint): TransaccionDelRecibo {
    const { resultado: _, ...tx } = this.transaccion(llamada, hora, xdr.ScVal.scvVoid(), {});
    this.historial.delete(tx.hash);
    return tx;
  }

  recibo(cambios: Partial<Recibo> = {}): Recibo {
    if (this.abrio === null || this.apertura === null) throw new Error("no se abrió");
    return {
      red: "testnet",
      contrato: this.contrato,
      wasm: WASM,
      organiza: this.abrio.organizer,
      clave: this.abrio.key,
      sala: this.sala,
      lista: [...this.lista],
      apertura: this.apertura,
      tandas: [...this.tandas],
      cierre: this.cierre,
      ...cambios,
    };
  }

  /** El evento como lo guarda el contrato. */
  estado(): NonNullable<Testigos["estado"]> {
    const { abrio } = this;
    if (abrio === null) throw new Error("no se abrió");
    const ultima = this.red.batches[this.red.batches.length - 1];
    const orden = (x: Iterable<number>): number[] => [...new Set(x)].sort((p, q) => p - q);
    const { time, first: _first, validUntil: _limite, room: _sala, ...setup } = abrio;
    const evento: EventoLeido = {
      ...setup,
      maxBatches: this.red.maxBatches,
      openedAt: time,
      room: this.sala,
      closed: this.red.isClosed,
      batches: this.red.batches.length,
      count: ultima?.count ?? 0,
      commitment: ultima ? aHex(ultima.commitment) : NADIE,
      won: orden(this.red.results().flatMap((r) => (ultima && r.batch < ultima.batch ? r.used : []))),
      retired: orden(this.red.batches.flatMap((b) => [...b.retire])),
      otros: {},
      viveHasta: undefined,
    };
    const tandas = this.red.batches.map((b): TandaV3 => {
      const firma = this.tandas[b.batch - 1]?.firma;
      return {
        batch: b.batch,
        round: b.round,
        count: b.count,
        commitment: aHex(b.commitment),
        prizes: b.prizes,
        alternates: b.alternates,
        pool: b.pool,
        selected: b.selected,
        randomness: b.selected && firma ? aHex(sha256(hexToBytes(firma))) : null,
        otros: {},
        viveHasta: undefined,
      };
    });
    return { bloque: this.bloque + 5, evento, tandas };
  }

  /** Todo lo que se puede mirar, salvo lo que se cambie. */
  testigos(cambios: Partial<Testigos> = {}): Testigos {
    return {
      oficiales: [OFICIAL],
      ahora: T0 * 2n,
      firmaVale: (ronda, firma) => this.firmasBuenas.has(`${ronda} ${firma}`),
      codigo: WASM,
      historial: this.historial,
      ...cambios,
    };
  }
}

/** Una firma con forma de firma: 48 bytes que cambian con el número. Quien prueba la da por buena. */
export const firmaDeMentira = (n: number): string => `8${aHex(sha256(new TextEncoder().encode(`firma ${n}`))).slice(1)}${"ab".repeat(16)}`;

export const programaDe = (etiquetas: readonly string[]): string => aHex(programHash(etiquetas));

/** Una noche a mano: cada tanda se sella diez segundos después de que nació el número anterior. */
export class Noche extends RedDeMentira {
  private hora: bigint;

  constructor(readonly inicio = T0) {
    super();
    this.hora = inicio;
  }

  /** Abre con la tanda 1 adentro, o sin ella. */
  empezar(lista: readonly string[], primera: TandaCorta | null, setup: Partial<OpenArgs> = {}): this {
    const first = primera && this.sello(lista, primera, 1, null);
    if (first) this.lista = [...lista];
    this.abrir(
      {
        organizer: CUENTA,
        key: "11".repeat(32),
        devices: [],
        flags: 0,
        maxBatches: 0,
        notBefore: 0n,
        endsAt: this.inicio + 43_200n,
        tailDays: 7,
        time: this.inicio,
        validUntil: this.inicio + 240n,
        meta: "",
        terms: NADIE,
        listLock: null,
        first,
        ...setup,
      },
      { etiquetas: primera?.etiquetas ?? [] },
    );
    if (first) this.pasar();
    return this;
  }

  /** Sella la tanda que sigue con quienes llegaron, y saca su número. */
  seguir(t: TandaCorta, op: OpcionesDeLlamada & { readonly sinNumero?: boolean } = {}): this {
    const batch = this.red.batches.length + 1;
    const llegan = t.llegan ?? [];
    const sal = batch > 1 && llegan.length > 0 ? aHex(sha256(new TextEncoder().encode(`sal ${batch}`))) : null;
    const sello = this.sello(llegan, t, batch, sal);
    this.lista = [...this.lista, ...llegan];
    this.sellar({ ...sello, batch, by: t.by ?? CUENTA, time: this.hora, validUntil: this.hora + 240n, prevSignature: null }, t.etiquetas, sal, op);
    this.pasar(op.sinNumero !== true);
    return this;
  }

  terminar(absent: readonly number[] = [], op: OpcionesDeLlamada = {}): this {
    this.cerrar({ by: CUENTA, time: this.hora, openedAt: this.inicio, batches: this.red.batches.length, absent }, op);
    return this;
  }

  private sello(llegan: readonly string[], t: TandaCorta, batch: number, sal: string | null): FirstSeal {
    return {
      addCount: llegan.length,
      addHash: llegan.length === 0 ? NADIE : aHex(sal === null || batch === 1 ? listHash([...llegan]) : arrivalsHash(llegan, sal)),
      retire: t.retire ?? [],
      absent: t.absent ?? [],
      prizes: t.etiquetas.length,
      alternates: t.suplentes ?? 0,
      pool: t.conTodos ? "everyone" : "remaining",
      when: t.en === undefined ? { now: 30 } : { at: t.en },
      program: programaDe(t.etiquetas),
      meta: t.texto ?? "",
    };
  }

  private pasar(conNumero = true): void {
    const b = this.red.batches[this.red.batches.length - 1];
    if (!b) return;
    if (conNumero) this.sale(b.batch, firmaDeMentira(b.batch));
    this.hora = roundTimeOf(b.round) + 10n;
  }
}

export interface TandaCorta {
  readonly etiquetas: readonly string[];
  readonly suplentes?: number;
  readonly llegan?: readonly string[];
  readonly retire?: readonly number[];
  readonly absent?: readonly number[];
  readonly conTodos?: boolean;
  readonly texto?: string;
  readonly by?: string;
  /** La ronda escrita de antemano. Sin ella, a los 30 segundos. */
  readonly en?: bigint;
}
