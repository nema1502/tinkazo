import { Account, Address, BASE_FEE, Contract, FeeBumpTransaction, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { enviarYConfirmar, type Desenlace, type RespuestaConsulta, type RespuestaEnvio } from "../../../src/stellar/envio";
import { contratosOficiales, passphraseDe, type ContratoOficial } from "../../../src/stellar/oficiales";
import { leerRegistros } from "../../../src/stellar/registro";
import type { Registro } from "../../../src/protocol/verificacion";
import type { Clock } from "./clock";
import { Late, inTime } from "./deadline";
import { TinkazoError, cancelled, isTinkazoError, throwIfCancelled } from "./errors";
import { signsAtOnce } from "./signers";
import type { Network, Signer } from "./types";

/**
 * Lo que habla con Stellar: leer, simular, firmar con quien firma y mandar hasta saber cómo terminó.
 *
 * Mandar y confirmar es `src/stellar/envio.ts`, el mismo de la página: ningún reintento puede dejar dos sellos de la misma lista.
 */

const REQUEST_MS = 15_000;
const TRIES = 3;
/** Lo más que se ofrece por operación para entrar en un bloque, sin contar lo que cuesta el contrato. Se paga lo que haga falta. */
export const BID = String(Number(BASE_FEE) * 100);
/** Un bloque cierra cada unos cinco segundos. */
export const A_BLOCK_MS = 6_000;
/** Lo que la red pide dejar quieto en una cuenta por cada cosa que tiene anotada, en stroops: medio XLM, y dos por la cuenta misma. */
const RESERVE = 5_000_000n;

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

/** Quién firma, con la cuenta que dijo que es. */
export interface Signing {
  readonly signer: Signer;
  readonly address: string;
}

export interface Sent {
  readonly outcome: Desenlace;
  /**
   * El de la transacción que firmó la cuenta que la manda, también si otra la envolvió para pagarle la comisión. El sobre de afuera lo
   * puede armar de nuevo cualquiera que tenga la de adentro, así que por el suyo no se sabe si entró. La red y el historial la
   * encuentran por este.
   */
  readonly hash: string;
  /** De quién era la firma que no llegó a tiempo, si venció por eso. Sin esto, si venció, fue la red la que no la tomó. */
  readonly late?: Who;
  /** Quien firma o quien paga recibió la transacción y no la devolvió bien. `outcome` dice lo que se pudo saber de ella. */
  readonly failed?: TinkazoError;
}

/** Lo que dijo una billetera, para dejarlo como causa: algunas contestan un texto y otras un objeto con su mensaje. */
export const saidByWallet = (error: unknown): unknown => (typeof error === "string" ? new Error(error) : error);

type Who = "signer" | "feePayer";

/** Lo que se espera para saber si uno de afuera la mandó, después de que falló: hasta que venza si falta poco, y si no un par de bloques. */
const ALMOST_OVER_S = 20;
const A_FEW_BLOCKS_MS = 10_000;

const notSigned = (cause: unknown, who: Who): TinkazoError =>
  who === "signer"
    ? new TinkazoError("signer-failed", "The signer did not sign.", "If it is a wallet, the person has to approve it there.", { reason: "not-signed" }, cause)
    : new TinkazoError("signer-failed", "The account that pays the fee did not sign.", "See why feePayer did not sign.", { reason: "not-signed", who }, cause);

const otherTransaction = (cause: unknown, who: Who): TinkazoError =>
  who === "signer"
    ? new TinkazoError("signer-failed", "The signer did not return the transaction signed.", "Check that it signs exactly the transaction it was given, for this network, and gives it back without sending it.", { reason: "other-transaction" }, cause)
    : new TinkazoError("signer-failed", "The account that pays the fee did not return the transaction signed.", "Check that feePayer signs exactly the transaction it was given, for this network, and gives it back without sending it.", { reason: "other-transaction", who }, cause);

/** La billetera estaba en la otra red de Stellar: la firma vale allá y acá no. Pedirla otra vez sin cambiar eso da lo mismo. */
const otherNetwork = (here: Network, who: Who): TinkazoError =>
  new TinkazoError(
    "signer-failed",
    `${who === "signer" ? "The signer" : "The account that pays the fee"} signed for another network.`,
    `Switch ${who === "signer" ? "the wallet or the key service" : "feePayer"} to the ${here === "mainnet" ? "main" : "test"} network of Stellar.`,
    { reason: "wrong-network", ...(who === "signer" ? {} : { who }) },
  );

export const noBalance = (feePayer: boolean): TinkazoError =>
  new TinkazoError(
    "seal-rejected",
    "The account that pays the network fee does not have enough balance.",
    feePayer ? "Give feePayer balance." : "Give it balance, or connect with feePayer, another account that pays.",
    { reason: "txInsufficientBalance" },
  );

/**
 * La red no reconoció la firma, y ninguna es de la cuenta que se conectó: la persona cambió de cuenta en su billetera. Hasta que vuelva a
 * la otra, reintentar da lo mismo.
 */
const otherAccount = (address: string, who: Who): TinkazoError =>
  new TinkazoError(
    "signer-failed",
    `${who === "signer" ? "The signer" : "The account that pays the fee"} signed with another account.`,
    `${who === "signer" ? "Switch the wallet or the key service back" : "Switch feePayer back"} to ${address}, or connect again with the other one.`,
    { reason: "other-account", ...(who === "signer" ? {} : { who }) },
  );

const signaturesOf = (tx: Transaction | FeeBumpTransaction, address: string): Transaction["signatures"] => {
  const hint = hex(Keypair.fromPublicKey(address).signatureHint());
  return tx.signatures.filter((s) => hex(s.hint.value) === hint);
};

/**
 * Si las firmas que dicen ser de esa cuenta no valen para esta transacción. Una cuenta puede firmar con otras llaves: de esas no se dice
 * nada, las mira la red.
 */
const badlySigned = (tx: Transaction | FeeBumpTransaction, address: string): boolean => {
  const key = Keypair.fromPublicKey(address);
  const own = signaturesOf(tx, address);
  return own.length > 0 && !own.some((s) => key.verify(tx.hash(), s.signature));
};

/**
 * Si la persona dijo que no en su billetera: ahí no se mandó nada, y no hay por qué hacerla esperar. El número es el de la norma
 * (SEP-43). Las que no lo usan lo escriben.
 */
const saidNo = ({ cause }: TinkazoError): boolean => {
  const { code, message } = (saidByWallet(cause) ?? {}) as { code?: unknown; message?: unknown };
  return code === -4 || (typeof message === "string" && /\buser\b/i.test(message) && /reject|declin|denied|cancel/i.test(message));
};

export const noAccountYet = (who: Who = "signer"): TinkazoError =>
  who === "signer"
    ? new TinkazoError(
        "account-not-ready",
        "The account that signs does not exist on this network yet.",
        "Give it test money at https://lab.stellar.org/account/fund and connect again. Or connect without a signer, and one is created.",
      )
    : new TinkazoError("account-not-ready", "The account that pays the fee does not exist on this network yet.", "Give feePayer test money at https://lab.stellar.org/account/fund and connect again.", { who });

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

  /** La secuencia de una cuenta y lo que puede gastar, en stroops, o null si la red no la conoce. */
  async account(address: string, signal?: AbortSignal): Promise<{ sequence: string; free: bigint } | null> {
    const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() })).toXdr("base64");
    const r = await this.rpc("getLedgerEntries", { keys: [key] }, signal);
    const first = (Array.isArray(r.entries) ? r.entries[0] : undefined) as { xdr?: string } | undefined;
    if (!first?.xdr) return null;
    const data = xdr.LedgerEntryData.fromXdr(first.xdr, "base64");
    if (data.type !== "account") return null;
    const { balance, numSubEntries, seqNum, ext } = data.account;
    const v1 = ext.type === "v1" ? ext.v1 : undefined;
    const v2 = v1?.ext.type === "v2" ? v1.ext.v2 : undefined;
    const held = BigInt(2 + numSubEntries + (v2 ? v2.numSponsoring - v2.numSponsored : 0)) * RESERVE;
    return { sequence: String(seqNum), free: balance - held - (v1?.liabilities.selling ?? 0n) };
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
      if (await this.account(address, signal)) return;
      await this.clock.sleep(1_000, signal);
    }
    throw new TinkazoError("account-not-ready", "The test account did not show up.", "Try again in a minute: the faucet of the test network is busy.");
  }

  /**
   * Arma, simula, hace firmar y manda. Lanza `ContractRefusal` si el contrato dice que no antes de mandar nada. Si la firma no llega
   * mientras la transacción vale, contesta que venció, sin haberla mandado: quien firma puede haber cerrado la ventana.
   *
   * La comisión la paga quien firma, salvo que la billetera devuelva la transacción ya envuelta en otra que la paga, o que haya
   * `feePayer`. Quien paga no toca lo que se firmó: solo lo envuelve.
   *
   * Quien paga recibe una transacción firmada, que ya se puede mandar, y hay servicios que la mandan en vez de devolverla. También hay
   * firmantes de afuera así. Que no la hayamos mandado desde acá no prueba entonces que no entró: con `onlyOnce` se le pregunta a la red.
   */
  async invoke(op: {
    method: string;
    args: xdr.ScVal[];
    signer: Signer;
    address: string;
    feePayer?: Signing | undefined;
    /** Hasta cuándo vale la transacción, en segundos. */
    until: number;
    signal?: AbortSignal | undefined;
    /** Se llama con el hash justo antes de mandar: desde ahí ya puede entrar. */
    onSending?: (hash: string) => void;
    /** Un sello no puede quedar dos veces: si una firma no llega bien, no se contesta sin averiguar si la transacción entró igual. */
    onlyOnce?: boolean;
    /** Se llama mientras se espera a saber si entró, con lo más que puede faltar, en segundos. */
    onWaiting?: ((secondsLeft: number) => void) | undefined;
    /** Se llama con el hash cuando otro tiene la transacción y puede haberla mandado: desde ahí ya no se sabe que no entró. */
    onHanded?: (hash: string) => void;
  }): Promise<Sent> {
    const { signal, address } = op;
    const passphrase = this.contract.passphrase;
    const account = await this.account(address, signal);
    if (!account) throw noAccountYet();
    const draft = new TransactionBuilder(new Account(address, account.sequence), { fee: BID, networkPassphrase: passphrase })
      .addOperation(new Contract(this.contract.contractId).call(op.method, ...op.args))
      .setTimebounds(0, op.until)
      .build();
    const sim = (await this.rpc("simulateTransaction", { transaction: draft.toXDR() }, signal)) as unknown as rpc.Api.RawSimulateTransactionResponse;
    if (sim.error) throw refusalOf(sim.error);
    if (sim.restorePreamble) throw new ContractRefusal(null, "the contract has to be restored first");
    const tx = rpc.assembleTransaction(draft, sim).build();
    const hash = hex(tx.hash());

    const ask = {
      venceEn: op.until,
      consultar: async (): Promise<RespuestaConsulta> => {
        const r = await this.rpc("getTransaction", { hash }, signal, 1);
        return { status: String(r.status), cierre: Number(r.latestLedgerCloseTime), ...(r.status === "SUCCESS" ? { valor: returnValue(r.resultMetaXdr) } : {}) };
      },
      ahora: () => this.clock.now(),
      dormir: (ms: number) => this.clock.sleep(ms, signal),
      alEsperar: () => op.onWaiting?.(Math.max(0, op.until - this.now())),
    };
    // Una de afuera puede mandar lo que firma, aunque se le pida que no.
    const outsideSigner = !signsAtOnce(op.signer);
    const wrap = (inner: Transaction, payer: Signing): FeeBumpTransaction => TransactionBuilder.buildFeeBumpTransaction(payer.address, BID, inner, passphrase);
    // Que no haya saldo se dice antes de abrirle la billetera a nadie. Una de afuera sola puede traer quien le pague: de esa no se sabe.
    // Quien paga lo de otro paga el sobre de afuera, que cuesta más que la de adentro.
    const cost = BigInt(op.feePayer ? wrap(tx, op.feePayer).fee : tx.fee);
    const short = (free: bigint): boolean => !!op.onlyOnce && free < cost;
    if (op.feePayer || !outsideSigner) {
      const payer = op.feePayer ? await this.account(op.feePayer.address, signal) : account;
      if (!payer) throw noAccountYet("feePayer");
      if (short(payer.free)) return { outcome: { estado: "rechazada", codigo: "txInsufficientBalance" }, hash };
    }
    const others = outsideSigner || (!!op.feePayer && !signsAtOnce(op.feePayer.signer));
    /** Una firma que no volvió bien. `unsent` es que se sabe que nadie la mandó: vale como vencida. */
    const failed = async (e: unknown, unsent = false): Promise<Sent> => {
      if (!op.onlyOnce || signal?.aborted || !isTinkazoError(e)) throw e;
      if (unsent) return { outcome: { estado: "vencida" }, hash, failed: e };
      const outcome = await enviarYConfirmar(op.until - this.now() <= ALMOST_OVER_S ? ask : { ...ask, topeTotalMs: A_FEW_BLOCKS_MS });
      return { outcome, hash, failed: e };
    };
    const expired = async (late: Who): Promise<Sent> => {
      if (!op.onlyOnce) return { outcome: { estado: "vencida" }, hash, late };
      op.onHanded?.(hash);
      const outcome = await enviarYConfirmar(ask);
      return { outcome, hash, ...(outcome.estado === "vencida" ? { late } : {}) };
    };
    if (outsideSigner) op.onHanded?.(hash);
    let back: Transaction | FeeBumpTransaction | undefined;
    try {
      back = await this.signed(tx, "signer", { signer: op.signer, address }, op.until, signal);
    } catch (e) {
      // Con lo que firmó para otra red no se puede mandar nada a esta.
      return failed(e, !outsideSigner || (isTinkazoError(e) && (saidNo(e) || e.details.reason === "wrong-network")));
    }
    if (!back) return expired("signer");
    let last: Who = "signer";
    if (op.feePayer && !(back instanceof FeeBumpTransaction)) {
      last = "feePayer";
      const outer = wrap(back, op.feePayer);
      op.onHanded?.(hash);
      try {
        back = await this.signed(outer, "feePayer", op.feePayer, op.until, signal);
      } catch (e) {
        return failed(e);
      }
      if (!back) return expired("feePayer");
    }
    const signed = back.toXDR();
    if (this.now() >= op.until) return expired(last);
    op.onSending?.(hash);

    const outcome = await enviarYConfirmar({
      ...ask,
      enviar: async (): Promise<RespuestaEnvio> => {
        const r = await this.rpc("sendTransaction", { transaction: signed }, signal, 1);
        const status = String(r.status);
        return { status, ...(status === "ERROR" ? { codigo: codeOf(r.errorResultXdr) } : {}) };
      },
    });
    // La firma de quien sella se mira después de la hora y del número de orden: si llegó hasta ahí, el sello no estaba. Y con esa firma no
    // entra nunca, la mande quien la mande. La de quien paga se mira antes que todo eso, así que ahí no se sabe: tuvo el sello firmado en la
    // mano y lo pudo mandar. Una cuenta puede firmar con otras llaves, y por eso esto se dice recién cuando la red no la reconoció.
    if (outcome.estado === "rechazada" && outcome.codigo === "txBadAuth") {
      const inner = back instanceof FeeBumpTransaction ? back.innerTransaction : back;
      if (!signaturesOf(inner, address).length) return failed(otherAccount(address, "signer"), true);
      if (last === "feePayer" && op.feePayer && !signaturesOf(back, op.feePayer.address).length) return failed(otherAccount(op.feePayer.address, "feePayer"));
    }
    // Si uno de afuera ya la había mandado, a la nuestra la red le dice que no, y el motivo depende del momento: número de orden usado,
    // vencida, comisión baja para reemplazar a la que espera, o sin saldo. Ninguno prueba que el sello no esté. Lo prueba que venza sin aparecer.
    if (op.onlyOnce && others && outcome.estado === "rechazada") {
      // Si ya se veía que no le alcanzaba y volvió sin nadie que la pague, eso es lo que hay que decir, y pronto: hay alguien esperando.
      if (outcome.codigo === "txInsufficientBalance" && !(back instanceof FeeBumpTransaction) && short(account.free)) return failed(noBalance(false));
      const known = await enviarYConfirmar(ask);
      return { outcome: known.estado === "vencida" ? outcome : known, hash };
    }
    return { outcome, hash };
  }

  /** Hace firmar una transacción y comprueba lo que vuelve. Nada si la firma no llegó mientras la transacción valía. */
  private async signed(tx: Transaction | FeeBumpTransaction, who: Who, { signer, address }: Signing, until: number, signal: AbortSignal | undefined): Promise<Transaction | FeeBumpTransaction | undefined> {
    const networkPassphrase = this.contract.passphrase;
    let said: Awaited<ReturnType<Signer["signTransaction"]>> | null | undefined;
    try {
      said = await inTime(Math.max(0, until - this.now()) * 1_000, signal, async () => signer.signTransaction(tx.toXDR(), { networkPassphrase, address }));
    } catch (e) {
      throwIfCancelled(signal);
      if (e instanceof Late) return undefined;
      throw isTinkazoError(e) ? e : notSigned(e, who);
    }
    throwIfCancelled(signal);
    // Una billetera que recibió un no lo puede contestar en vez de lanzarlo: sin transacción y con su error (SEP-43).
    const envelope = typeof said === "string" ? said : said?.signedTxXdr;
    const refused = typeof said === "string" ? undefined : said?.error;
    if (refused || !envelope) throw notSigned(saidByWallet(refused), who);
    try {
      // Lo que vuelve firmado tiene que ser lo que se pidió firmar: el hash no depende de las firmas. Hay billeteras que devuelven la
      // transacción envuelta en otra que paga la comisión: ahí la que se pidió es la de adentro, y tienen que estar firmadas las dos.
      const back = TransactionBuilder.fromXDR(envelope, networkPassphrase);
      const asked = who === "signer" && back instanceof FeeBumpTransaction ? back.innerTransaction : back;
      if (hex(asked.hash()) !== hex(tx.hash()) || !asked.signatures.length || !back.signatures.length) throw new Error("not the same transaction");
      if (badlySigned(asked, address)) {
        const elsewhere = (["testnet", "mainnet"] as const).some((n) => {
          if (n === this.network) return false;
          const there = TransactionBuilder.fromXDR(envelope, passphraseDe(n));
          return !badlySigned(who === "signer" && there instanceof FeeBumpTransaction ? there.innerTransaction : there, address);
        });
        throw elsewhere ? otherNetwork(this.network, who) : new Error("the signature is not for this transaction");
      }
      return back;
    } catch (e) {
      throw isTinkazoError(e) ? e : otherTransaction(e, who);
    }
  }

  /**
   * Una transacción que ya se mandó, y qué sorteo selló, si selló uno. `since` es desde cuándo se acuerda la red: de una más vieja no sabe
   * nada.
   */
  async transaction(hash: string, signal?: AbortSignal): Promise<{ status: string; since?: Date; sealed?: string }> {
    const r = await this.rpc("getTransaction", { hash }, signal);
    const oldest = Number(r.oldestLedgerCloseTime);
    const value = r.status === "SUCCESS" && this.isSeal(r.envelopeXdr) ? returnValue(r.resultMetaXdr) : undefined;
    return { status: String(r.status), ...(oldest > 0 ? { since: new Date(oldest * 1000) } : {}), ...(typeof value === "bigint" ? { sealed: String(value) } : {}) };
  }

  /** Si es una llamada a sellar en el contrato de Tinkazo. El número que devuelve no alcanza: el contrato de cualquiera puede devolver el que quiera. */
  private isSeal(envelope: unknown): boolean {
    if (typeof envelope !== "string") return false;
    try {
      const tx = TransactionBuilder.fromXDR(envelope, this.contract.passphrase);
      const { operations } = tx instanceof FeeBumpTransaction ? tx.innerTransaction : tx;
      const [asked] = operations;
      if (operations.length !== 1 || asked?.type !== "invokeHostFunction" || asked.func.type !== "hostFunctionTypeInvokeContract") return false;
      const { contractAddress, functionName } = asked.func.invokeContract;
      return Address.fromScAddress(contractAddress).toString() === this.contract.contractId && String(functionName) === "seal";
    } catch {
      // Un comprobante puede nombrar cualquier transacción de la red: la que no se sabe leer no es la nuestra.
      return false;
    }
  }
}

const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export const networkDown = (cause: unknown): TinkazoError =>
  isTinkazoError(cause)
    ? cause
    : new TinkazoError("network-down", "The network could not be reached.", "Check the connection and try again. If a list was already sealed, it stays sealed: use resume().", {}, cause);

/**
 * El código del rechazo ("txBadSeq"), o el estado a secas si no se puede leer. Si otra cuenta la envolvió para pagar, el motivo está
 * adentro: el de afuera dice solo que la de adentro falló.
 */
function codeOf(resultXdr: unknown): string {
  try {
    if (typeof resultXdr !== "string") return "ERROR";
    const { result } = xdr.TransactionResult.fromXdr(resultXdr, "base64");
    return result.type === "txFeeBumpInnerFailed" ? result.innerResultPair.result.result.type : result.type;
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
