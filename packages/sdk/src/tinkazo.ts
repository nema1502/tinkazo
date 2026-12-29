import { decompressG1, verifyRound } from "../../../src/protocol/drand";
import { PROOF_VERSION, type Proof } from "../../../src/protocol/proof";
import { QUICKNET, bytesToHex, hexToBytes, randomnessOf, roundTime, roundUrl, targetRound } from "../../../src/protocol/quicknet";
import { listHash } from "../../../src/protocol/canonical";
import { select } from "../../../src/protocol/select";
import { camposDistintos, type Resultado, type Sello } from "../../../src/protocol/verificacion";
import { StrKey } from "@stellar/stellar-sdk";
import { contar, cierraComoReparto } from "../../../src/participaciones";
import { isTurnPrize } from "../../../src/modos/turnos";
import deployments from "../../../src/stellar/deployments.json";
import { topeDeLaRed } from "../../../src/stellar/config";
import { leerHistorial, type ErrorDelHistorial } from "../../../src/stellar/historial";
import { A_BLOCK_MS, BID, Chain, ContractRefusal, arg, networkDown, noAccountYet, noBalance, saidByWallet, type Signing } from "./chain";
import { systemClock, type Clock } from "./clock";
import { askRelay } from "./deadline";
import { sealsOf } from "./earlier";
import { TinkazoError, cancelled, isTinkazoError, onlyKnownOptions, onlyTrueOrFalse, throwIfCancelled, withTickets } from "./errors";
import { preparePeople, type PreparedList } from "./people";
import { readReceipt, receiptLink, writtenAsSealed } from "./receipt";
import { applyRule, endsLikeRule, makeRule, readRule } from "./rule";
import { signsAtOnce, throwawaySigner } from "./signers";
import type { AppPeople, ConnectOptions, DrawOptions, DrawResult, EarlierDraw, FinishOptions, Network, SealOptions, SealedDraw, Signer, Ticket, Verification } from "./types";
import { verifyReceipt } from "./verify";
import { areTickets, fromTickets, openedOf, placed, whoIn, type Who } from "./who";

/**
 * Un sorteo de punta a punta: sellar la lista, esperar el número público, sacar a quienes ganan y dejarlo grabado.
 *
 * La selección, el faro y la verificación son los de `src/protocol`. Acá solo se arma lo que ese código necesita y se le pone una
 * puerta que se lee sola.
 *
 * Quien llama nunca elige la ronda: sale del momento en que se sella, y siempre es una que todavía no existe. No hay opción para
 * eso, a propósito.
 */

/** Segundos entre el sello y el número público, en cada intento. El contrato pide 30 desde que cierra el bloque del sello. */
const LEADS = [42, 50, 65] as const;
/**
 * Lo que se suma cuando firma una persona: lo que tiene para leer la ventana de su billetera y aprobar. Se espera siempre, también si
 * aprueba enseguida, porque la ronda se elige antes de firmar.
 */
const TO_APPROVE = 45;
/** Cuánto se insiste con el número público antes de decir que no llegó. */
const NUMBER_MS = 90_000;
/** El contrato no acepta un sello con menos margen que este. */
const CONTRACT_LEAD = 30;
const MAX_WHAT_BYTES = 160;
/** Con menos que esto para gastar, en stroops, se avisa al conectar: un XLM. Lo que cuesta un sello es mucho menos, y cambia con la red. */
const LOW = 10_000_000n;

const SEAL_OPTIONS = ["what", "people", "winners", "alternates", "order", "sameCanWinTwice", "repeated", "codes", "onTickets", "language", "signal", "onProgress"] as const;

const wholeNumber = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** @internal Lo que solo usan las pruebas: no viaja en los tipos del paquete. */
interface Internals {
  clock?: Clock;
  /** Es para terminar un sorteo de otro: graba quien se pasó, y no hay una cuenta aparte. */
  finishing?: boolean;
}

/** Una cuenta que firma, y cuándo termina lo último que se está mandando con ella. */
interface Account extends Signing {
  turn: Promise<void>;
}

const accountOf = async (signer: Signer): Promise<Account> => ({ signer, address: await addressOf(signer), turn: Promise.resolve() });

/** Sin opciones, o con `null` en su lugar, es lo mismo que no pasar ninguna. */
const given = <T extends object>(options: T | null | undefined): T => options ?? ({} as T);

export class Tinkazo {
  /** Lo de adentro va en campos privados de verdad: mostrar el objeto en la consola no enseña el firmante. */
  readonly #chain: Chain;
  /** La que sella: la de quien organiza. */
  readonly #organizer: Account;
  /** Si firmar un sello puede ser una persona leyendo una ventana: se le da tiempo de aprobar, y no se le abre de nuevo si no la pidió. */
  readonly #byHand: boolean;
  /**
   * Una cuenta descartable que graba el resultado y paga lo suyo. Está si quien firma o quien paga es de afuera: entre el número y decir
   * quién ganó no se le pide nada a nadie.
   */
  readonly #spare: Account | undefined;
  /** Si esa cuenta ya tiene saldo. */
  #spareReady = false;
  #funding: Promise<boolean> | undefined;
  /** La que paga la comisión de lo que firma quien organiza, si no es ella misma. La cuenta descartable paga lo suyo. */
  readonly #feePayer: Signing | undefined;
  readonly #language: "es" | "en";
  /** Termina un sorteo de otro: graba la cuenta que se pasó. */
  readonly #finishing: boolean;
  /** Dijeron que quien firma y quien paga lo hacen solos: si la red no toma lo que firmaron, se les vuelve a pedir. */
  readonly #automatic: boolean;
  readonly #lowBalance: boolean;

  private constructor(chain: Chain, organizer: Account, byHand: boolean, spare: Account | undefined, feePayer: Signing | undefined, language: "es" | "en", finishing: boolean, automatic: boolean, lowBalance: boolean) {
    this.#chain = chain;
    this.#organizer = organizer;
    this.#byHand = byHand;
    this.#spare = spare;
    this.#finishing = finishing;
    this.#automatic = automatic;
    this.#lowBalance = lowBalance;
    this.#feePayer = feePayer;
    this.#language = language;
  }

