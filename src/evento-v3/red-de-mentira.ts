import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { Keypair, SorobanDataBuilder, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { ContractV3, EventV3, eventId, roundTimeOf, type DrawOk, type Done, type OpenOk, type Published, type Rejection, type SealArgs, type SealOk } from "../protocol/v3";
import { crearRpcRed } from "../stellar/rpc-red";
import type { Llamada } from "../stellar/v3/argumentos";
import { escribir, escribirCampos, leer, leerCampos } from "../stellar/v3/codigo";
import type { RedV3 } from "../stellar/v3/contrato";
import { APERTURA, AVISOS, CLAVES, EVENTO, PRIMERA_TANDA, SELLO, TANDA, TEMAS, type Tipo, type Valores } from "../stellar/v3/forma";
import { AHORA, CONTRATO } from "./ayuda-de-pruebas";
import type { Firmante } from "./firmantes";
import { firmaDe } from "./numeros-de-mentira";
import type { Reloj } from "./resolver";

/**
 * Una red de Stellar de mentira para las pruebas del envío, con su reloj: los segundos pasan solo cuando nadie está haciendo nada. No
 * viaja en el sitio y no sale nada de la máquina.
 *
 * Los pedidos y las respuestas son XDR de verdad. Adentro, el contrato es la referencia del protocolo (`ContractV3`), así que contesta
 * con los mismos errores y en el mismo orden. Como la red de verdad: cierra bloques, toma una transacción por cuenta y por bloque, le
 * exige el número de secuencia que sigue, lo gasta aunque la transacción falle, y cada nodo puede estar atrasado o caído.
 */

const PASE = "Red de mentira, 2026";

/* --------------------------------------------------------------- el azar y el reloj */

/** Números entre 0 y 1 que dependen solo de la semilla. */
export function azarDe(semilla: string): () => number {
  let bloque = sha256(new TextEncoder().encode(semilla));
  let i = 0;
  return () => {
    if (i + 4 > bloque.length) {
      bloque = sha256(bloque);
      i = 0;
    }
    const n = new DataView(bloque.buffer, bloque.byteOffset + i, 4).getUint32(0);
    i += 4;
    return n / 2 ** 32;
  };
}

/** Un reloj que salta de una cosa a la siguiente. */
export class RelojDeMentira implements Reloj {
  ms = AHORA;
  private orden = 0;
  private cola: { cuando: number; orden: number; hacer: () => void }[] = [];

  readonly ahora = (): number => this.ms;
  readonly dormir = (ms: number): Promise<void> => new Promise((listo) => this.en(ms, listo));

  en(ms: number, hacer: () => void): void {
    const cosa = { cuando: this.ms + Math.max(0, ms), orden: this.orden++, hacer };
    let i = this.cola.length;
    while (i > 0 && (this.cola[i - 1] as typeof cosa).cuando > cosa.cuando) i--;
    this.cola.splice(i, 0, cosa);
  }

  /** Hace pasar el tiempo hasta que la promesa termina. */
  async correr<T>(que: Promise<T>, topeMs = 3_600_000): Promise<T> {
    const hasta = this.ms + topeMs;
    let termino = false;
    const fin = (): void => void (termino = true);
    que.then(fin, fin);
    for (;;) {
      await new Promise((listo) => setImmediate(listo));
      if (termino) return que;
      const sigue = this.cola.shift();
      if (!sigue || sigue.cuando > hasta) throw new Error(`no terminó en ${topeMs / 1000} s de la red`);
      this.ms = sigue.cuando;
      sigue.hacer();
    }
  }
}

/* --------------------------------------------------------------- el contrato */

/** Las partes de la referencia que hacen falta para copiarla y para escribir el estado. */
interface PorDentro {
  won: Set<number>;
  retired: Set<number>;
  list: EventV3["batches"][number][];
  log: Published[];
  closed: boolean;
}
const adentro = (e: EventV3): PorDentro => e as unknown as PorDentro;

/** Una copia que se puede cambiar sin tocar la otra. */
function copia(e: EventV3): EventV3 {
  const c = Object.assign(Object.create(Object.getPrototypeOf(e) as object) as object, e) as EventV3;
  const d = adentro(c);
  d.won = new Set(d.won);
  d.retired = new Set(d.retired);
  d.list = d.list.map((t) => ({ ...t }));
  d.log = [...d.log];
  return c;
}

type Hecha = OpenOk | SealOk | DrawOk | Done | Rejection;

function llamar(ev: EventV3, l: Llamada, time: bigint, sala: bigint): Hecha {
  switch (l.metodo) {
    case "open":
      return ev.open({ ...l.args, time, room: sala });
    case "seal":
      return ev.seal({ ...l.args, time });
    case "draw":
      return ev.draw({ ...l.args, time });
    case "close":
      return ev.close({ ...l.args, time });
  }
}

const texto = (v: { toString(): string }): string => v.toString();

function abrirSobre(sobre: string, pase = PASE): ReturnType<TransactionBuilder["build"]> {
  const tx = TransactionBuilder.fromXDR(sobre, pase);
  if ("innerTransaction" in tx) throw new Error("la transacción vino envuelta");
  return tx;
}

/** Lee la llamada de una transacción, como el contrato. */
function leerLlamada(tx: ReturnType<TransactionBuilder["build"]>): Llamada {
  const op = tx.operations[0];
  if (op?.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("otra operación");
  const { functionName, args } = op.func.invokeContract;
  const de = <T extends Tipo>(tipo: T, i: number): Valores[T] => leer(tipo, args[i] as xdr.ScVal) as Valores[T];
  const campos = (tabla: { readonly [campo: string]: Tipo }, i: number): never => leerCampos(tabla, args[i] as xdr.ScVal)?.campos as never;
  const metodo = texto(functionName);
  if (metodo === "open") {
    const first = args[3]?.type === "scvVoid" ? null : campos(PRIMERA_TANDA, 3);
    return { metodo, args: { organizer: de("cuenta", 0), key: de("huella", 1), ...(campos(APERTURA, 2) as object), first, validUntil: de("u64", 4) } as never };
  }
  if (metodo === "seal") return { metodo, id: de("huella", 1), args: { by: de("cuenta", 0), batch: de("u32", 2), ...(campos(SELLO, 3) as object) } as Omit<SealArgs, "time"> };
  if (metodo === "draw") return { metodo, id: de("huella", 0), args: { batch: de("u32", 1), signature: de("firma", 2) } };
  if (metodo === "close") return { metodo, id: de("huella", 1), args: { by: de("cuenta", 0), openedAt: de("u64", 2), batches: de("u32", 3), absent: de("lineas", 4) } };
  throw new Error(`el contrato no tiene ${metodo}`);
}

/* --------------------------------------------------------------- la red */

interface Tx {
  readonly hash: string;
  readonly sobre: string;
  readonly cuenta: string;
  readonly secuencia: bigint;
  readonly venceEn: number;
  readonly llamada: Llamada;
}
export interface TxEnBloque {
  readonly hash: string;
  readonly sobre: string;
  readonly bloque: number;
  readonly hora: number;
  readonly bien: boolean;
  readonly error?: string;
  readonly llamada: Llamada;
}
interface Version<T> {
  readonly desde: number;
  readonly valor: T;
}
const enElBloque = <T>(versiones: readonly Version<T>[] | undefined, bloque: number): T | null => {
  for (let i = (versiones?.length ?? 0) - 1; i >= 0; i--) if ((versiones as Version<T>[])[i]!.desde <= bloque) return (versiones as Version<T>[])[i]!.valor;
  return null;
};

/** Cómo se porta la red. Todo va de 0 a 1, salvo los tiempos. */
export interface Caracter {
  /** Cuánto tarda cada bloque, en milisegundos. */
  bloqueMs: () => number;
  /** Cuánto tarda cada viaje de ida o de vuelta. */
  viajeMs: () => number;
  /** Que un pedido no llegue, y que llegue pero se pierda la respuesta. */
  noLlega: () => boolean;
  sePierdeLaRespuesta: () => boolean;
  /** Que una transacción tomada entre en un bloque, y que la red la pierda después de decir que la tomó. */
  entra: () => boolean;
  laPierde: () => boolean;
  /** Que la red conteste que está llena. */
  llena: () => boolean;
  /** Que una transacción falle por un límite, sin tocar el contrato. */
  falla: () => boolean;
}
export const TRANQUILA: Caracter = {
  bloqueMs: () => 5_000,
  viajeMs: () => 100,
  noLlega: () => false,
  sePierdeLaRespuesta: () => false,
  entra: () => true,
  laPierde: () => false,
  llena: () => false,
  falla: () => false,
};

/** Lo que una prueba puede hacer con un pedido al RPC antes de que la red lo mire. */
export type Desvio = (metodo: string, params: Record<string, unknown>, aparato: string) => "corte" | "sin-respuesta" | "nada" | undefined;

const RECHAZO = (cual: "txBadSeq" | "txTooLate" | "txInsufficientBalance" | "txInsufficientFee"): string =>
  new xdr.TransactionResult({ feeCharged: 0n, result: xdr.TransactionResultResult[cual](), ext: xdr.TransactionResultExt.v0() }).toXDR("base64");
const RECURSOS = new SorobanDataBuilder().setResourceFee(1_000).build().toXDR("base64");
const finDe = (bloque: number): string => `00${((BigInt(bloque) + 1n) << 32n) - 1n}-4294967295`;

let redes = 0;

export class RedDeMentira {
  /** Va en las direcciones: lo que quedó vivo de una prueba anterior no le pregunta a esta red. */
  private readonly numero = `red-${++redes}`;
  readonly reloj = new RelojDeMentira();
  readonly contrato = new ContractV3(100_001n);
  private readonly bloques: number[] = [];
  /** Cuándo cerró cada bloque según el reloj de la prueba, en milisegundos. */
  private readonly cierres: number[] = [];
  private readonly primero = 1_000;
  private readonly cuentas = new Map<string, Version<bigint>[]>();
  private readonly eventos = new Map<string, Version<EventV3>[]>();
  private readonly avisos: { id: string; ledger: number; txHash: string; de: Published }[] = [];
  readonly txs = new Map<string, TxEnBloque>();
  /** Todo lo que llegó a algún nodo. */
  private readonly vistas = new Map<string, Pick<Tx, "cuenta" | "secuencia" | "venceEn">>();
  private esperando: (Tx & { desde: number })[] = [];
  private readonly atrasos = new Map<string, number>();
  private readonly muertos = new Set<string>();
  /** La última vez que un pedido de cada aparato no tuvo respuesta. */
  readonly ultimoCorte = new Map<string, number>();
  /** Lo que cada aparato le hizo llegar a la red. Dos con la misma cuenta y el mismo plan arman y firman la misma transacción. */
  readonly mandadas = new Map<string, Set<string>>();
  readonly pedidos: { metodo: string; aparato: string; cuando: number }[] = [];
  desvio: Desvio = () => undefined;
  /** Cuántos bloques hacia atrás guarda la red las transacciones y los avisos. */
  guarda = Infinity;
  /** Cuántos bloques espera una transacción su lugar antes de que la red la olvide. */
  olvidaEn = 4;
  /** Con esto la red no toma nada, y dice por qué. */
  rechazo: Parameters<typeof RECHAZO>[0] | null = null;
  /** Con esto toda simulación contesta ese error, diga lo que diga el contrato. */
  errorAlSimular: string | null = null;
  /** Lo que pasa en cada bloque antes de las transacciones. */
  alCerrar: (bloque: number, hora: number) => void = () => undefined;

  constructor(readonly caracter: Caracter = { ...TRANQUILA }) {
    this.cerrar();
    const seguir = (): void => {
      this.cerrar();
      this.reloj.en(this.caracter.bloqueMs(), seguir);
    };
    this.reloj.en(this.caracter.bloqueMs(), seguir);
  }

  get ultimo(): number {
    return this.primero + this.bloques.length - 1;
  }
  hora(bloque: number = this.ultimo): number {
    return this.bloques[bloque - this.primero] as number;
  }
  cerroA(bloque: number): number {
    return this.cierres[bloque - this.primero] ?? 0;
  }
  /** ¿La red tiene esa transacción esperando su bloque, y todavía le toca su número? Un nodo atrasado toma una que ya no puede entrar. */
  espera(hash: string): boolean {
    return this.esperando.some((x) => x.hash === hash && x.secuencia === (this.secuencia(x.cuenta) ?? 0n) + 1n);
  }
  /** El bloque en que dejó de poder entrar algo que se mandó, o null si no llegó a la red o todavía puede. */
  murioEn(hash: string): number | null {
    const tx = this.vistas.get(hash);
    if (!tx) return null;
    const porHora = this.bloques.findIndex((hora) => hora > tx.venceEn);
    const porNumero = this.cuentas.get(tx.cuenta)?.find((v) => v.valor >= tx.secuencia)?.desde;
    const bloque = Math.min(porHora < 0 ? Infinity : porHora + this.primero, porNumero ?? Infinity);
    return bloque === Infinity ? null : bloque;
  }
  evento(id: string): EventV3 | null {
    return enElBloque(this.eventos.get(id), this.ultimo);
  }

  /** Una cuenta con saldo. */
  crearCuenta(cuenta: string, secuencia = 7_000n): void {
    this.cuentas.set(cuenta, [{ desde: this.primero, valor: secuencia }]);
  }
  secuencia(cuenta: string, bloque = this.ultimo): bigint | null {
    return enElBloque(this.cuentas.get(cuenta), bloque);
  }
  /** La cuenta manda otra cosa desde otro lado, y se gasta un número. */
  gastarSecuencia(cuenta: string): void {
    this.cuentas.get(cuenta)?.push({ desde: this.ultimo, valor: (this.secuencia(cuenta) ?? 0n) + 1n });
  }

  /** Cierra un bloque. */
  cerrar(): void {
    const antes = this.bloques[this.bloques.length - 1] ?? 0;
    this.bloques.push(Math.max(antes, Math.floor(this.reloj.ahora() / 1000)));
    this.cierres.push(this.reloj.ahora());
    const hora = this.hora();
    this.alCerrar(this.ultimo, hora);
    const usadas = new Set<string>();
    const quedan: typeof this.esperando = [];
    for (const tx of this.esperando) {
      const sigue = (this.secuencia(tx.cuenta) ?? 0n) + 1n;
      if (hora > tx.venceEn || tx.secuencia < sigue || this.ultimo - tx.desde > this.olvidaEn) continue;
      if (usadas.has(tx.cuenta) || tx.secuencia !== sigue || !this.caracter.entra()) {
        quedan.push(tx);
        continue;
      }
      usadas.add(tx.cuenta);
      this.gastarSecuencia(tx.cuenta);
      const error = this.caracter.falla() ? "Error(Budget, ExceededLimit)" : this.ejecutar(tx.llamada, tx.hash);
      this.txs.set(tx.hash, { ...tx, bloque: this.ultimo, hora, bien: error === null, ...(error === null ? {} : { error }) });
    }
    this.esperando = quedan;
  }

  /** Hace una llamada en el último bloque, como si la hubiera mandado otra cuenta. Devuelve el error, o null si pasó. */
  ejecutar(l: Llamada, hash: string): string | null {
    const hora = BigInt(this.hora());
    if (l.metodo === "open") {
      const r = this.contrato.open({ ...l.args, time: hora });
      if (!r.ok) return `HostError: Error(Contract, #${r.code})`;
      const id = this.idDe(l);
      this.publicar(id, copia(this.contrato.event(id) as EventV3), 0, hash);
      return null;
    }
    const ev = this.contrato.event(l.id);
    const publicados = ev?.published.length ?? 0;
    const r = ev === null ? ({ ok: false, code: 1 } as const) : llamar(ev, l, hora, 0n);
    if (!r.ok) return `HostError: Error(Contract, #${r.code})`;
    this.publicar(l.id, copia(ev as EventV3), publicados, hash);
    return null;
  }

  private publicar(id: string, ev: EventV3, desde: number, hash: string): void {
    const versiones = this.eventos.get(id) ?? [];
    this.eventos.set(id, versiones);
    versiones.push({ desde: this.ultimo, valor: ev });
    for (const de of ev.published.slice(desde)) {
      this.avisos.push({ id: `00${BigInt(this.ultimo) << 32n}-${String(this.avisos.length).padStart(10, "0")}`, ledger: this.ultimo, txHash: hash, de });
    }
  }

  /* ------------------------------------------------------------- los aparatos */

  private readonly vidas = new Map<string, number>();
  /** Una página nueva de un aparato. Cada una tiene su número, para poder cerrar esa sola. */
  paginaNueva(aparato: string): number {
    const vida = (this.vidas.get(aparato) ?? -1) + 1;
    this.vidas.set(aparato, vida);
    return vida;
  }
  /** Los nodos por los que habla una página de un aparato. */
  red(aparato: string, vida: number): RedV3 {
    const nodos = ["uno", "dos"].map((n) => `https://${n}.example.org/${this.numero}/${aparato}/${vida}`);
    return { red: "testnet", contractId: CONTRATO, passphrase: PASE, rpc: crearRpcRed("testnet", nodos, { ahora: this.reloj.ahora }) };
  }
  /** Cuántos bloques atrás está un nodo. */
  atrasar(nodo: "uno" | "dos", bloques: number): void {
    this.atrasos.set(nodo, bloques);
  }
  /** Se cerró la página: lo que ya salió sigue su camino, y nadie recibe la respuesta. */
  matar(aparato: string, vida: number): void {
    this.muertos.add(`${aparato}/${vida}`);
  }

  /** Lo que reemplaza a `fetch`. */
  readonly fetch = async (direccion: string, init: { readonly body: string }): Promise<{ status: number; json: () => Promise<unknown> }> => {
    const { hostname, pathname } = new URL(direccion);
    const nodo = hostname.split(".")[0] as string;
    const [, numero, aparato = "", vida] = pathname.split("/");
    const quien = `${aparato}/${vida}`;
    const { method, params = {} } = JSON.parse(init.body) as { method: string; params?: Record<string, unknown> };
    const { reloj, caracter } = this;
    const nunca = new Promise<never>(() => undefined);
    if (numero !== this.numero || this.muertos.has(quien)) return nunca;
    this.pedidos.push({ metodo: method, aparato, cuando: reloj.ahora() });
    const desvio = this.desvio(method, params, aparato);
    if (desvio === "nada") return nunca;
    const corte = async (): Promise<never> => {
      this.ultimoCorte.set(aparato, reloj.ahora());
      throw new TypeError("Failed to fetch");
    };
    if (desvio === "corte" || (desvio === undefined && caracter.noLlega())) {
      await reloj.dormir(caracter.viajeMs());
      return this.muertos.has(quien) ? nunca : corte();
    }
    await reloj.dormir(caracter.viajeMs());
    const bloque = Math.max(this.primero, this.ultimo - (this.atrasos.get(nodo) ?? 0));
    let cuerpo: unknown;
    try {
      if (method === "sendTransaction") {
        const suyas = this.mandadas.get(aparato) ?? new Set();
        this.mandadas.set(aparato, suyas.add(bytesToHex(abrirSobre(String(params.transaction)).hash())));
      }
      cuerpo = { result: this.contestar(method, params, bloque) };
    } catch (e) {
      cuerpo = { error: { code: -32600, message: e instanceof Error ? e.message : String(e) } };
    }
    await reloj.dormir(caracter.viajeMs());
    if (this.muertos.has(quien)) return nunca;
    if (desvio === "sin-respuesta" || caracter.sePierdeLaRespuesta()) return corte();
    return { status: 200, json: () => Promise.resolve(cuerpo) };
  };

  private contestar(metodo: string, params: Record<string, unknown>, bloque: number): object {
    const masViejo = Math.max(1, bloque - this.guarda);
    const ahora = { latestLedger: bloque, latestLedgerCloseTime: String(this.hora(bloque)), oldestLedger: masViejo };
    switch (metodo) {
      case "getLatestLedger":
        return { sequence: bloque, closeTime: String(this.hora(bloque)) };
      case "getHealth":
        return { status: "healthy", ...ahora };
      case "getTransaction": {
        const t = this.txs.get(String(params.hash));
        if (!t || t.bloque > bloque || t.bloque < masViejo) return { status: "NOT_FOUND", ...ahora, ledger: 0, createdAt: "0" };
        return { status: t.bien ? "SUCCESS" : "FAILED", ...ahora, ledger: t.bloque, createdAt: String(t.hora), envelopeXdr: t.sobre };
      }
      case "getLedgerEntries":
        return { latestLedger: bloque, entries: (params.keys as string[]).flatMap((k) => this.entrada(k, bloque)) };
      case "getEvents":
        return { ...ahora, ...this.buscar(params, bloque, masViejo) };
      case "simulateTransaction":
        return { latestLedger: bloque, ...this.simular(String(params.transaction), bloque) };
      case "sendTransaction":
        return { ...ahora, ...this.recibir(String(params.transaction), bloque) };
      default:
        throw new Error(`la red de mentira no contesta ${metodo}`);
    }
  }

  private readonly claves = new Map<string, { cuenta: string } | { id: string; tanda: number } | null>();
  private queEs(clave: string): { cuenta: string } | { id: string; tanda: number } | null {
    const ya = this.claves.get(clave);
    if (ya !== undefined) return ya;
    const k = xdr.LedgerKey.fromXDR(clave, "base64");
    let es: ReturnType<RedDeMentira["queEs"]> = null;
    if (k.type === "account" && k.account.accountId.type === "publicKeyTypeEd25519") es = { cuenta: StrKey.encodeEd25519PublicKey(k.account.accountId.ed25519.toBytes()) };
    else if (k.type === "contractData" && k.contractData.key.type === "scvVec") {
      const [nombre, id, n] = k.contractData.key.vec ?? [];
      const tanda = nombre?.type === "scvSymbol" && texto(nombre.sym) === CLAVES.tanda ? leer("u32", n as xdr.ScVal) : 0;
      es = { id: leer("huella", id as xdr.ScVal) as string, tanda: tanda as number };
    }
    this.claves.set(clave, es);
    return es;
  }

  private readonly escritas = new WeakMap<EventV3, Map<number, string>>();
  private entrada(clave: string, bloque: number): unknown[] {
    const que = this.queEs(clave);
    if (que === null) return [];
    if ("cuenta" in que) {
      const seqNum = this.secuencia(que.cuenta, bloque);
      if (seqNum === null) return [];
      const cuenta = new xdr.AccountEntry({
        accountId: Keypair.fromPublicKey(que.cuenta).xdrPublicKey(),
        balance: 100_000_000n,
        seqNum,
        numSubEntries: 0,
        inflationDest: null,
        flags: 0,
        homeDomain: "",
        thresholds: new Uint8Array([1, 0, 0, 0]),
        signers: [],
        ext: xdr.AccountEntryExt.v0(),
      });
      return [{ key: clave, xdr: xdr.LedgerEntryData.account(cuenta).toXDR("base64"), liveUntilLedgerSeq: 0 }];
    }
    const ev = enElBloque(this.eventos.get(que.id), bloque);
    if (ev === null || que.tanda > ev.batches.length) return [];
    const yaEscritas = this.escritas.get(ev) ?? new Map<number, string>();
    this.escritas.set(ev, yaEscritas);
    const escrita = yaEscritas.get(que.tanda) ?? this.escribirEntrada(clave, ev, que.tanda);
    yaEscritas.set(que.tanda, escrita);
    return [{ key: clave, xdr: escrita, liveUntilLedgerSeq: bloque + 100_000 }];
  }

  private escribirEntrada(clave: string, ev: EventV3, tanda: number): string {
    const k = xdr.LedgerKey.fromXDR(clave, "base64");
    if (k.type !== "contractData") throw new Error("otra entrada");
    const { won, retired, closed } = adentro(ev);
    const enOrden = (x: Set<number>): number[] => [...x].sort((a, b) => a - b);
    let val: xdr.ScVal;
    if (tanda === 0) {
      const abierto = ev.published[0] as Extract<Published, { name: "opened" }>;
      const { data, topics } = abierto;
      const u = ev.batches[ev.batches.length - 1];
      val = escribirCampos(EVENTO, {
        organizer: topics.organizer,
        key: this.llaves.get(topics.id),
        devices: data.devices,
        flags: data.flags,
        maxBatches: data.max_batches,
        notBefore: data.not_before,
        endsAt: data.ends_at,
        tailDays: data.tail_days,
        listLock: data.list_lock,
        terms: data.terms,
        meta: data.meta,
        openedAt: data.opened_at,
        room: topics.room,
        closed,
        batches: ev.batches.length,
        count: u?.count ?? 0,
        commitment: u ? bytesToHex(u.commitment) : "00".repeat(32),
        won: enOrden(won),
        retired: enOrden(retired),
      });
    } else {
      const t = ev.batches[tanda - 1] as EventV3["batches"][number];
      const { round, count, prizes, alternates, pool, selected } = t;
      val = escribirCampos(TANDA, { round, count, commitment: bytesToHex(t.commitment), prizes, alternates, pool, selected, randomness: selected === null ? null : firmaDe(round).semilla });
    }
    const { contract, key, durability } = k.contractData;
    return xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract, key, durability, val })).toXDR("base64");
  }
  /** Las claves de los eventos por su número: la referencia no las guarda. */
  readonly llaves = new Map<string, string>();

  private buscar(params: Record<string, unknown>, bloque: number, masViejo: number): object {
    const { startLedger = masViejo, filters, pagination } = params as { startLedger?: number; filters: { topics: string[][] }[]; pagination: { cursor?: string } };
    if (startLedger < masViejo || startLedger > bloque) throw new Error(`startLedger must be within the ledger range: ${masViejo} - ${bloque}`);
    const filtro = filters[0]?.topics[0] ?? [];
    const events = this.avisos
      .filter((a) => a.ledger >= startLedger && a.ledger <= bloque && (pagination.cursor === undefined || a.id > pagination.cursor))
      .map((a) => ({ a, topic: this.temas(a.de) }))
      .filter(({ topic }) => filtro.slice(0, -1).every((s, i) => s === "*" || s === topic[i]))
      .map(({ a, topic }) => ({ id: a.id, txHash: a.txHash, ledger: a.ledger, ledgerClosedAt: new Date(this.hora(a.ledger) * 1000).toISOString(), topic, value: this.dato(a.de) }));
    return { events, cursor: finDe(bloque) };
  }
  private temas(p: Published): string[] {
    const tabla: { readonly [campo: string]: Tipo } = AVISOS[p.name];
    const temas = p.topics as { readonly [campo: string]: Valores[Tipo] };
    return [xdr.ScVal.scvSymbol(p.name), ...Object.keys(TEMAS[p.name]).map((campo) => escribir(tabla[campo] as Tipo, temas[campo]))].map((v) => v.toXDR("base64"));
  }
  private dato(p: Published): string {
    const delDato = Object.fromEntries(Object.entries(AVISOS[p.name]).filter(([campo]) => !(campo in TEMAS[p.name])));
    return escribirCampos(delDato as never, p.data as never).toXDR("base64");
  }

  private simular(sobre: string, bloque: number): object {
    const l = leerLlamada(abrirSobre(sobre));
    if (this.errorAlSimular !== null) return { error: this.errorAlSimular, events: [] };
    const guardado = enElBloque(this.eventos.get(l.metodo === "open" ? this.idDe(l) : l.id), bloque);
    const r = llamar(guardado === null ? new EventV3() : copia(guardado), l, BigInt(this.hora(bloque)), 1n);
    if (!r.ok) return { error: `HostError: Error(Contract, #${r.code})`, events: [] };
    return { transactionData: RECURSOS, minResourceFee: "1000", events: [], results: [{ auth: [], xdr: xdr.ScVal.scvVoid().toXDR("base64") }] };
  }
  private idDe(l: Extract<Llamada, { metodo: "open" }>): string {
    const id = eventId(l.args.organizer, l.args.key, false);
    this.llaves.set(id, l.args.key);
    return id;
  }

  private recibir(sobre: string, bloque: number): object {
    const tx = abrirSobre(sobre);
    const hash = bytesToHex(tx.hash());
    if (tx.signatures.length !== 1) throw new Error("sin firma");
    const secuencia = BigInt(tx.sequence);
    const venceEn = Number(tx.timeBounds?.maxTime);
    this.vistas.set(hash, { cuenta: tx.source, secuencia, venceEn });
    const entro = this.txs.get(hash);
    if (entro && this.ultimo - entro.bloque <= 10) return { status: "TRY_AGAIN_LATER", hash };
    if (this.rechazo !== null) return { status: "ERROR", hash, errorResultXdr: RECHAZO(this.rechazo) };
    if (this.hora(bloque) > venceEn) return { status: "ERROR", hash, errorResultXdr: RECHAZO("txTooLate") };
    if (this.esperando.some((x) => x.hash === hash)) return { status: "DUPLICATE", hash };
    if (secuencia !== (this.secuencia(tx.source, bloque) ?? -2n) + 1n) return { status: "ERROR", hash, errorResultXdr: RECHAZO("txBadSeq") };
    if (this.esperando.some((x) => x.cuenta === tx.source) || this.caracter.llena()) return { status: "TRY_AGAIN_LATER", hash };
    if (!this.caracter.laPierde()) this.esperando.push({ hash, sobre, cuenta: tx.source, secuencia, venceEn, llamada: leerLlamada(tx), desde: this.ultimo });
    return { status: "PENDING", hash };
  }
}

