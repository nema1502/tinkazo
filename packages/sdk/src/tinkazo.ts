import { decompressG1, verifyRound } from "../../../src/protocol/drand";
import { PROOF_VERSION, type Proof } from "../../../src/protocol/proof";
import { QUICKNET, bytesToHex, hexToBytes, randomnessOf, roundTime, roundUrl, targetRound } from "../../../src/protocol/quicknet";
import { listHash } from "../../../src/protocol/canonical";
import { select } from "../../../src/protocol/select";
import type { Resultado, Sello } from "../../../src/protocol/verificacion";
import { StrKey } from "@stellar/stellar-sdk";
import { contar, cierraComoReparto } from "../../../src/participaciones";
import { turnPrize } from "../../../src/modos/turnos";
import deployments from "../../../src/stellar/deployments.json";
import { topeDeLaRed } from "../../../src/stellar/config";
import { Chain, ContractRefusal, arg, networkDown } from "./chain";
import { systemClock, type Clock } from "./clock";
import { askRelay } from "./deadline";
import { sealsOf } from "./earlier";
import { TinkazoError, cancelled, isTinkazoError, onlyKnownOptions, throwIfCancelled } from "./errors";
import { preparePeople, type PreparedList } from "./people";
import { readReceipt, receiptLink } from "./receipt";
import { applyRule, endsLikeRule, makeRule, readRule } from "./rule";
import { signsAtOnce, throwawaySigner } from "./signers";
import type { ConnectOptions, DrawOptions, DrawResult, EarlierDraw, Network, People, SealOptions, SealedDraw, Signer, Verification } from "./types";
import { placed, verifyReceipt } from "./verify";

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
/** Lo que se suma cuando firma una persona: lo que tiene para leer la ventana de su billetera y aprobar. */
const TO_APPROVE = 90;
/** Cuánto se insiste con el número público antes de decir que no llegó. */
const NUMBER_MS = 90_000;
/** El contrato no acepta un sello con menos margen que este. */
const CONTRACT_LEAD = 30;
const MAX_WHAT_BYTES = 160;

const SEAL_OPTIONS = ["what", "people", "winners", "alternates", "order", "sameCanWinTwice", "repeated", "language", "signal"] as const;

const wholeNumber = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** @internal Lo que solo usan las pruebas: no viaja en los tipos del paquete. */
interface Internals {
  clock?: Clock;
}

/** Sin opciones, o con `null` en su lugar, es lo mismo que no pasar ninguna. */
const given = <T extends object>(options: T | null | undefined): T => options ?? ({} as T);

export class Tinkazo {
  /** Lo de adentro va en campos privados de verdad: mostrar el objeto en la consola no enseña el firmante. */
  readonly #chain: Chain;
  readonly #signer: Signer;
  readonly #address: string;
  readonly #language: "es" | "en";
  /** Firma lo que pasó quien integra, que puede ser una persona con su billetera: se le da tiempo, y no se le pide otra firma sin decirle. */
  readonly #byHand: boolean;
  /** Cuándo termina lo último que se está mandando con esta cuenta. */
  #turn: Promise<void> = Promise.resolve();

  private constructor(chain: Chain, signer: Signer, address: string, language: "es" | "en") {
    this.#chain = chain;
    this.#signer = signer;
    this.#address = address;
    this.#language = language;
    this.#byHand = !signsAtOnce(signer);
  }

  /** Gets ready to seal draws. On the test network it needs nothing: without a signer it creates a throwaway account. */
  static connect(options?: ConnectOptions): Promise<Tinkazo>;
  /** @internal */
  static connect(options: ConnectOptions | undefined, internals: Internals): Promise<Tinkazo>;
  static async connect(op?: ConnectOptions, internals: Internals = {}): Promise<Tinkazo> {
    const options = given(op);
    onlyKnownOptions(options, ["network", "signer", "language", "fetch"], "connect()");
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
    const signer = options.signer ?? throwawaySigner();
    let address: unknown;
    try {
      const said = await signer.getAddress();
      address = typeof said === "string" ? said : said?.address;
    } catch (e) {
      // Lo más común: la persona no le dio permiso a la página en su billetera.
      if (isTinkazoError(e)) throw e;
      throw new TinkazoError("signer-failed", "The signer did not say which account it signs with.", "If it is a wallet, ask the person to unlock it and to allow this page, and try again. Nothing was sent.", {}, e);
    }
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
      throw new TinkazoError("signer-failed", "getAddress() did not give a Stellar account.", "It has to be the address that starts with G, whole and with no typos.");
    }
    if (!options.signer) await chain.fund(address);
    return new Tinkazo(chain, signer, address, options.language ?? "en");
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

