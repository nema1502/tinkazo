import { Account, Address, BASE_FEE, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { enviarYConfirmar, type Desenlace, type RespuestaConsulta, type RespuestaEnvio } from "../../../src/stellar/envio";
import { contratosOficiales, type ContratoOficial } from "../../../src/stellar/oficiales";
import { leerRegistros } from "../../../src/stellar/registro";
import type { Registro } from "../../../src/protocol/verificacion";
import type { Clock } from "./clock";
import { Late, inTime } from "./deadline";
import { TinkazoError, cancelled, isTinkazoError, throwIfCancelled } from "./errors";
import type { Network, Signer } from "./types";

/**
 * Lo que habla con Stellar: leer, simular, firmar con quien firma y mandar hasta saber cómo terminó.
 *
 * Mandar y confirmar es `src/stellar/envio.ts`, el mismo de la página: ningún reintento puede dejar dos sellos de la misma lista.
 */

const REQUEST_MS = 15_000;
const TRIES = 3;

type Json = Record<string, unknown>;

export const officialContract = (network: Network): ContratoOficial => {
  const c = contratosOficiales(network).find((x) => x.vigente);
  if (!c) throw new TinkazoError("network-not-ready", `There is no Tinkazo contract on ${network}.`, 'Use network: "testnet".');
  return c;
};

/** Lo que devuelve una llamada al contrato que la red no aceptó. */
export class ContractRefusal extends Error {
  constructor(readonly number: number | null, message: string) {
    super(message);
    this.name = "ContractRefusal";
  }
}

const refusalOf = (error: string): ContractRefusal => {
  const m = /Error\(Contract, #(\d+)\)/.exec(error);
  return new ContractRefusal(m ? Number(m[1]) : null, error.split("\n")[0] ?? "refused");
};

export interface Sent {
  readonly outcome: Desenlace;
  readonly hash: string;
  /** Venció esperando la firma, sin haber mandado nada. Sin esto, si venció, fue la red la que no la tomó. */
  readonly late?: true;
}

/** Lo que dijo una billetera, para dejarlo como causa: algunas contestan un texto y otras un objeto con su mensaje. */
export const saidByWallet = (error: unknown): unknown => (typeof error === "string" ? new Error(error) : error);

const notSigned = (cause: unknown): TinkazoError =>
  new TinkazoError("signer-failed", "The signer did not sign.", "If it is a wallet, the person has to approve it there. Nothing was sent, so it can be asked for again.", { reason: "not-signed" }, cause);

export const noAccountYet = (): TinkazoError =>
  new TinkazoError(
    "account-not-ready",
    "The account that signs does not exist on this network yet.",
    "Give it test money at https://lab.stellar.org/account/fund and connect again. Or connect without a signer, and one is created.",
  );

export class Chain {
  readonly contract: ContratoOficial;
  readonly fetchFn: typeof fetch;
  private skewMs = 0;

  constructor(
    readonly network: Network,
    fetchFn: typeof fetch,
    readonly clock: Clock,
  ) {
    // El `fetch` de un navegador o de un Worker no anda si se lo llama como si fuera de otro objeto.
    this.fetchFn = (...a) => fetchFn(...a);
    this.contract = officialContract(network);
  }

  /** Segundos, por el reloj de la red cuando el de la máquina anda corrido. */
  now(): number {
    return Math.floor((this.clock.now() + this.skewMs) / 1000);
  }

  /** Un pedido, con su respuesta entera: el plazo y la cancelación valen hasta la última letra. */
  private once(url: string, init: RequestInit, signal: AbortSignal | undefined): Promise<{ status: number; body: unknown }> {
    return inTime(REQUEST_MS, signal, async (limit) => {
      const res = await this.fetchFn(url, { ...init, signal: limit });
      if (res.status === 408 || res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, body: (await res.json()) as unknown };
    });
  }

  /** Un pedido que se vuelve a hacer si la red falla o está llena. Lo que se contestó bien no se repite. */
  async request(url: string, init: RequestInit, signal?: AbortSignal, tries = TRIES): Promise<{ status: number; body: unknown }> {
    let last: unknown = null;
    for (let i = 0; i < tries; i++) {
      throwIfCancelled(signal);
      if (i) await this.clock.sleep(800 * i, signal);
      try {
        return await this.once(url, init, signal);
      } catch (e) {
        if (signal?.aborted) throw cancelled();
        last = e;
      }
    }
    throw networkDown(last);
  }

  async rpc(method: string, params: unknown, signal?: AbortSignal, tries = TRIES): Promise<Json> {
    const { body } = await this.request(
      this.contract.rpcUrl,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) },
      signal,
      tries,
    );
    const b = (body ?? {}) as { result?: Json; error?: { message?: string } };
    if (b.error || !b.result) throw networkDown(new Error(b.error?.message ?? "the network gave no answer"));
    return b.result;
  }

  /** Mira la hora de la red. Si la de la máquina está a más de 20 segundos, se usa la de la red. */
  async syncClock(signal?: AbortSignal): Promise<void> {
    const r = await this.rpc("getLatestLedger", {}, signal);
    const close = Number(r.closeTime);
    if (!Number.isFinite(close) || close <= 0) return;
    const here = this.clock.now() / 1000;
    // Un bloque cierra cada unos cinco segundos: el último puede ser de hace un rato, nunca de más adelante.
    this.skewMs = here - close > 20 || close - here > 3 ? (close + 4 - here) * 1000 : 0;
  }

  async records(ids: readonly string[]): Promise<Map<string, Registro>> {
    try {
      return await leerRegistros(this.contract, ids, this.fetchFn);
    } catch (e) {
      throw networkDown(e);
    }
  }

  async record(id: string): Promise<Registro> {
    const r = (await this.records([id])).get(id);
    if (!r) throw networkDown(new Error("no answer"));
    return r;
  }

  /** La secuencia de una cuenta, o null si la red no la conoce. */
  async sequence(address: string, signal?: AbortSignal): Promise<string | null> {
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() })).toXdr("base64");
    const r = await this.rpc("getLedgerEntries", { keys: [key] }, signal);
    const first = (Array.isArray(r.entries) ? r.entries[0] : undefined) as { xdr?: string } | undefined;
    if (!first?.xdr) return null;
    const data = xdr.LedgerEntryData.fromXdr(first.xdr, "base64");
    return data.type === "account" ? String(data.account.seqNum) : null;
  }

  /** Le pide saldo de prueba al grifo de la red, y espera a que la cuenta se vea. */
  async fund(address: string, signal?: AbortSignal): Promise<void> {
    const net = await this.rpc("getNetwork", {}, signal);
    const faucet = typeof net.friendbotUrl === "string" ? net.friendbotUrl : null;
    if (!faucet) throw new TinkazoError("account-not-ready", "This network does not give out test money.", "Pass a signer whose account already exists.");
    const url = new URL(faucet);
    url.searchParams.set("addr", address);
    await this.request(url.toString(), { method: "GET" }, signal);
    for (let i = 0; i < 20; i++) {
      if (await this.sequence(address, signal)) return;
      await this.clock.sleep(1_000, signal);
    }
    throw new TinkazoError("account-not-ready", "The test account did not show up.", "Try again in a minute: the faucet of the test network is busy.");
  }

  /**
   * Arma, simula, hace firmar y manda. Lanza `ContractRefusal` si el contrato dice que no antes de mandar nada. Si la firma no llega
   * mientras la transacción vale, contesta que venció, sin haber mandado nada: quien firma puede haber cerrado la ventana.
   */
  async invoke(op: {
    method: string;
    args: xdr.ScVal[];
    signer: Signer;
    address: string;
    /** Hasta cuándo vale la transacción, en segundos. */
    until: number;
    signal?: AbortSignal | undefined;
    /** Se llama con el hash justo antes de mandar: desde ahí ya puede entrar. */
    onSending?: (hash: string) => void;
  }): Promise<Sent> {
    const { signal, address } = op;
    const passphrase = this.contract.passphrase;
    const sequence = await this.sequence(address, signal);
    if (sequence === null) throw noAccountYet();
    const draft = new TransactionBuilder(new Account(address, sequence), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: passphrase })
      .addOperation(new Contract(this.contract.contractId).call(op.method, ...op.args))
      .setTimebounds(0, op.until)
      .build();
    const sim = (await this.rpc("simulateTransaction", { transaction: draft.toXDR() }, signal)) as unknown as rpc.Api.RawSimulateTransactionResponse;
    if (sim.error) throw refusalOf(sim.error);
    if (sim.restorePreamble) throw new ContractRefusal(null, "the contract has to be restored first");
    const tx = rpc.assembleTransaction(draft, sim).build();
    const hash = hex(tx.hash());

    const expired: Sent = { outcome: { estado: "vencida" }, hash, late: true };
    let said: Awaited<ReturnType<Signer["signTransaction"]>> | null | undefined;
    try {
      said = await inTime(Math.max(0, op.until - this.now()) * 1_000, signal, async () => op.signer.signTransaction(tx.toXDR(), { networkPassphrase: passphrase, address }));
    } catch (e) {
      throwIfCancelled(signal);
      if (e instanceof Late) return expired;
      throw isTinkazoError(e) ? e : notSigned(e);
    }
    throwIfCancelled(signal);
    // Una billetera que recibió un no lo puede contestar en vez de lanzarlo: sin transacción y con su error (SEP-43).
    const signed = typeof said === "string" ? said : said?.signedTxXdr;
    const refused = typeof said === "string" ? undefined : said?.error;
    if (refused || !signed) throw notSigned(saidByWallet(refused));
    try {
      // Lo que vuelve firmado tiene que ser lo que se pidió firmar: el hash no depende de las firmas.
      const back = TransactionBuilder.fromXDR(signed, passphrase);
      if (hex(back.hash()) !== hash || !back.signatures.length) throw new Error("not the same transaction");
    } catch (e) {
      throw new TinkazoError("signer-failed", "The signer did not return the transaction signed.", "Check that it signs exactly the transaction it was given, for this network. Nothing was sent.", { reason: "other-transaction" }, e);
    }
    if (this.now() >= op.until) return expired;
    op.onSending?.(hash);

    const outcome = await enviarYConfirmar({
      venceEn: op.until,
      enviar: async (): Promise<RespuestaEnvio> => {
        const r = await this.rpc("sendTransaction", { transaction: signed }, signal, 1);
        const status = String(r.status);
        return { status, ...(status === "ERROR" ? { codigo: codeOf(r.errorResultXdr) } : {}) };
      },
      consultar: async (): Promise<RespuestaConsulta> => {
        const r = await this.rpc("getTransaction", { hash }, signal, 1);
        return { status: String(r.status), cierre: Number(r.latestLedgerCloseTime), ...(r.status === "SUCCESS" ? { valor: returnValue(r.resultMetaXdr) } : {}) };
      },
      ahora: () => this.clock.now(),
      dormir: (ms) => this.clock.sleep(ms, signal),
    });
    return { outcome, hash };
  }

  /** Una transacción que ya se mandó: si entró, qué devolvió. `since` es desde cuándo se acuerda la red: de una más vieja no sabe nada. */
  async transaction(hash: string, signal?: AbortSignal): Promise<{ status: string; since?: Date; value?: unknown }> {
    const r = await this.rpc("getTransaction", { hash }, signal);
    const oldest = Number(r.oldestLedgerCloseTime);
    return { status: String(r.status), ...(oldest > 0 ? { since: new Date(oldest * 1000) } : {}), ...(r.status === "SUCCESS" ? { value: returnValue(r.resultMetaXdr) } : {}) };
  }
}

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export const networkDown = (cause: unknown): TinkazoError =>
  isTinkazoError(cause)
    ? cause
    : new TinkazoError("network-down", "The network could not be reached.", "Check the connection and try again. If a list was already sealed, it stays sealed: use resume().", {}, cause);