/** Un firmante con su llave en memoria. `firmadas` guarda el hash de cada cosa que firmó, y `sellos`, solo el de cada apertura o sello. */
export interface FirmanteDeMentira extends Firmante {
  readonly firmadas: string[];
  readonly sellos: string[];
}
export function firmanteDeMentira(nombre: string, o: { aMano?: boolean; antes?: () => Promise<void> } = {}): FirmanteDeMentira {
  const llave = Keypair.fromRawEd25519Seed(sha256(new TextEncoder().encode(nombre)));
  const firmadas: string[] = [];
  const sellos: string[] = [];
  return {
    cuenta: llave.publicKey(),
    aMano: o.aMano ?? false,
    firmadas,
    sellos,
    firmar: async (sobre, pase) => {
      await o.antes?.();
      const tx = abrirSobre(sobre, pase);
      tx.sign(llave);
      const hash = bytesToHex(tx.hash());
      firmadas.push(hash);
      if (["open", "seal"].includes(leerLlamada(tx).metodo)) sellos.push(hash);
      return tx.toXDR();
    },
  };
}

/** Cuánto falta para que nazca una ronda, en milisegundos. */
export const faltaPara = (red: RedDeMentira, ronda: bigint): number => Math.max(0, Number(roundTimeOf(ronda)) * 1000 - red.reloj.ahora());
