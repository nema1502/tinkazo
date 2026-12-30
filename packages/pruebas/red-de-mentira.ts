import { Address, FeeBumpTransaction, Keypair, SorobanDataBuilder, TransactionBuilder, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { decompressG1, verifyRound } from "../../src/protocol/drand";
import { MIN_LEAD_SECS } from "../../src/protocol/verificacion";
import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../../src/protocol/quicknet";
import { select } from "../../src/protocol/select";
import { contratosOficiales, passphraseDe } from "../../src/stellar/oficiales";
import type { Clock } from "../sdk/src/clock";
import { throwIfCancelled } from "../sdk/src/errors";
import firmas from "./firmas.json";

/**
 * Una red de prueba de Stellar entera, de mentira y con el reloj propio, para hacer un sorteo de punta a punta sin salir de la
 * máquina. Solo para las pruebas.
 *
 * Contesta lo que contestan el RPC, el historial, el grifo y el faro. El contrato hace lo mismo que el de verdad con el código del
 * protocolo (`src/protocol`), con los mismos errores, y las firmas del faro son firmas de verdad de rondas seguidas
 * (`firmas.json`). Lo que viaja es XDR armado y leído con el SDK de Stellar, no una copia de su forma.
 *
 * Dormir adelanta el reloj: un sorteo que en la red tarda un minuto acá pasa en un instante.
 */

const CIERRE_CADA_S = 5;
/** Cuánto se acuerda la red de una transacción: siete días. De los sorteos se acuerda siempre. */
const GUARDA_S = 7 * 24 * 3600;
const contrato = contratosOficiales("testnet").find((c) => c.vigente)!;
const passphrase = passphraseDe("testnet");

const sym = (s: string): xdr.ScVal => xdr.ScVal.scvSymbol(s);
const u32 = (n: number): xdr.ScVal => xdr.ScVal.scvU32(n);
const u64 = (n: number | bigint): xdr.ScVal => xdr.ScVal.scvU64(BigInt(n));
const bytes = (h: string): xdr.ScVal => xdr.ScVal.scvBytes(hexToBytes(h));
const mapa = (o: Record<string, xdr.ScVal>): xdr.ScVal =>
  xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: sym(k), val: o[k] as xdr.ScVal })));

interface SorteoFalso {
  id: number;
  organizer: string;
  listHash: string;
  count: number;
  numWinners: number;
  round: number;
  sealedAt: number;
  ledger: number;
  meta: string;
  draw?: { signature: string; randomness: string; winners: number[]; drawnAt: number };
}

interface Entrada {
  /** El de la transacción de adentro, si otra cuenta la envolvió para pagar su comisión: la red la encuentra por los dos. */
  hash: string;
  /** El del sobre que se mandó. */
  hashDeAfuera: string;
  tx: Transaction;
  /** Quién pagó la comisión. */
  paga: string;
  xdr: string;
  /** En qué cierre se aplica. */
  ledger: number;
  estado?: "SUCCESS" | "FAILED";
  valor?: xdr.ScVal | undefined;
}

export interface Pedido {
  url: string;
  metodo: string;
  /** El cuerpo entero, para mirar qué salió de la máquina. */
  cuerpo: string;
}

export interface RedDeMentira {
  fetch: typeof fetch;
  clock: Clock;
  sorteos: SorteoFalso[];
  pedidos: Pedido[];
  /** Se llama antes de contestar: si lanza, ese pedido no llega. Si devuelve un número, se contesta con ese estado. */
  antes: (p: Pedido) => void | number;
  /** Lo que se contesta en lugar de la red, que no se entera del pedido. */
  contesta: (p: Pedido) => unknown;
  /** Se llama con la respuesta ya lista: si lanza, la red hizo lo suyo y la respuesta se pierde. */
  despues: (p: Pedido) => void;
  /** Cuánto tarda el faro en publicar una ronda, en segundos. */
  demoraDelFaro: number;
  /** Otra persona sella: para probar que se ve. */
  sellarAfuera(op: { listHash: string; count: number; numWinners: number; meta: string }): number;
  /** Alguien graba el resultado antes. */
  grabarAfuera(id: number): void;
  /** Una cuenta que existe y no tiene con qué pagar una comisión. Con `libre`, lo que le queda para gastar, en stroops. */
  cuentaSinSaldo(direccion: string, libre?: bigint): void;
  /** Lo que entró en la red, en orden: de quién es, quién pagó y qué hizo. */
  entraron(): { hash: string; de: string; paga: string; metodo: string }[];
}