/** El código del rechazo ("txBadSeq"), o el estado a secas si no se puede leer. */
function codeOf(resultXdr: unknown): string {
  try {
    return typeof resultXdr === "string" ? String(xdr.TransactionResult.fromXdr(resultXdr, "base64").result.type) : "ERROR";
  } catch {
    return "ERROR";
  }
}

/** Lo que devolvió el contrato, de lo que la red guardó de la transacción. */
function returnValue(metaXdr: unknown): unknown {
  if (typeof metaXdr !== "string") return undefined;
  const meta = xdr.TransactionMeta.fromXdr(metaXdr, "base64");
  if (meta.type !== "v3" && meta.type !== "v4") return undefined;
  const v = meta.value.sorobanMeta?.returnValue;
  return v ? (scValToNative(v) as unknown) : undefined;
}

export const arg = {
  address: (a: string): xdr.ScVal => new Address(a).toScVal(),
  bytes: (b: Uint8Array): xdr.ScVal => nativeToScVal(b, { type: "bytes" }),
  u32: (n: number): xdr.ScVal => nativeToScVal(n, { type: "u32" }),
  u64: (n: number | string): xdr.ScVal => nativeToScVal(BigInt(n), { type: "u64" }),
  text: (s: string): xdr.ScVal => nativeToScVal(s, { type: "string" }),
};

export const explorerTransaction = (network: Network, hash: string): string =>
  `https://stellar.expert/explorer/${network === "mainnet" ? "public" : "testnet"}/tx/${hash}`;