  /** Le pide saldo al grifo para la cuenta que graba, si le falta. Nunca falla: contesta si quedó lista. */
  #getSpareReady(): Promise<boolean> {
    if (!this.#spare || this.#spareReady) return Promise.resolve(true);
    this.#funding ??= this.#chain
      .fund(this.#spare.address)
      .then(
        () => (this.#spareReady = true),
        () => false,
      )
      .finally(() => (this.#funding = undefined));
    return this.#funding;
  }

  /** Gets ready to seal draws. Call it when your page or your program opens, not at the moment of the draw. On the test network it needs nothing: without a signer it creates a throwaway account. */
  static connect(options?: ConnectOptions): Promise<Tinkazo>;
  /** @internal */
  static connect(options: ConnectOptions | undefined, internals: Internals): Promise<Tinkazo>;
  static async connect(op?: ConnectOptions, internals: Internals = {}): Promise<Tinkazo> {
    const options = given(op);
    onlyKnownOptions(options, ["network", "signer", "automaticSigner", "feePayer", "language", "fetch"], "connect()");
    onlyTrueOrFalse(options, ["automaticSigner"]);
    checkLanguage(options.language);
    const network = options.network ?? "testnet";
    if (network !== "testnet") {
      throw new TinkazoError(
        "network-not-ready",
        "This package seals on the test network only, for now.",
        "On the main network, whoever organizes seals with their own account at https://tinkazo.app. Tinkazo.verify() already reads both networks.",
      );
    }
    const chain = new Chain(network, options.fetch ?? ((...a) => fetch(...a)), internals.clock ?? systemClock);
    const { signer } = options;
    const organizer = await accountOf(signer ?? throwawaySigner());
    const feePayer = options.feePayer && (await accountOf(options.feePayer));
    const outside = (x: Signer | undefined): boolean => !!x && !signsAtOnce(x);
    const byHand = (outside(signer) || outside(options.feePayer)) && options.automaticSigner !== true;
    // El resultado lo puede grabar cualquiera y siempre da lo mismo. Con la billetera de una persona, o con quien paga en otro servidor, se
    // abría una ventana o una espera justo antes de decir quién ganó, y si no contestaba no salía nadie. Lo graba una cuenta descartable, que
    // queda lista acá y no en ese momento. Si el grifo no le da saldo se sella igual: se le vuelve a pedir mientras se espera el número, y si
    // tampoco, draw() dice quién ganó sin grabarlo.
    //
    // Al terminar el sorteo de otro, la descartable es la única que hay, y pasa lo mismo.
    const { finishing } = internals;
    const spare = finishing ? (signer ? undefined : organizer) : byHand || outside(options.feePayer) ? await accountOf(throwawaySigner()) : undefined;
    if (!signer && !finishing) await chain.fund(organizer.address);
    // Una cuenta que la red no conoce no puede sellar. Se dice al abrir, con tiempo de arreglarlo, y no cuando alguien toca para sortear.
    // También que no tiene ni para la comisión más chica: ahí no puede mandar nada. Si tiene algo, lo que cuesta un sello lo dice la red al
    // sellar, antes de pedir ninguna firma (`invoke`): con un piso acá no podía ni retomar un sorteo ya sellado. De una billetera sola no se
    // sabe: puede traer quien le pague. Y al terminar el sorteo de otro no se mira nada: quienes ganaron se dicen igual, y lo que le falte a
    // la cuenta va en `notRecorded`.
    const broke = (account: { free: bigint }): boolean => account.free < BigInt(BID);
    // Con algo y poco no se frena, pero se puede avisar: si no, que no alcanza se sabe recién cuando alguien toca para sortear.
    let low = false;
    const orFinish = " To finish a draw that is already sealed, Tinkazo.finish(receipt) needs no balance.";
    if (signer && !finishing) {
      const own = await chain.account(organizer.address);
      if (!own) throw noAccountYet();
      low = !feePayer && own.free < LOW;
      if (!feePayer && signsAtOnce(signer) && broke(own)) {
        throw new TinkazoError("account-not-ready", "The account that signs does not have enough balance to pay the network fee.", `Give it balance and connect again, or connect with feePayer, another account that pays.${orFinish}`, { reason: "txInsufficientBalance" });
      }
    }
    if (feePayer && !finishing) {
      const payer = await chain.account(feePayer.address);
      if (!payer) throw noAccountYet("feePayer");
      low = payer.free < LOW;
      if (broke(payer)) throw new TinkazoError("account-not-ready", "The account that pays the fee does not have enough balance.", `Give feePayer balance and connect again.${orFinish}`, { reason: "txInsufficientBalance", who: "feePayer" });
    }
    const tinkazo = new Tinkazo(chain, organizer, byHand, spare, feePayer, options.language ?? "en", finishing === true, options.automaticSigner === true, low);
    await tinkazo.#getSpareReady();
    return tinkazo;
  }

  /**
   * Finishes a draw somebody else sealed: waits for the number, records the result and gives the winners. The result is the same whoever
   * records it, so a server can finish what a browser sealed. Look at what the receipt says before you trust one that came from outside.
   * If `signer` or `feePayer` do not sign, or their account is not ready, you still get the winners, with `recorded: false`: call it again to record the result.
   */
  static finish(receipt: string, options?: FinishOptions): Promise<DrawResult>;
  /** @internal */
  static finish(receipt: string, options: FinishOptions | undefined, internals: Internals): Promise<DrawResult>;
  static async finish(receipt: string, op?: FinishOptions, internals: Internals = {}): Promise<DrawResult> {
    const options = given(op);
    onlyKnownOptions(options, ["signer", "automaticSigner", "feePayer", "people", "repeated", "tickets", "signal", "onProgress", "fetch"], "finish()");
    onlyTrueOrFalse(options, ["automaticSigner"]);
    const { signer, feePayer, automaticSigner, people, repeated, tickets, signal, onProgress } = options;
    // Se mira antes de preparar una cuenta: con algo que no es un comprobante no hay nada que terminar.
    await readReceipt(receipt);
    const connect: ConnectOptions = { ...(signer ? { signer } : {}), ...(feePayer ? { feePayer } : {}), ...(automaticSigner ? { automaticSigner } : {}), ...(options.fetch ? { fetch: options.fetch } : {}) };
    const tinkazo = await Tinkazo.connect(connect, { ...internals, finishing: true });
    const sealed = await tinkazo.resume(receipt, { ...(people ? { people } : {}), ...(repeated ? { repeated } : {}), ...(tickets ? { tickets } : {}), ...(signal ? { signal } : {}) });
    return sealed.draw({ ...(signal ? { signal } : {}), ...(onProgress ? { onProgress } : {}) });
  }

  /** Checks a receipt against the network. It needs no account and no signer. */
  static verify(receipt: string, options?: { fetch?: typeof fetch }): Promise<Verification>;
  /** @internal */
  static verify(receipt: string, options: { fetch?: typeof fetch } | undefined, internals: Internals): Promise<Verification>;
  static async verify(receipt: string, op?: { fetch?: typeof fetch }, internals: Internals = {}): Promise<Verification> {
    const options = given(op);
    onlyKnownOptions(options, ["fetch"], "verify()");
    return verifyReceipt(receipt, options.fetch, internals.clock ? () => (internals.clock as Clock).now() : undefined);
  }

  get network(): Network {
    return this.#chain.network;
  }

  /** The account that seals. */
  get address(): string {
    return this.#organizer.address;
  }

  /**
   * If whoever pays the network fee had less than 1 XLM to spend when it connected. It may not be enough for the next draw, and only
   * `seal()` can tell for sure: give it balance before that moment. A wallet that brings someone else to pay can ignore it.
   */
  get lowBalance(): boolean {
    return this.#lowBalance;
  }

  /** The most places one draw can have on this network. */
  get maxPlaces(): number {
    return topeDeLaRed(deployments[this.network]);
  }

  /**
   * Looks at a draw without sealing it, and without the network: it throws the same error `seal()` would throw for the list, the text or the
   * numbers. Call it while the list is being written, so nobody finds out at the moment of the draw.
   */
  review(options: SealOptions<AppPeople>): void {
    this.#look(options);
  }

  #look(options: SealOptions<AppPeople>): { list: PreparedList; meta: string; places: number } {
    if (!options || typeof options !== "object") throw new TinkazoError("option-invalid", "seal() takes an object.", "Pass what, people and winners.");
    onlyKnownOptions(options, SEAL_OPTIONS, "seal()");
    onlyTrueOrFalse(options, ["codes"]);
    if (options.onTickets !== undefined && (options.codes !== true || typeof options.onTickets !== "function")) {
      throw new TinkazoError("option-invalid", "onTickets is a function, and it goes with codes: true.", "Leave it out if the list has names.");
    }
    const list = preparePeople(options.people, options.repeated, options.codes === true);
    return { list, ...this.#describe(options, list) };
  }

  /**
   * Seals the list: from here on nobody can change it, and the number that decides does not exist yet.
   * Every seal is public and stays on the network in order.
   */
  seal(options: SealOptions<AppPeople>): Promise<SealedDraw>;
  /** @internal `onSending` avisa justo antes de mandar: desde ahí el sello puede entrar, aunque después algo falle. */
  seal(options: SealOptions<AppPeople>, internals: { onSending?: () => void }): Promise<SealedDraw>;
  async seal(options: SealOptions<AppPeople>, internals: { onSending?: () => void } = {}): Promise<SealedDraw> {
    const { list, meta, places } = this.#look(options);
    const { signal, onProgress } = options;
    const { tickets } = list;
    const chain = this.#chain;
    await chain.syncClock(signal);
    if (tickets) await options.onTickets?.(tickets);

    for (let i = 0; ; i++) {
      const last = i === LEADS.length - 1;
      // Lo que se mandó, o tiene otro ya firmado, y puede haber entrado. Mientras tenga algo, todo error que salga de acá lleva la
      // transacción: sin ella, quien llama no tiene con qué retomar y el camino natural es sellar la misma lista otra vez.
      let hash: string | undefined;
      let id: string | undefined;
      const again = tickets ? { tickets } : { repeated: options.repeated };
      try {
        const sent = await this.#inTurn(this.#organizer, signal, () => {
          // La ronda se elige cuando le toca: esperando el turno, la de antes ya podría estar encima.
          const round = targetRound(chain.now(), (LEADS[Math.min(i, LEADS.length - 1)] as number) + (this.#byHand ? TO_APPROVE : 0));
          return chain.invoke({
            method: "seal",
            args: [arg.address(this.address), arg.bytes(list.hash), arg.u32(list.lines.length), arg.u32(places), arg.u64(round), arg.text(meta)],
            signer: this.#organizer.signer,
            address: this.address,
            feePayer: this.#feePayer,
            until: roundTime(round) - CONTRACT_LEAD,
            signal,
            onlyOnce: true,
            // El sello ya puede estar en camino: si falla quien muestra cómo va, no se deja de mirar si entró.
            onWaiting: (secondsLeft) => {
              try {
                onProgress?.({ step: "confirming", secondsLeft });
              } catch {}
            },
            onHanded: (h) => (hash = h),
            onSending: (h) => {
              hash = h;
              internals.onSending?.();
            },
          });
        });
        const { outcome } = sent;
        if (outcome.estado === "entro") {
          id = this.#idOf(outcome.valor, sent.hash, again);
          const seal = await this.#readSeal(id, signal);
          return await this.#sealed(seal, list, sent.hash);
        }
        // La que se pidió firmar pudo vencer sin entrar, y haber entrado la que mandó quien firma en su lugar.
        if (sent.failed && (outcome.estado === "sin-respuesta" || changedIt(sent.failed))) throw notSignedWell(sent.hash, sent.failed, again);
        if (outcome.estado === "sin-respuesta") throw unconfirmed(sent.hash, outcome.error, again);
        // Falló, se rechazó o venció: se sabe que no entró, así que se puede sellar de nuevo sin dejar dos.
        hash = undefined;
        if (sent.failed) throw withFix(sent.failed, `${sent.failed.fix} Nothing was sealed, so it can be asked for again.`);
        if (sent.late === "feePayer" && (this.#byHand || last)) {
          throw new TinkazoError("seal-rejected", "The account that pays the fee took too long, so the seal expired. Nothing was sealed.", "See why feePayer took so long, and call seal() again.", { reason: "signed-late", who: "feePayer" });
        }
        if (sent.late && (this.#byHand || last)) {
          const fix = this.#byHand ? `Call seal() again, and approve it in the wallet within ${TO_APPROVE} seconds.` : "Call seal() again. If a person approves, connect without automaticSigner, so they have time.";
          throw new TinkazoError("seal-rejected", "The signature took too long, so the seal expired. Nothing was sealed.", fix, { reason: "signed-late" });
        }
        if (outcome.estado === "rechazada" && outcome.codigo === "txInsufficientBalance") {
          const e = noBalance(!!this.#feePayer);
          throw withFix(e, `Nothing was sealed. ${e.fix}`);
        }
        if (last || this.#byHand) throw new TinkazoError("seal-rejected", "The network did not take the seal.", "Nothing was sealed. Try again in a minute.", { reason: outcome.estado === "rechazada" ? outcome.codigo : outcome.estado });
        // La misma cuenta puede tener otra esperando, mandada desde otro programa: hasta que cierre su bloque, la que se arme sale con el
        // mismo número de orden y la red contesta lo mismo.
        if (outcome.estado === "rechazada") await chain.clock.sleep(A_BLOCK_MS, signal);
        await chain.syncClock(signal);
      } catch (e) {
        if (e instanceof ContractRefusal) {
          // 5 es que la ronda quedó muy cerca (docs/errores.md): se prueba con más margen.
          if (e.number === 5 && !last) {
            await chain.syncClock(signal);
            continue;
          }
          throw new TinkazoError("seal-rejected", "The contract did not take the seal.", "Nothing was sealed. Try again, and if it happens again report it.", { reason: e.number ?? e.message }, e);
        }
        if (!hash) throw e;
        const sent = { transaction: hash, ...(id ? { id } : {}), ...(again.repeated ? { repeated: again.repeated } : {}) };
        if (isTinkazoError(e) && e.code === "cancelled") {
          const e = new TinkazoError("cancelled", "It was cancelled when the seal could already be on its way, so it may have gone in.", `Find out with ${howToResume(again)} before sealing the same list again.`, sent);
          throw withTickets(e, tickets);
        }
        throw isTinkazoError(e) && e.details.transaction === hash ? e : unconfirmed(hash, e, { id, ...again });
      }
    }
  }

  /**
   * Picks up a draw that is already sealed: by its receipt, or by its id or its transaction together with the same people.
   * The network only holds a fingerprint of the list, so the names have to come from you. If it was sealed with codes, pass `tickets`
   * instead of the people: with the receipt alone the winners come back as codes.
   */
  async resume(draw: string | number, op?: { people?: AppPeople; repeated?: "error" | "once" | "add"; tickets?: readonly Ticket[]; signal?: AbortSignal }): Promise<SealedDraw> {
    const options = given(op);
    onlyKnownOptions(options, ["people", "repeated", "tickets", "signal"], "resume()");
    if (options.people && options.tickets) throw new TinkazoError("option-invalid", "Pass people or tickets, not both.", "tickets is for a draw sealed with codes: true, and people for the others.");
    const { signal } = options;
    let ref = String(draw).trim();
    let list: Pick<PreparedList, "lines" | "hashHex" | "who" | "tickets" | "older"> | undefined;
    let transaction: string | undefined;
    /** La transacción que dice el comprobante. Lo pudo escribir cualquiera. */
    let said: string | undefined;
    if (options.tickets) list = fromTickets(options.tickets);
    else if (options.people) list = sealedPeople(options.people, options.repeated);
    if (!/^(\d{1,20}|[0-9a-f]{64})$/i.test(ref)) {
      const proof = await readReceipt(ref);
      if (proof.contract !== this.#chain.contract.contractId || !proof.id) {
        throw new TinkazoError("draw-not-found", "That receipt is not from a draw sealed on this network.", "Check it with Tinkazo.verify().");
      }
      ref = proof.id;
      said = proof.stx;
      if (!list) {
        if (!writtenAsSealed(proof.names)) {
          throw new TinkazoError("receipt-unreadable", "The list in that receipt is not written the way it was sealed, so it could name the wrong people.", "Someone changed it. Use the original receipt, or resume(id, { people }) with the list you sealed.", { id: proof.id });
        }
        list = { lines: proof.names, hashHex: hashOf(proof.names), who: whoIn(proof).who };
      }
    }
    if (!list) {
      throw new TinkazoError("option-invalid", "To pick up a draw by its id, pass the same people.", "resume(id, { people }), or resume(id, { tickets }) if it was sealed with codes, or resume(receipt), which carries the list.");
    }
    if (ref.length === 64) {
      transaction = ref.toLowerCase();
      const t = await this.#chain.transaction(transaction, signal);
      if (t.status !== "SUCCESS") {
        // `knownSince` va con lo que falta: de algo más viejo que eso, que la red no la tenga no prueba que no haya entrado.
        throw new TinkazoError(
          "draw-not-found",
          "That transaction did not seal anything, at least not yet.",
          "If it was just sent, wait a minute and try again. If it was sent before details.knownSince, the network no longer remembers it: look for the draw with earlier(people).",
          { status: t.status, ...(t.since ? { knownSince: t.since } : {}) },
        );
      }
      if (!t.sealed) throw new TinkazoError("draw-not-found", "That transaction did not seal a draw.", "Pass the one that sealed the list: sealed.transaction, or details.transaction of the error.", { status: t.status });
      ref = t.sealed;
    }
    const seal = await this.#readSeal(ref, signal, 1);
    // Una lista que este paquete selló en el orden de antes sigue siendo la misma gente.
    if (list.older && seal.listHash === list.older.hashHex) list = { ...list, ...list.older };
    if (seal.listHash !== list.hashHex) {
      throw new TinkazoError("list-mismatch", "These are not the people that were sealed in that draw.", "Pass the list exactly as it was when it was sealed. If it was sealed with codes, pass its tickets.", { id: ref });
    }
    // El contrato sortea entre la cantidad que dice el sello, que va aparte de la huella. Con una menor solo podían salir los primeros.
    if (seal.count !== list.lines.length) {
      throw new TinkazoError(
        "list-mismatch",
        `Draw ${ref} was sealed for ${seal.count} entries and the list has ${list.lines.length}, so not everyone was in it.`,
        "Do not announce anyone from it. This package does not seal like that, so ask who sealed it.",
        { id: ref, sealed: seal.count, entries: list.lines.length },
      );
    }
    const whose = said && (await this.#whoseSeal(said, seal, signal));
    if (whose === "this") transaction = said;
    // De la que no se pudo leer no se dice nada, y en el comprobante sigue: es lo que permite comprobarlo cuando el contrato ya no lo tiene.
    return this.#sealed(seal, list, transaction, whose === "unknown" ? said : transaction);
  }

  /**
   * Draws of this very same list that this package already sealed, from any account, among the latest ones on the network.
   * One list sealed over and over until somebody likes the result shows up here. One sealed at tinkazo.app or by another program
   * shows up only if its list was in the order this package uses. One sealed with codes shows up only by its own tickets, passed instead of
   * the people: every draw has new codes.
   */
  async earlier(people: AppPeople | readonly Ticket[], op?: { repeated?: "error" | "once" | "add" }): Promise<EarlierDraw[]> {
    const options = given(op);
    onlyKnownOptions(options, ["repeated"], "earlier()");
    if (areTickets(people)) return sealsOf(this.#chain, fromTickets(people).hashHex);
    // También se llama antes de sellar: lo que haya que arreglar en la lista se dice igual que en `seal()`.
    const { hashHex, older } = sealedPeople(people, options.repeated, (fix) => `${fix} If it was already sealed with codes: true, pass its tickets instead of the people.`);
    return sealsOf(this.#chain, hashHex, ...(older ? [older.hashHex] : []));
  }

  /**
   * De a una por vez: dos transacciones de la misma cuenta armadas juntas llevan el mismo número de orden, y la red toma una sola. Quien
   * cancela mientras espera se va enseguida, sin adelantar a nadie.
   */
  async #inTurn<T>(account: Account, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    const before = account.turn;
    let done!: () => void;
    const mine = new Promise<void>((resolve) => (done = resolve));
    account.turn = before.then(() => mine);
    let onAbort: (() => void) | undefined;
    try {
      throwIfCancelled(signal);
      await Promise.race([before, new Promise<never>((_, reject) => signal?.addEventListener("abort", (onAbort = () => reject(cancelled())), { once: true }))]);
      return await work();
    } finally {
      if (onAbort) signal?.removeEventListener("abort", onAbort);
      done();
    }
  }

  /** El texto que se sella, con su regla, y cuántos lugares se piden. */
  #describe(o: SealOptions<AppPeople>, list: PreparedList): { meta: string; places: number } {
    onlyTrueOrFalse(o, ["order", "sameCanWinTwice"]);
    const order = o.order === true;
    const language = o.language ?? this.#language;
    checkLanguage(o.language);
    const what = typeof o.what === "string" ? o.what.normalize("NFC").replace(/\s+/g, " ").trim() : "";
    if (!what) throw new TinkazoError("what-invalid", "what is missing: say what is being drawn.", 'For example what: "3 places at the workshop".');
    if (endsLikeRule(what)) {
      throw new TinkazoError("what-invalid", "what cannot end with a sentence about who wins: that part is written by the draw itself.", "Leave only what is being drawn.");
    }
    if (order && o.winners !== undefined) throw new TinkazoError("option-invalid", "With order: true everyone gets a place, so winners is left out.", "Remove winners.");
    if (order && o.alternates) throw new TinkazoError("option-invalid", "With order: true there are no alternates.", "Remove alternates.");
    const winners = order ? list.people.length : o.winners;
    if (!wholeNumber(winners) || winners < 1) throw new TinkazoError("winners-invalid", "winners has to be a whole number, 1 or more.", "Say how many win, or pass order: true to put everyone in order.");
    const alternates = o.alternates ?? 0;
    if (!wholeNumber(alternates) || alternates < 0) throw new TinkazoError("winners-invalid", "alternates has to be a whole number, 0 or more.", "Leave it out if there are none.");
    const rule = makeRule({
      entries: list.people.map((p) => p.entries),
      winners,
      alternates,
      order,
      sameCanWinTwice: o.sameCanWinTwice === true,
      maxPlaces: this.maxPlaces,
      language,
    });
    // La página reconoce un orden por la primera palabra del texto (src/modos/turnos.ts) y lo muestra como una lista de turnos.
    // Se le pone adelante si falta, y lo demás se sella tal como se escribió: si no entra, se dice.
    const first = order && !isTurnPrize(what) ? (language === "es" ? "Turnos: " : "Turns: ") : "";
    const meta = first + what + rule.note;
    const bytes = new TextEncoder().encode(meta).length;
    if (bytes > MAX_WHAT_BYTES) {
      const room = MAX_WHAT_BYTES - (bytes - new TextEncoder().encode(what).length);
      throw new TinkazoError("what-invalid", `what is too long: there is room for about ${room} characters.`, "Make it shorter.", { room });
    }
    return { meta, places: rule.places };
  }

  #idOf(value: unknown, transaction: string, again: Again): string {
    if (typeof value === "bigint" || wholeNumber(value)) return String(value);
    throw unconfirmed(transaction, new Error("no draw number"), again);
  }

  /**
   * Si esa transacción hizo ese sello, según la red. La que se leyó y es de otra cosa no pasa al comprobante que sale de acá: con una
   * ajena, un sorteo bien hecho se comprobaba como falso. La red se acuerda de las transacciones una semana, o menos, según quién la
   * atienda. De una más vieja, o si no contesta, se le pregunta al historial, que las guarda más tiempo y no dice el número: ahí tiene que
   * coincidir todo lo demás. El sorteo no depende de esto: si ninguno la puede leer, no se sabe, y se sigue.
   */
  async #whoseSeal(transaction: string, seal: Sello, signal: AbortSignal | undefined): Promise<"this" | "other" | "unknown"> {
    const hash = transaction.toLowerCase();
    for (let i = 0; i < 4; i++) {
      // Recién sellado, otro nodo puede tardar un bloque en verla.
      if (i) await this.#chain.clock.sleep(1_500, signal);
      const said = await this.#chain.transaction(hash, signal).catch(() => undefined);
      throwIfCancelled(signal);
      if (!said) break;
      if (said.status !== "NOT_FOUND") return said.sealed === seal.id ? "this" : "other";
      if (said.since && said.since.getTime() > seal.sealedAt * 1000) break;
    }
    const past = await leerHistorial(this.network, hash, { fetch: this.#chain.fetchFn });
    throwIfCancelled(signal);
    if (past.ok) return camposDistintos(seal, past.sello, this.#chain.contract.contractId).length ? "other" : "this";
    return NOT_A_SEAL.has(past.error) ? "other" : "unknown";
  }

  /** El sello, de la red. Recién sellado, un nodo puede tardar un bloque en verlo. */
  async #readSeal(id: string, signal: AbortSignal | undefined, tries = 8): Promise<Sello> {
    for (let i = 0; i < tries; i++) {
      throwIfCancelled(signal);
      const { sello } = await this.#chain.record(id);
      if (sello) return sello;
      if (i < tries - 1) await this.#chain.clock.sleep(1_500, signal);
    }
    throw new TinkazoError("draw-not-found", `There is no draw ${id} on this network.`, "Check the number. Draws on the test network are erased from time to time.", { id });
  }

  /** `transaction` es la que la red confirmó, y `written` la que va en el comprobante: puede ser una que no se pudo leer. */
  async #sealed(seal: Sello, list: Pick<PreparedList, "lines" | "who" | "tickets">, transaction: string | undefined, written = transaction): Promise<SealedDraw> {
    const { lines, who } = list;
    const rule = readRule(seal.meta, seal.numWinners);
    const proof: Proof = {
      v: PROOF_VERSION,
      names: lines,
      round: seal.round,
      sealedAt: seal.sealedAt,
      ...(seal.meta ? { prize: seal.meta } : {}),
      net: this.network,
      contract: this.#chain.contract.contractId,
      id: seal.id,
      ...(written ? { stx: written } : {}),
    };
    // Dos llamadas a la vez son el mismo sorteo: comparten la espera, y la billetera se abre una sola vez. Si falla, o si quedó sin grabar,
    // se puede volver a llamar.
    const task = (name: string, asked: boolean): SealedDraw["draw"] => {
      const run = shared<DrawResult>((options) => this.#draw(seal, proof, who, options, asked), (r) => r.recorded);
      return async (op) => {
        const options = given(op);
        onlyKnownOptions(options, ["signal", "onProgress"], `${name}()`);
        return run(options);
      };
    };
    const sealed: SealedDraw = {
      id: seal.id,
      network: this.network,
      what: rule.what,
      count: contar(lines, cierraComoReparto(lines)).personas,
      entries: lines.length,
      winners: rule.winners,
      alternates: rule.alternates,
      sealedAt: new Date(seal.sealedAt * 1000),
      drawsAt: new Date(roundTime(seal.round) * 1000),
      transaction,
      receipt: await receiptLink(proof, seal.numWinners),
      draw: task("draw", false),
      record: task("record", true),
    };
    return Object.freeze(withTickets(sealed, list.tickets));
  }

  /** `asked` es que pidieron grabarlo: solo así se le puede abrir la billetera a la persona. */
  async #draw(seal: Sello, proof: Proof, who: Who, options: DrawOptions, asked: boolean): Promise<DrawResult> {
    const { signal, onProgress } = options;
    const chain = this.#chain;
    const at = roundTime(seal.round);
    // Retomado, nadie miró todavía la hora de la red. Si ahora no contesta, se espera igual: hace falta recién cuando sale el número.
    await chain.syncClock(signal).catch((e: unknown) => {
      if (signal?.aborted) throw e;
    });
    const left = (): number => Math.max(0, at - chain.now());
    for (let i = 0; left() > 0; i++) {
      // Cada veinte segundos, y sin esperarlo: el número no se atrasa por el grifo.
      if (i % 4 === 0) void this.#getSpareReady();
      onProgress?.({ step: "waiting", secondsLeft: left() });
      await chain.clock.sleep(Math.min(5, left()) * 1_000, signal);
    }
    onProgress?.({ step: "number", secondsLeft: 0 });
    const signature = await this.#number(seal.round, signal);

    onProgress?.({ step: "recording", secondsLeft: 0 });
    const ready = asked ? await this.#getSpareReady() : this.#spareReady;
    const recorder = this.#spare && ready ? this.#spare : asked || !this.#spare ? this.#organizer : undefined;
    // Sin con qué grabarlo no se le abre la billetera a nadie: se mira si otra persona ya lo hizo, y quién ganó sale de la misma cuenta.
    let result: Resultado | null = null;
    let transaction: string | undefined;
    let notRecorded: DrawResult["notRecorded"];
    try {
      if (!recorder && this.#finishing) throw notRecordedYet(noTestMoney(), "Pass a signer with balance, or wait a minute", seal.id, "Tinkazo.finish()");
      if (recorder) ({ result, transaction } = await this.#record(seal, signature, recorder, signal));
    } catch (e) {
      // Si quien paga o quien termina el sorteo de otro no firma, o a la cuenta le falta saldo o no existe, quienes ganaron ya se saben igual: se dice, con
      // por qué no quedó grabado.
      const winnersFirst = !asked && isTinkazoError(e) && (e.code === "signer-failed" || e.code === "draw-rejected" || e.code === "account-not-ready") && (!!this.#feePayer || this.#finishing || e.details.reason === "txInsufficientBalance");
      if (!winnersFirst) throw e;
      notRecorded = { code: e.code, message: e.message, fix: e.fix };
    }
    result ??= await chain.record(seal.id).then((r) => r.resultado, () => null);
    throwIfCancelled(signal);

    // El contrato hace la cuenta. Se hace otra vez acá, con el código del protocolo: si no dan lo mismo, no hay ganadores.
    const seed = randomnessOf(signature);
    const selected = select(seed, hexToBytes(seal.listHash), seal.count, seal.numWinners);
    if (!result) {
      // Nada que comparar todavía.
    } else if (result.signature !== signature || result.randomness !== bytesToHex(seed) || result.winners.length !== selected.length || result.winners.some((w, i) => w !== selected[i])) {
      throw new TinkazoError("result-mismatch", "The result on the network is not the one the math gives.", "Do not announce anyone. Report it with the id of the draw.", { id: seal.id });
    }
    const opened = openedOf(who, selected.map((i) => proof.names[i] as string));
    const { winners, alternates } = applyRule(proof.names, selected, readRule(seal.meta, seal.numWinners));
    return Object.freeze({
      id: seal.id,
      network: this.network,
      what: readRule(seal.meta, seal.numWinners).what,
      winners: placed(winners, who),
      alternates: placed(alternates, who),
      receipt: await receiptLink({ ...proof, signature, ...(transaction ? { dtx: transaction } : {}), ...(opened.length ? { opened } : {}) }, seal.numWinners),
      round: { number: seal.round, url: roundUrl(seal.round) },
      transaction,
      recorded: !!result,
      ...(notRecorded && !result ? { notRecorded } : {}),
    });
  }

  /** El número público, con su firma comprobada. Sale a su hora, y puede tardar unos segundos en llegar. */
  async #number(round: number, signal: AbortSignal | undefined): Promise<string> {
    let last: unknown;
    const from = this.#chain.clock.now();
    for (let i = 0; i < 40 && (i < QUICKNET.relays.length || this.#chain.clock.now() - from < NUMBER_MS); i++) {
      throwIfCancelled(signal);
      try {
        const signature = await askRelay(i, round, this.#chain.fetchFn, signal);
        if (verifyRound(round, signature)) return signature;
        last = new Error("bad signature");
      } catch (e) {
        throwIfCancelled(signal);
        last = e;
      }
      await this.#chain.clock.sleep(i < 5 ? 700 : 2_000, signal);
    }
    throw new TinkazoError("number-late", "The public number has not arrived.", "The list is still sealed and the number will be the same later. Call draw() again in a minute.", { round }, last);
  }

  /** Deja el resultado en la red. Lo puede hacer cualquiera y siempre da lo mismo: si ya está, se usa ese. */
  async #record(seal: Sello, signature: string, account: Account, signal: AbortSignal | undefined): Promise<{ result: Resultado; transaction: string | undefined }> {
    const chain = this.#chain;
    const { signer, address } = account;
    const feePayer = account === this.#organizer ? this.#feePayer : undefined;
    /** Firma o paga alguien de afuera, que puede ser una persona: si no contesta, no va a contestar por insistirle. */
    const outside = !signsAtOnce(signer) || (!!feePayer && !signsAtOnce(feePayer.signer));
    /** Y si se le pidió porque quiso, se le pide una sola vez. A uno que firma solo se le insiste, como a una llave. */
    const once = outside && !this.#automatic && (!!this.#spare || this.#finishing);
    const again = this.#finishing ? "Tinkazo.finish()" : this.#spare && account === this.#organizer ? "record()" : "draw()";
    const read = async (tries: number): Promise<Resultado | null> => {
      for (let i = 0; i < tries; i++) {
        const { resultado } = await chain.record(seal.id);
        if (resultado) return resultado;
        if (i < tries - 1) await chain.clock.sleep(1_500, signal);
      }
      return null;
    };
    if (seal.drawn) {
      const result = await read(4);
      if (result) return { result, transaction: undefined };
    }
    let reason: unknown = "unknown";
    for (let i = 0; i < 25; i++) {
      throwIfCancelled(signal);
      try {
        const sent = await this.#inTurn(account, signal, () =>
          chain.invoke({
            method: "draw",
            args: [arg.u64(seal.id), arg.bytes(decompressG1(signature))],
            signer,
            address,
            feePayer,
            until: chain.now() + 60,
            signal,
          }),
        );
        if (sent.outcome.estado === "sin-respuesta") throw networkDown(sent.outcome.error);
        const result = await read(sent.outcome.estado === "entro" ? 8 : 2);
        if (result) return { result, transaction: sent.outcome.estado === "entro" ? sent.hash : undefined };
        reason = sent.outcome.estado;
        if (sent.late && outside) {
          throw new TinkazoError("draw-rejected", "The signature took too long, so the result was not recorded.", `The list is still sealed and the winners cannot change. Call ${again} again.`, { id: seal.id, reason: "signed-late", ...(sent.late === "feePayer" ? { who: sent.late } : {}) });
        }
        // Sin saldo no hay reintento que valga.
        if (sent.outcome.estado === "rechazada" && sent.outcome.codigo === "txInsufficientBalance") reason = sent.outcome.codigo;
        if (once || reason === "txInsufficientBalance") break;
        // No entró: puede ser que venciera por el reloj de esta máquina.
        await chain.syncClock(signal);
      } catch (e) {
        if (isTinkazoError(e) && (e.code === "signer-failed" || e.code === "account-not-ready")) {
          throw notRecordedYet(e, e.code === "signer-failed" ? "See why it did not sign" : "Give that account test money at https://lab.stellar.org/account/fund, or use another one", seal.id, again);
        }
        if (!(e instanceof ContractRefusal)) throw e;
        reason = e.number ?? e.message;
        // 2: otra persona ya lo grabó. 7: la red todavía no cerró un bloque después de la hora del número. (docs/errores.md)
        if (e.number === 2) {
          const result = await read(4);
          if (result) return { result, transaction: undefined };
        } else if (e.number !== 7) break;
      }
      await chain.clock.sleep(1_500, signal);
    }
    throw new TinkazoError("draw-rejected", "The result could not be recorded on the network.", `The list is still sealed and the winners cannot change. Call ${again} again.`, { id: seal.id, reason });
  }
}

/** Con qué cuenta firma. */
async function addressOf(signer: Signer): Promise<string> {
  // Lo más común: la persona no le dio permiso a la página en su billetera. Algunas lo lanzan, y otras lo contestan con la dirección vacía.
  const noAccount = (cause: unknown): TinkazoError =>
    new TinkazoError("signer-failed", "The signer did not say which account it signs with.", "If it is a wallet, ask the person to unlock it and to allow this page, and try again. Nothing was sent.", {}, cause);
  let said: Awaited<ReturnType<Signer["getAddress"]>> | null | undefined;
  try {
    said = await signer.getAddress();
  } catch (e) {
    throw isTinkazoError(e) ? e : noAccount(e);
  }
  if (said && typeof said === "object" && said.error) throw noAccount(saidByWallet(said.error));
  const address: unknown = typeof said === "string" ? said : said?.address;
  if (typeof address === "string" && StrKey.isValidContract(address)) {
    throw new TinkazoError(
      "signer-failed",
      "That is a contract account, the kind that starts with C, and a contract account cannot seal yet.",
      "Sign with an account that starts with G. The person can keep using theirs: seal with an account of your app, on your server.",
      { reason: "contract-account" },
    );
  }
  if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
    throw new TinkazoError("signer-failed", "getAddress() did not give a Stellar account.", "It has to be the address that starts with G, whole and with no typos.");
  }
  return address;
}

/** Lo que el historial leyó y no es un sello de Tinkazo. Con los otros motivos no la pudo leer, y no dice nada de ella. */
const NOT_A_SEAL: ReadonlySet<ErrorDelHistorial> = new Set(["fallida", "no-es-un-sello", "contrato-ajeno"]);

const ONLY_AS_SEALED = (): string => "If the draw was sealed with codes: true, pass its tickets instead of the people. If not, pass the list exactly as it was sealed.";

/** La misma gente de un sorteo que ya se selló. Con códigos entran identificadores que sin ellos no, y acá lo que falta son los papeles. */
function sealedPeople(people: AppPeople, repeated: SealOptions["repeated"], fix: (before: string) => string = ONLY_AS_SEALED): PreparedList {
  try {
    return preparePeople(people, repeated);
  } catch (e) {
    throw isTinkazoError(e) && e.code === "name-reserved" ? withFix(e, fix(e.fix)) : e;
  }
}

const hashOf = (names: string[]): string => bytesToHex(listHash(names));

const checkLanguage = (language: unknown): void => {
  if (language !== undefined && language !== "es" && language !== "en") throw new TinkazoError("option-invalid", 'language is "es" or "en".', "Leave it out to use the usual one.");
};

/**
 * Un trabajo entre todos los que lo piden a la vez. Cada quien se va cuando quiere, con su propia señal y sin cortar a los demás: el
 * trabajo se frena recién cuando no queda nadie esperándolo. En un servicio, uno que cierra la página no le corta el sorteo al resto.
 * `keep` dice si lo que salió sirve para siempre. Si no, el que llame después empieza de nuevo.
 */
function shared<T>(work: (options: DrawOptions) => Promise<T>, keep: (result: T) => boolean): (options: DrawOptions) => Promise<T> {
  interface Caller {
    readonly tell: DrawOptions["onProgress"];
    readonly leave: (why: unknown) => void;
  }
  let running: { task: Promise<T>; callers: Set<Caller>; stop: AbortController } | undefined;
  return ({ signal, onProgress }) => {
    if (signal?.aborted) return Promise.reject(cancelled());
    if (!running) {
      const callers = new Set<Caller>();
      const stop = new AbortController();
      const task = work({
        signal: stop.signal,
        onProgress: (p) => {
          for (const c of [...callers]) {
            try {
              c.tell?.(p);
            } catch (e) {
              c.leave(e);
            }
          }
        },
      });
      const mine = { task, callers, stop };
      running = mine;
      const forget = (): void => {
        if (running === mine) running = undefined;
      };
      task.then((r) => {
        if (!keep(r)) forget();
      }, forget);
    }
    const { task, callers, stop } = running;
    return new Promise<T>((resolve, reject) => {
      const onAbort = (): void => me.leave(cancelled());
      const done = (): void => {
        callers.delete(me);
        signal?.removeEventListener("abort", onAbort);
      };
      const me: Caller = {
        tell: onProgress,
        leave: (why) => {
          done();
          reject(why as Error);
          if (callers.size) return;
          // El que llame después empieza de nuevo, sin esperar a que este termine de frenar.
          if (running?.task === task) running = undefined;
          stop.abort();
        },
      };
      callers.add(me);
      signal?.addEventListener("abort", onAbort, { once: true });
      task.then(
        (r) => (done(), resolve(r)),
        (e: unknown) => (done(), reject(e as Error)),
      );
    });
  };
}

/** Con qué se vuelve a armar la misma lista: los papeles si llevaba códigos, o qué se hizo con los nombres repetidos. */
interface Again {
  readonly repeated?: SealOptions["repeated"] | undefined;
  readonly tickets?: readonly Ticket[] | undefined;
}

/** La misma gente sola no alcanza si se dijo qué hacer con los nombres repetidos, y con códigos no sirve: serían otros. */
const howToResume = ({ repeated, tickets }: Again): string =>
  tickets ? "resume(transaction, { tickets }), with the tickets of this error," : `resume(transaction, { people${repeated ? `, repeated: "${repeated}"` : ""} })`;

/** El mismo error, con otra cosa para hacer. */
const withFix = (e: TinkazoError, fix: string, details: Record<string, unknown> = {}): TinkazoError => new TinkazoError(e.code, e.message, fix, { ...e.details, ...details }, e.cause);

/** Falló al grabar el resultado. Acá la lista ya está sellada: leer solo que no se mandó nada invita a sellarla de nuevo. */
const notRecordedYet = (e: TinkazoError, first: string, id: string, again: string): TinkazoError =>
  new TinkazoError(
    e.code,
    `${e.message} The result of draw ${id} was not recorded.`,
    `The list is still sealed and the winners cannot change, so do not seal it again. ${first}, and call ${again} again.`,
    { ...e.details, id },
    e.cause,
  );

/** El grifo no le dio saldo a la cuenta descartable. */
const noTestMoney = (): TinkazoError => new TinkazoError("account-not-ready", "The test network gave no money to the account that records the result.", "Try again in a minute, or pass a signer.");

/**
 * Si quien firma devolvió otra cosa que lo que se le pidió. Una que cambió la comisión o los plazos tiene otro número, así que por el de la
 * que se pidió no se la encuentra. Quien paga no puede cambiar la de adentro, y esa se busca siempre por su número.
 */
const changedIt = (e: TinkazoError): boolean => e.details.reason === "other-transaction" && e.details.who !== "feePayer";

const howToLook = ({ repeated, tickets }: Again): string => (tickets ? "earlier(tickets), with the tickets of this error," : `earlier(people${repeated ? `, { repeated: "${repeated}" }` : ""})`);

/** Quien firma o quien paga falló con la transacción en la mano, y no se llegó a saber si la mandó. */
const notSignedWell = (transaction: string, e: TinkazoError, again: Again): TinkazoError => {
  const who = e.details.who === "feePayer" ? "feePayer" : "the signer";
  // Con una firma que sí volvió, lo que falló es que la red no tomó el sello que se mandó desde acá.
  const sent = e.code === "signer-failed" ? `This package did not send the seal. If ${who} did,` : `The network turned down the seal this package sent. If ${who} sent it too,`;
  const find = changedIt(e)
    ? `it may have gone in as another transaction, so resume(transaction) would not find it. Wait two minutes and look for a new draw with ${howToLook(again)} before sealing the same list again.`
    : `it may have gone in: find out with ${howToResume(again)} before sealing the same list again.`;
  return withTickets(
    withFix(e, `${e.fix} ${sent} ${find}`, { transaction, ...(again.repeated ? { repeated: again.repeated } : {}) }),
    again.tickets,
  );
};

const unconfirmed = (transaction: string, cause: unknown, { id, ...again }: Again & { id?: string | undefined }): TinkazoError =>
  withTickets(
    new TinkazoError(
      "seal-unconfirmed",
      id ? `The list was sealed in draw ${id}, and the network stopped answering before it could be read.` : "The network stopped answering before it said if the seal went in, so it may have.",
      `Do not seal the same list again yet. Call ${howToResume(again)} when the connection is back.`,
      { transaction, ...(id ? { id } : {}), ...(again.repeated ? { repeated: again.repeated } : {}) },
      cause,
    ),
    again.tickets,
  );