/** Un no de la red, con su código, como lo contesta el RPC. */
export const rechazoDeLaRed = (result: xdr.TransactionResultResult): string => new xdr.TransactionResult({ feeCharged: 0n, result, ext: xdr.TransactionResultExt.v0() }).toXdr("base64");

/** El motivo de la transacción de adentro, como llega si otra cuenta la envolvió para pagar: el de afuera dice solo que la de adentro falló. */
export const rechazoDeAdentro = (result: xdr.InnerTransactionResultResult): xdr.TransactionResultResult =>
  xdr.TransactionResultResult.txFeeBumpInnerFailed(
    new xdr.InnerTransactionResultPair({ transactionHash: new Uint8Array(32), result: new xdr.InnerTransactionResult({ feeCharged: 0n, result, ext: xdr.InnerTransactionResultExt.v0() }) }),
  );

class NoDelContrato extends Error {
  constructor(readonly numero: number) {
    super(`HostError: Error(Contract, #${numero})\n\nEvent log (newest first):`);
  }
}

export function redDeMentira(): RedDeMentira {
  let ms = (roundTime(firmas.desde) - 20) * 1000;
  const inicio = Math.floor(ms / 1000) - 1;
  const cuentas = new Map<string, bigint>();
  const sinSaldo = new Map<string, bigint>();
  const entradas = new Map<string, Entrada>();
  const sorteos: SorteoFalso[] = [];

  const ahora = (): number => ms / 1000;
  const ledger = (): number => 1000 + Math.floor((ahora() - inicio) / CIERRE_CADA_S);
  const cierreDe = (n: number): number => inicio + (n - 1000) * CIERRE_CADA_S;

  const sorteoDe = (id: number): SorteoFalso => {
    const s = sorteos[id - 1];
    if (!s) throw new NoDelContrato(1);
    return s;
  };

  /** Lo que hace el contrato (contracts/raffle/src/lib.rs), con la hora del cierre. `aplicar` en falso es una simulación. */
  function llamar(tx: Transaction, hora: number, seq: number, aplicar: boolean): xdr.ScVal {
    const op = tx.operations[0];
    if (!op || op.type !== "invokeHostFunction" || op.func.type !== "hostFunctionTypeInvokeContract") throw new Error("no es una llamada");
    const { contractAddress, functionName, args } = op.func.invokeContract;
    if (Address.fromScAddress(contractAddress).toString() !== contrato.contractId) throw new Error("otro contrato");
    const a = args.map((x) => scValToNative(x) as unknown);
    if (String(functionName) === "seal") {
      const [organizer, listHash, count, numWinners, round, meta] = a as [string, Uint8Array, number, number, bigint, string];
      if (organizer !== tx.source) throw new Error("no autorizado");
      if (count < 2) throw new NoDelContrato(3);
      if (numWinners < 1 || numWinners > count || numWinners > 32) throw new NoDelContrato(4);
      if (new TextEncoder().encode(meta).length > 160) throw new NoDelContrato(9);
      if (roundTime(Number(round)) < hora + MIN_LEAD_SECS) throw new NoDelContrato(5);
      const id = sorteos.length + 1;
      if (aplicar) sorteos.push({ id, organizer, listHash: bytesToHex(listHash), count, numWinners, round: Number(round), sealedAt: hora, ledger: seq, meta });
      return u64(id);
    }
    if (String(functionName) === "draw") {
      const [id, firma] = a as [bigint, Uint8Array];
      const s = sorteoDe(Number(id));
      if (s.draw) throw new NoDelContrato(2);
      if (hora < roundTime(s.round)) throw new NoDelContrato(7);
      const comprimida = firmas.firmas[s.round - firmas.desde] as string;
      if (bytesToHex(decompressG1(comprimida)) !== bytesToHex(firma) || !verifyRound(s.round, comprimida)) throw new NoDelContrato(8);
      if (aplicar) grabar(s, hora);
      return u32(0);
    }
    throw new Error("método no previsto");
  }

  function grabar(s: SorteoFalso, hora: number): void {
    const signature = firmas.firmas[s.round - firmas.desde] as string;
    const semilla = randomnessOf(signature);
    s.draw = { signature, randomness: bytesToHex(semilla), winners: select(semilla, hexToBytes(s.listHash), s.count, s.numWinners), drawnAt: hora };
  }

  const entradaDe = (hash: string): Entrada | undefined => entradas.get(hash) ?? [...entradas.values()].find((e) => e.hashDeAfuera === hash);

  /** Cierra lo que ya tenía que cerrar. */
  function alDia(): void {
    for (const e of entradas.values()) {
      if (e.estado || e.ledger > ledger()) continue;
      try {
        if (cierreDe(e.ledger) > Number(e.tx.timeBounds?.maxTime ?? 0)) throw new Error("venció");
        e.valor = llamar(e.tx, cierreDe(e.ledger), e.ledger, true);
        e.estado = "SUCCESS";
      } catch {
        e.estado = "FAILED";
      }
      cuentas.set(e.tx.source, BigInt(e.tx.sequence));
    }
  }

  const guardado = (key: xdr.ScVal, val: xdr.ScVal): string =>
    xdr.LedgerEntryData.contractData(
      new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: new Address(contrato.contractId).toScAddress(), key, durability: xdr.ContractDataDurability.persistent, val }),
    ).toXdr("base64");

  function leer(k: string): string | null {
    const clave = xdr.LedgerKey.fromXdr(k, "base64");
    if (clave.type === "account") {
      const direccion = Address.account(clave.account.accountId.value.toBytes?.() ?? (clave.account.accountId.value as unknown as Uint8Array)).toString();
      const seq = cuentas.get(direccion);
      if (seq === undefined) return null;
      return xdr.LedgerEntryData.account(
        new xdr.AccountEntry({
          accountId: clave.account.accountId,
          // Lo que la red pide dejar quieto, y nada más.
          balance: 10_000_000n + (sinSaldo.get(direccion) ?? 100_000_000_000n),
          seqNum: seq,
          numSubEntries: 0,
          inflationDest: null,
          flags: 0,
          homeDomain: "",
          thresholds: new Uint8Array([1, 0, 0, 0]),
          signers: [],
          ext: xdr.AccountEntryExt.v0(),
        }),
      ).toXdr("base64");
    }
    if (clave.type !== "contractData") return null;
    const { key } = clave.contractData;
    if (key.type === "scvLedgerKeyContractInstance") {
      return guardado(
        key,
        xdr.ScVal.scvContractInstance(
          new xdr.ScContractInstance({
            executable: xdr.ContractExecutable.contractExecutableWasm(hexToBytes(contrato.wasmSha256)),
            storage: [new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([sym("NextId")]), val: u64(sorteos.length + 1) })],
          }),
        ),
      );
    }
    const [variante, numero] = scValToNative(key) as [string, bigint];
    const s = sorteos[Number(numero) - 1];
    if (!s) return null;
    if (variante === "Raffle") {
      return guardado(
        key,
        mapa({
          id: u64(s.id),
          organizer: new Address(s.organizer).toScVal(),
          list_hash: bytes(s.listHash),
          count: u32(s.count),
          num_winners: u32(s.numWinners),
          round: u64(s.round),
          sealed_at: u64(s.sealedAt),
          sealed_ledger: u32(s.ledger),
          meta: xdr.ScVal.scvString(s.meta),
          status: xdr.ScVal.scvVec([sym(s.draw ? "Drawn" : "Sealed")]),
        }),
      );
    }
    if (!s.draw) return null;
    return guardado(
      key,
      mapa({
        raffle_id: u64(s.id),
        round: u64(s.round),
        signature: bytes(s.draw.signature),
        randomness: bytes(s.draw.randomness),
        winners: xdr.ScVal.scvVec(s.draw.winners.map(u32)),
        drawn_at: u64(s.draw.drawnAt),
        drawn_ledger: u32(1),
      }),
    );
  }

  const abrir = (sobre: string): Transaction => TransactionBuilder.fromXDR(sobre, passphrase) as Transaction;
  const firmo = (tx: Transaction | FeeBumpTransaction, quien: string): boolean => tx.signatures.some((f) => Keypair.fromPublicKey(quien).verify(tx.hash(), f.signature.value as unknown as Uint8Array));
  const metodoDe = (tx: Transaction): string => {
    const op = tx.operations[0];
    return op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract" ? String(op.func.invokeContract.functionName) : "";
  };

  const metodos: Record<string, (p: { keys?: string[]; transaction?: string; hash?: string; startLedger?: number; pagination?: { limit?: number; cursor?: string } }) => unknown> = {
    getNetwork: () => ({ friendbotUrl: "https://friendbot.example.org/", passphrase, protocolVersion: 30 }),
    getLatestLedger: () => ({ id: "x", protocolVersion: 30, sequence: ledger(), closeTime: String(cierreDe(ledger())) }),
    getLedgerEntries: ({ keys = [] }) => ({
      latestLedger: ledger(),
      entries: keys.flatMap((key) => {
        const x = leer(key);
        return x ? [{ key, xdr: x }] : [];
      }),
    }),
    simulateTransaction: ({ transaction = "" }) => {
      try {
        const valor = llamar(abrir(transaction), cierreDe(ledger()), ledger(), false);
        return { id: "1", latestLedger: ledger(), minResourceFee: "1000", transactionData: new SorobanDataBuilder().setResourceFee(1000).build().toXdr("base64"), results: [{ auth: [], xdr: valor.toXdr("base64") }], events: [] };
      } catch (e) {
        return { id: "1", latestLedger: ledger(), error: (e as Error).message };
      }
    },
    sendTransaction: ({ transaction = "" }) => {
      const sobre: Transaction | FeeBumpTransaction = TransactionBuilder.fromXDR(transaction, passphrase);
      const tx = sobre instanceof FeeBumpTransaction ? sobre.innerTransaction : sobre;
      const paga = sobre instanceof FeeBumpTransaction ? sobre.feeSource : tx.source;
      const hash = bytesToHex(tx.hash());
      const no = (result: xdr.TransactionResultResult) => ({ status: "ERROR", hash, errorResultXdr: rechazoDeLaRed(result) });
      const noDeAdentro = (motivo: "txTooLate" | "txBadSeq" | "txBadAuth") => no(sobre instanceof FeeBumpTransaction ? rechazoDeAdentro(xdr.InnerTransactionResultResult[motivo]()) : xdr.TransactionResultResult[motivo]());
      const antes = entradas.get(hash);
      // El mismo sobre: la tiene en espera, o ya la aplicó y no la vuelve a tomar.
      if (antes?.hashDeAfuera === bytesToHex(sobre.hash())) return { status: antes.estado ? "TRY_AGAIN_LATER" : "DUPLICATE", hash };
      // La misma sin envolver, mientras espera envuelta: ya la tiene.
      if (antes && !antes.estado && !(sobre instanceof FeeBumpTransaction)) return { status: "DUPLICATE", hash };
      // Otro sobre para la misma, mientras la primera espera: solo la reemplaza uno que pague diez veces más.
      if (antes && !antes.estado) return no(xdr.TransactionResultResult.txInsufficientFee());
      // Como la red: si está envuelta, primero la firma y el saldo de quien paga. De la de adentro, la hora, el número de orden y la firma.
      const sinPagar = (): boolean => (sinSaldo.get(paga) ?? BigInt(sobre.fee)) < BigInt(sobre.fee);
      if (sobre instanceof FeeBumpTransaction) {
        if (!cuentas.has(paga)) return no(xdr.TransactionResultResult.txNoAccount());
        if (!firmo(sobre, paga)) return no(xdr.TransactionResultResult.txBadAuth());
        if (sinPagar()) return no(xdr.TransactionResultResult.txInsufficientBalance());
      }
      if (Number(tx.timeBounds?.maxTime ?? 0) < cierreDe(ledger()) + CIERRE_CADA_S) return noDeAdentro("txTooLate");
      if (antes) return noDeAdentro("txBadSeq");
      if (!firmo(tx, tx.source)) return noDeAdentro("txBadAuth");
      if (sinPagar()) return no(xdr.TransactionResultResult.txInsufficientBalance());
      // La red tiene en espera una sola transacción por cuenta: la segunda no entra hasta que cierre la primera. Envuelta contesta otra cosa,
      // que querría reemplazarla: así lo hizo la de prueba.
      if ([...entradas.values()].some((e) => !e.estado && e.tx.source === tx.source)) return sobre instanceof FeeBumpTransaction ? no(xdr.TransactionResultResult.txInsufficientFee()) : { status: "TRY_AGAIN_LATER", hash };
      if (cuentas.get(tx.source) !== BigInt(tx.sequence) - 1n) return noDeAdentro("txBadSeq");
      entradas.set(hash, { hash, hashDeAfuera: bytesToHex(sobre.hash()), tx, paga, xdr: transaction, ledger: ledger() + 1 });
      return { status: "PENDING", hash };
    },
    getTransaction: ({ hash = "" }) => {
      const e = entradaDe(hash);
      const desde = Math.max(inicio, Math.floor(ahora()) - GUARDA_S);
      const base = { latestLedger: ledger(), latestLedgerCloseTime: String(cierreDe(ledger())), oldestLedgerCloseTime: String(desde) };
      if (!e?.estado || cierreDe(e.ledger) < desde) return { ...base, status: "NOT_FOUND" };
      return {
        ...base,
        status: e.estado,
        envelopeXdr: e.xdr,
        ...(e.valor
          ? {
              resultMetaXdr: xdr.TransactionMeta.v4(
                new xdr.TransactionMetaV4({
                  ext: xdr.ExtensionPoint.v0(),
                  txChangesBefore: [],
                  operations: [],
                  txChangesAfter: [],
                  sorobanMeta: new xdr.SorobanTransactionMetaV2({ ext: xdr.SorobanTransactionMetaExt.v0(), returnValue: e.valor }),
                  events: [],
                  diagnosticEvents: [],
                }),
              ).toXdr("base64"),
            }
          : {}),
      };
    },
    // Del más viejo al más nuevo, y el cursor sigue desde el último que se dio.
    getEvents: ({ startLedger = 0, pagination: { limit = 100, cursor = String(sorteos.filter((s) => s.ledger < startLedger).length) } = {} }) => ({
      latestLedger: ledger(),
      cursor: String(Math.min(sorteos.length, Number(cursor) + limit)),
      // Con el bloque de inicio mira 10.000 y nada más, sin contar el del final.
      events: sorteos.slice(Number(cursor), Number(cursor) + limit).filter((s) => !startLedger || s.ledger < startLedger + 10_000).map((s) => ({
        type: "contract",
        ledger: s.ledger,
        ledgerClosedAt: new Date(s.sealedAt * 1000).toISOString(),
        contractId: contrato.contractId,
        txHash: "0".repeat(64),
        topic: [sym("sealed"), u64(s.id)].map((t) => t.toXdr("base64")),
        value: mapa({ list_hash: bytes(s.listHash), count: u32(s.count) }).toXdr("base64"),
      })),
    }),
  };

  function contestar(url: URL, cuerpo: string): { status: number; json: unknown } {
    alDia();
    if (url.host === "friendbot.example.org") {
      cuentas.set(url.searchParams.get("addr") ?? "", 100n);
      sinSaldo.delete(url.searchParams.get("addr") ?? "");
      return { status: 200, json: { successful: true } };
    }
    if (url.host.endsWith("drand.sh") || url.host === "drand.cloudflare.com") {
      const round = Number(url.pathname.split("/").at(-1));
      const signature = firmas.firmas[round - firmas.desde];
      if (!signature || ahora() < roundTime(round) + red.demoraDelFaro) return { status: 404, json: {} };
      return { status: 200, json: { round, signature } };
    }
    if (url.host.startsWith("horizon") && url.pathname.startsWith("/accounts/")) {
      if (!cuentas.has(url.pathname.split("/").at(-1) ?? "")) return { status: 404, json: { status: 404 } };
      return { status: 200, json: { balances: [{ asset_type: "native", balance: "10000.0000000" }] } };
    }
    if (url.host.startsWith("horizon")) {
      const pedido = url.pathname.split("/").at(-1) ?? "";
      const e = entradaDe(pedido);
      if (!e?.estado) return { status: 404, json: { status: 404 } };
      return {
        status: 200,
        json: {
          hash: pedido,
          successful: e.estado === "SUCCESS",
          ledger: e.ledger,
          created_at: new Date(cierreDe(e.ledger) * 1000).toISOString().replace(".000Z", "Z"),
          source_account: e.tx.source,
          fee_charged: "1000",
          operation_count: 1,
          envelope_xdr: e.xdr,
        },
      };
    }
    const { method, params } = JSON.parse(cuerpo) as { method: string; params: { keys?: string[] } };
    const hacer = metodos[method];
    if (!hacer) throw new Error(`red de mentira: método no previsto ${method}`);
    return { status: 200, json: { jsonrpc: "2.0", id: 1, result: hacer(params) } };
  }

  const red: RedDeMentira = {
    sorteos,
    pedidos: [],
    demoraDelFaro: 0,
    antes: () => undefined,
    contesta: () => undefined,
    despues: () => undefined,
    clock: {
      now: () => ms,
      sleep: async (cuanto, signal) => {
        throwIfCancelled(signal);
        ms += cuanto;
        // Un turno de verdad, para que lo que corre a la vez también avance.
        await new Promise((r) => setTimeout(r, 0));
        throwIfCancelled(signal);
      },
    },
    fetch: (async (entrada: unknown, init?: { body?: unknown }) => {
      const url = new URL(String(entrada));
      const cuerpo = typeof init?.body === "string" ? init.body : "";
      const metodo = cuerpo ? (JSON.parse(cuerpo) as { method: string }).method : "GET";
      const p: Pedido = { url: url.toString(), metodo, cuerpo };
      red.pedidos.push(p);
      const estado = red.antes(p);
      if (typeof estado === "number") return new Response("{}", { status: estado });
      const otra = red.contesta(p);
      if (otra !== undefined) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: otra }), { status: 200 });
      const { status, json } = contestar(url, cuerpo);
      red.despues(p);
      return new Response(JSON.stringify(json), { status });
    }) as unknown as typeof fetch,
    sellarAfuera: ({ listHash, count, numWinners, meta }) => {
      const id = sorteos.length + 1;
      sorteos.push({ id, organizer: Keypair.random().publicKey(), listHash, count, numWinners, meta, round: firmas.desde + 30, sealedAt: Math.floor(ahora()), ledger: ledger() });
      return id;
    },
    grabarAfuera: (id) => grabar(sorteoDe(id), Math.floor(ahora())),
    cuentaSinSaldo: (direccion, libre = 0n) => {
      cuentas.set(direccion, 100n);
      sinSaldo.set(direccion, libre);
    },
    entraron: () => [...entradas.values()].filter((e) => e.estado === "SUCCESS").map(({ hash, tx, paga }) => ({ hash, de: tx.source, paga, metodo: metodoDe(tx) })),
  };
  return red;
}