  /** The account that signs. */
  get address(): string {
    return this.#address;
  }

  /** The most places one draw can have on this network. */
  get maxPlaces(): number {
    return topeDeLaRed(deployments[this.network]);
  }

  /** @internal Revisa un pedido sin mandar nada: falla con lo mismo con que fallaría `seal`. */
  review(options: SealOptions): void {
    onlyKnownOptions(options, SEAL_OPTIONS, "seal()");
    this.#describe(options, preparePeople(options.people, options.repeated));
  }

  /**
   * Seals the list: from here on nobody can change it, and the number that decides does not exist yet.
   * Every seal is public and stays on the network in order.
   */
  seal(options: SealOptions): Promise<SealedDraw>;
  /** @internal `onSending` avisa justo antes de mandar: desde ahí el sello puede entrar, aunque después algo falle. */
  seal(options: SealOptions, internals: { onSending?: () => void }): Promise<SealedDraw>;
  async seal(options: SealOptions, internals: { onSending?: () => void } = {}): Promise<SealedDraw> {
    if (!options || typeof options !== "object") throw new TinkazoError("option-invalid", "seal() takes an object.", "Pass what, people and winners.");
    onlyKnownOptions(options, SEAL_OPTIONS, "seal()");
    const list = preparePeople(options.people, options.repeated);
    const { meta, places } = this.#describe(options, list);
    const { signal } = options;
    const chain = this.#chain;
    await chain.syncClock(signal);

    for (let i = 0; ; i++) {
      const last = i === LEADS.length - 1;
      // Lo que se mandó y puede haber entrado. Mientras tenga algo, todo error que salga de acá lleva la transacción: sin ella, quien
      // llama no tiene con qué retomar y el camino natural es sellar la misma lista otra vez.
      let hash: string | undefined;
      let id: string | undefined;
      const { repeated } = options;
      try {
        const sent = await this.#inTurn(signal, () => {
          // La ronda se elige cuando le toca: esperando el turno, la de antes ya podría estar encima.
          const round = targetRound(chain.now(), (LEADS[Math.min(i, LEADS.length - 1)] as number) + (this.#byHand ? TO_APPROVE : 0));
          return chain.invoke({
            method: "seal",
            args: [arg.address(this.#address), arg.bytes(list.hash), arg.u32(list.lines.length), arg.u32(places), arg.u64(round), arg.text(meta)],
            signer: this.#signer,
            address: this.#address,
            until: roundTime(round) - CONTRACT_LEAD,
            signal,
            onSending: (h) => {
              hash = h;
              internals.onSending?.();
            },
          });
        });
        const { outcome } = sent;
        if (outcome.estado === "entro") {
          id = this.#idOf(outcome.valor, sent.hash, repeated);
          const seal = await this.#readSeal(id, signal);
          return await this.#sealed(seal, list, sent.hash);
        }
        if (outcome.estado === "sin-respuesta") throw unconfirmed(sent.hash, outcome.error, { repeated });
        // Falló, se rechazó o venció: se sabe que no entró, así que se puede sellar de nuevo sin dejar dos.
        hash = undefined;
        if (this.#byHand && outcome.estado === "vencida") {
          throw new TinkazoError("seal-rejected", "The signature took too long, so the seal expired. Nothing was sealed.", `Call seal() again, and approve it in the wallet within ${TO_APPROVE} seconds.`, { reason: "signed-late" });
        }
        if (last || this.#byHand) throw new TinkazoError("seal-rejected", "The network did not take the seal.", "Nothing was sealed. Try again in a minute.", { reason: outcome.estado === "rechazada" ? outcome.codigo : outcome.estado });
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
        const sent = { transaction: hash, ...(id ? { id } : {}), ...(repeated ? { repeated } : {}) };
        if (isTinkazoError(e) && e.code === "cancelled") {
          throw new TinkazoError("cancelled", "It was cancelled while the seal was on its way, so it may have gone in.", `Find out with ${howToResume(repeated)} before sealing the same list again.`, sent);
        }
        throw isTinkazoError(e) && e.code === "seal-unconfirmed" ? e : unconfirmed(hash, e, { id, repeated });
      }
    }
  }

  /**
   * Picks up a draw that is already sealed: by its receipt, or by its id or its transaction together with the same people.
   * The network only holds a fingerprint of the list, so the names have to come from you.
   */
  async resume(draw: string | number, op?: { people?: People; repeated?: "error" | "once" | "add"; signal?: AbortSignal }): Promise<SealedDraw> {
    const options = given(op);
    onlyKnownOptions(options, ["people", "repeated", "signal"], "resume()");
    const { signal } = options;
    let ref = String(draw).trim();
    let list: PreparedList | { lines: string[]; hashHex: string } | undefined;
    let transaction: string | undefined;
    if (options.people) list = preparePeople(options.people, options.repeated);
    if (!/^(\d{1,20}|[0-9a-f]{64})$/i.test(ref)) {
      const proof = await readReceipt(ref);
      if (proof.contract !== this.#chain.contract.contractId || !proof.id) {
        throw new TinkazoError("draw-not-found", "That receipt is not from a draw sealed on this network.", "Check it with Tinkazo.verify().");
      }
      ref = proof.id;
      transaction = proof.stx;
      list ??= { lines: proof.names, hashHex: hashOf(proof.names) };
    }
    if (!list) {
      throw new TinkazoError("option-invalid", "To pick up a draw by its id, pass the same people.", "resume(id, { people }), or resume(receipt), which carries the list.");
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
      ref = this.#idOf(t.value, transaction, options.repeated);
    }
    const seal = await this.#readSeal(ref, signal, 1);
    if (seal.listHash !== list.hashHex) {
      throw new TinkazoError("list-mismatch", "These are not the people that were sealed in that draw.", "Pass the list exactly as it was when it was sealed.", { id: ref });
    }
    return this.#sealed(seal, list, transaction);
  }

  /**
   * Draws of this very same list that this package already sealed, from any account, among the latest ones on the network.
   * One list sealed over and over until somebody likes the result shows up here. One sealed at tinkazo.app or by another program
   * shows up only if its list was in the order this package uses.
   */
  async earlier(people: People, op?: { repeated?: "error" | "once" | "add" }): Promise<EarlierDraw[]> {
    const options = given(op);
    onlyKnownOptions(options, ["repeated"], "earlier()");
    return sealsOf(this.#chain, preparePeople(people, options.repeated).hashHex);
  }

  /**
   * De a una por vez: dos transacciones de la misma cuenta armadas juntas llevan el mismo número de orden, y la red toma una sola. Quien
   * cancela mientras espera se va enseguida, sin adelantar a nadie.
   */
  async #inTurn<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
    const before = this.#turn;
    let done!: () => void;
    const mine = new Promise<void>((resolve) => (done = resolve));
    this.#turn = before.then(() => mine);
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
  #describe(o: SealOptions, list: PreparedList): { meta: string; places: number } {
    const order = o.order === true;
    const language = o.language ?? this.#language;
    checkLanguage(o.language);
    let what = typeof o.what === "string" ? o.what.normalize("NFC").replace(/\s+/g, " ").trim() : "";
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
    if (order) what = turnPrize(what, language === "es" ? "Turnos" : "Turns", MAX_WHAT_BYTES);
    const meta = what + rule.note;
    const bytes = new TextEncoder().encode(meta).length;
    if (bytes > MAX_WHAT_BYTES) {
      const room = MAX_WHAT_BYTES - (bytes - new TextEncoder().encode(what).length);
      throw new TinkazoError("what-invalid", `what is too long: there is room for about ${room} characters.`, "Make it shorter.", { room });
    }
    return { meta, places: rule.places };
  }

  #idOf(value: unknown, transaction: string, repeated?: Repeated): string {
    if (typeof value === "bigint" || wholeNumber(value)) return String(value);
    throw unconfirmed(transaction, new Error("no draw number"), { repeated });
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

  async #sealed(seal: Sello, list: { lines: string[] }, transaction: string | undefined): Promise<SealedDraw> {
    const { lines } = list;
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
      ...(transaction ? { stx: transaction } : {}),
    };
    // Dos llamadas a la vez son el mismo sorteo: comparten la espera. Si falla, se puede volver a llamar.
    const draw = shared<DrawResult>((options) => this.#draw(seal, proof, options));
    return Object.freeze({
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
      draw: async (op?: DrawOptions): Promise<DrawResult> => {
        const options = given(op);
        onlyKnownOptions(options, ["signal", "onProgress"], "draw()");
        return draw(options);
      },
    });
  }

  async #draw(seal: Sello, proof: Proof, options: DrawOptions): Promise<DrawResult> {
    const { signal, onProgress } = options;
    const chain = this.#chain;
    const at = roundTime(seal.round);
    // Retomado, nadie miró todavía la hora de la red. Si ahora no contesta, se espera igual: hace falta recién cuando sale el número.
    await chain.syncClock(signal).catch((e: unknown) => {
      if (signal?.aborted) throw e;
    });
    const left = (): number => Math.max(0, at - chain.now());
    while (left() > 0) {
      onProgress?.({ step: "waiting", secondsLeft: left() });
      await chain.clock.sleep(Math.min(5, left()) * 1_000, signal);
    }
    onProgress?.({ step: "number", secondsLeft: 0 });
    const signature = await this.#number(seal.round, signal);

    onProgress?.({ step: "recording", secondsLeft: 0 });
    const { result, transaction } = await this.#record(seal, signature, signal);

    // El contrato hizo la cuenta. Se hace otra vez acá, con el código del protocolo: si no dan lo mismo, no hay ganadores.
    const seed = randomnessOf(signature);
    const selected = select(seed, hexToBytes(seal.listHash), seal.count, seal.numWinners);
    if (result.signature !== signature || result.randomness !== bytesToHex(seed) || result.winners.length !== selected.length || result.winners.some((w, i) => w !== selected[i])) {
      throw new TinkazoError("result-mismatch", "The result on the network is not the one the math gives.", "Do not announce anyone. Report it with the id of the draw.", { id: seal.id });
    }
    const { winners, alternates } = applyRule(proof.names, selected, readRule(seal.meta, seal.numWinners));
    return Object.freeze({
      id: seal.id,
      network: this.network,
      what: readRule(seal.meta, seal.numWinners).what,
      winners: placed(winners),
      alternates: placed(alternates),
      receipt: await receiptLink({ ...proof, signature, ...(transaction ? { dtx: transaction } : {}) }, seal.numWinners),
      round: { number: seal.round, url: roundUrl(seal.round) },
      transaction,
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
  async #record(seal: Sello, signature: string, signal: AbortSignal | undefined): Promise<{ result: Resultado; transaction: string | undefined }> {
    const chain = this.#chain;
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
        const sent = await this.#inTurn(signal, () =>
          chain.invoke({
            method: "draw",
            args: [arg.u64(seal.id), arg.bytes(decompressG1(signature))],
            signer: this.#signer,
            address: this.#address,
            until: chain.now() + 60 + (this.#byHand ? TO_APPROVE : 0),
            signal,
          }),
        );
        if (sent.outcome.estado === "sin-respuesta") throw networkDown(sent.outcome.error);
        const result = await read(sent.outcome.estado === "entro" ? 8 : 2);
        if (result) return { result, transaction: sent.outcome.estado === "entro" ? sent.hash : undefined };
        reason = sent.outcome.estado;
        if (this.#byHand && reason === "vencida") {
          throw new TinkazoError(
            "draw-rejected",
            "The signature took too long, so the result was not recorded.",
            `The list is still sealed and the winners cannot change. Call draw() again, and approve it in the wallet within ${TO_APPROVE} seconds.`,
            { id: seal.id, reason: "signed-late" },
          );
        }
        if (this.#byHand) break;
        // No entró: puede ser que venciera por el reloj de esta máquina.
        await chain.syncClock(signal);
      } catch (e) {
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
    throw new TinkazoError("draw-rejected", "The result could not be recorded on the network.", "The list is still sealed and the winners cannot change. Call draw() again.", { id: seal.id, reason });
  }
}

const hashOf = (names: string[]): string => bytesToHex(listHash(names));

const checkLanguage = (language: unknown): void => {
  if (language !== undefined && language !== "es" && language !== "en") throw new TinkazoError("option-invalid", 'language is "es" or "en".', "Leave it out to use the usual one.");
};

/**
 * Un trabajo entre todos los que lo piden a la vez. Cada quien se va cuando quiere, con su propia señal y sin cortar a los demás: el
 * trabajo se frena recién cuando no queda nadie esperándolo. En un servicio, uno que cierra la página no le corta el sorteo al resto.
 */
function shared<T>(work: (options: DrawOptions) => Promise<T>): (options: DrawOptions) => Promise<T> {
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
      task.catch(() => {
        if (running === mine) running = undefined;
      });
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

type Repeated = SealOptions["repeated"];

/** Con qué se retoma: la misma gente sola no alcanza si se dijo qué hacer con los nombres repetidos. */
const howToResume = (repeated: Repeated): string => `resume(transaction, { people${repeated ? `, repeated: "${repeated}"` : ""} })`;

const unconfirmed = (transaction: string, cause: unknown, { id, repeated }: { id?: string | undefined; repeated?: Repeated }): TinkazoError =>
  new TinkazoError(
    "seal-unconfirmed",
    id ? `The list was sealed in draw ${id}, and the network stopped answering before it could be read.` : "The seal was sent and the network stopped answering, so it may have gone in.",
    `Do not seal the same list again yet. Call ${howToResume(repeated)} when the connection is back.`,
    { transaction, ...(id ? { id } : {}), ...(repeated ? { repeated } : {}) },
    cause,
  );
