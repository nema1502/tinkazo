import { createHash } from "node:crypto";
import { nameKey } from "../../../src/ui/csv";
import { Chain, officialContract } from "../../sdk/src/chain";
import { systemClock, type Clock } from "../../sdk/src/clock";
import { TinkazoError, isTinkazoError, onlyKnownOptions, onlyTrueOrFalse, throwIfCancelled } from "../../sdk/src/errors";
import { preparePeople, type PreparedList } from "../../sdk/src/people";
import { formOf, personKey, readName, type PersonName } from "../../sdk/src/person";
import { makeRule } from "../../sdk/src/rule";
import { Tinkazo } from "../../sdk/src/tinkazo";
import type { DrawResult, EarlierDraw, Person, SealOptions, SealedDraw } from "../../sdk/src/types";
import { nombreDePersona } from "../../../src/participaciones";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { Approvals, requestCode, systemLanguage, type Request } from "./approvals";
import { heavierOf } from "./chances";
import { MAX_DRAWS, MOST_REFUSED, RepeatGuard, listedForAssistant, reaches, readReason, sameAsk, sameCrowd, sameText, someoneAgain, visibleText, withReason, type Asked, type Before, type Crowd } from "./guard";
import { asTheSiteReads, giveChances, inTheFile, readList, rows, type Where } from "./lists";
import { badOption, problem } from "./problems";
import { canSave, isOf, receiptsOf, saveList, saveReceipt, type SavedReceipt } from "./receipts";
import { STELLAR, stellarOperation } from "./stellar";

/**
 * Lo que el programita puede pedir, y lo que se recuerda entre un programa y otro.
 *
 * De este lado están las listas, la cuenta que sella y los comprobantes. Al otro lado solo cruza lo que devuelve cada operación:
 * cantidades, el número del sorteo, el nombre de un archivo y quiénes salieron en un sorteo que ya se hizo.
 */

export const OPERATIONS = { tinkazo: ["list", "seal", "draw", "resume", "open"], stellar: STELLAR } as const;

export interface SessionOptions {
  /** La carpeta que la persona abrió: de ahí se leen las listas y ahí quedan los comprobantes. */
  readonly folder: string;
  readonly approvals?: Approvals;
  readonly fetch?: typeof fetch;
  readonly clock?: Clock;
  /** El comando con que la persona aprueba, tal como se abrió este programa. */
  readonly approveWith?: string;
  /** En qué idioma se le habla a la persona si el asistente no dice otro. El de la computadora, si falta. */
  readonly language?: "es" | "en";
}

interface StoredList {
  readonly people: Person[];
  readonly rows: Crowd["rows"];
  readonly serial?: Crowd["serial"];
  /** De qué lectura salió: el mismo archivo, con la misma gente y las mismas chances. Falta si la escribió el asistente. */
  readonly read?: string;
  /** En qué renglón del archivo está cada persona. Falta si no salió de uno, o si no se pudo saber. */
  readonly where?: Where | undefined;
  /** La escribió el asistente en el programa, no salió de un archivo. */
  readonly written: boolean;
  /** Lo que la persona tiene que mirar de este archivo antes de sellar, si hay algo. */
  readonly look?: { readonly id: string; readonly note: string } | undefined;
}

interface Kept {
  readonly sealed: SealedDraw;
  readonly language: "es" | "en";
  /** Falta si no se pudo guardar: el sorteo vale igual, y se prueba de nuevo cada vez que se lo pide. */
  receiptFile?: string | undefined;
  result?: DrawResult;
  /** Los nombres los escribió el asistente: que hayan salido no dice que estén en otra lista. */
  readonly written: boolean;
  /** Se retomó por su número y en la carpeta no había un comprobante: puede ser de otra persona, y se dice cada vez. */
  readonly stranger: boolean;
  /** El pedido con que se hizo, para reconocerlo si vuelve igual. */
  readonly ask?: string;
}

/** Un sello que se mandó y no se supo si entró, con lo que hace falta para averiguarlo. */
interface Unsure {
  readonly transaction: string;
  readonly crowd: Crowd;
  readonly people: Person[];
  readonly repeated: SealOptions["repeated"];
  readonly language: "es" | "en";
  readonly ask: string;
  /** Desde cuándo, si no está, es que no entró. */
  readonly until: number;
}

/** Un programa corriendo: por dónde se le cuenta a la persona cómo va, y el permiso que le quedó faltando. */
export interface Run {
  readonly onProgress?: (message: string, secondsLeft: number) => void;
  wanted?: Request;
  /** Lo que este programa selló o sorteó recién, por su número. Si después falla, se dice igual: la persona lo está esperando. */
  readonly made?: Map<string, () => Made>;
  /** Los avisos de las listas que leyó, por lo que los identifica. Viajan con la respuesta, los devuelva el programa o no. */
  readonly notes?: Map<string, string>;
}

/** Un sorteo de este programa. Con `secondsLeft` está sellado y todavía no salió nadie: es lo que falta para el número público. */
export interface Made {
  readonly id: string;
  readonly what: string;
  readonly secondsLeft?: number;
  readonly note: string;
}

const NOT_SAVED = "The receipt could not be saved in the folder. The draw stands. Ask the person to make room or to allow writing there, and call draw() on it again: it saves the receipt and gives the same people.";
const CANNOT_SAVE = ["Nothing can be saved in the folder, so the receipt would be lost.", "Ask the person to allow writing in that folder, or to open this server with another one."] as const;
const STRANGER = "There was no receipt of this draw in the folder, so someone else may have sealed it. Tell the person before announcing anyone: only they know if it is theirs.";
const ONLY_THE_OTHERS = "Tell them that a list without the people who were already in a draw can be sealed.";
const PRACTICE = "Test network: free, for trying it out. Do not promise real prizes with it.";
const SEAL_OPTIONS = ["what", "people", "winners", "alternates", "order", "sameCanWinTwice", "repeated", "language", "reason"] as const;

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const optionsOf = (x: unknown, where: string): Record<string, unknown> => {
  if (x === undefined || x === null) return {};
  if (!isObject(x)) throw badOption(`${where} takes an object with its options.`, "Use search to see an example.");
  return x;
};

/** La lista lista para sellar. Lo que está mal se dice con el renglón del archivo: la persona no ve la lista como la ve el programa. */
function prepare(list: StoredList, repeated?: SealOptions["repeated"]): PreparedList {
  try {
    return preparePeople(list.people, repeated);
  } catch (e) {
    const at = isTinkazoError(e) ? e.details.positions : undefined;
    if (!list.where || !isTinkazoError(e) || !Array.isArray(at)) throw e;
    throw new TinkazoError(e.code, e.message.replace(/Check position .*$/, `Check ${inTheFile(list.where, at as number[])}.`), e.fix, { ...e.details });
  }
}

export class Session {
  readonly guard = new RepeatGuard();
  readonly approvals: Approvals;
  private readonly lists = new Map<string, StoredList>();
  private readonly draws = new Map<string, Kept>();
  /** Las listas que al leerlas no tenían a nadie de un sorteo de antes. Con cada sorteo que se hace eso puede cambiar. */
  private readonly clear = new Map<string, { readonly file: string; readonly crowd: Crowd; readonly read: string | undefined }>();
  /** La gente para la que la persona ya dijo que no. No se le vuelve a preguntar, tampoco con otras chances o cambiando a alguien. */
  private refused: Asked[] = [];
  /** Los pedidos que esperan la respuesta de la persona: entre quiénes, y cuándo se le preguntó. */
  private readonly asked = new Map<string, Asked & { readonly at: number }>();
  /** Sellos que se mandaron y no se supo si entraron. Mientras haya uno entre esta gente no se sella otro, se pida como se pida. */
  private unsure: Unsure[] = [];
  private connected: Promise<Tinkazo> | undefined;
  /** Los avisos que ya le llegaron al asistente en la respuesta de un programa que terminó. */
  private readonly told = new Set<string>();

  constructor(private readonly options: SessionOptions) {
    this.approvals = options.approvals ?? new Approvals();
  }

  private languageOf(x: unknown): "es" | "en" {
    return x === "es" || x === "en" ? x : (this.options.language ?? systemLanguage());
  }

  /** Lo que contesta la caja (sandbox.ts), para un programa. */
  host(run: Run): (operation: string, data: unknown, signal: AbortSignal) => Promise<unknown> {
    return async (operation, data, signal) => {
      const [first, second] = Array.isArray(data) ? (data as unknown[]) : [];
      switch (operation) {
        case "tinkazo.list":
          return this.list(first, second, run);
        case "tinkazo.seal":
          return this.guard.oneAtATime(() => this.seal(optionsOf(first, "seal()"), run, signal));
        case "tinkazo.draw":
          return this.draw(String(first), run, signal);
        case "tinkazo.resume":
          return this.guard.oneAtATime(() => this.resume(first, optionsOf(second, "resume()"), signal));
        case "tinkazo.open":
          return this.open(optionsOf(first, "open()"));
        default:
          if (operation.startsWith("stellar.")) return stellarOperation(operation.slice(8), first, second, { ...(this.options.fetch ? { fetch: this.options.fetch } : {}), ...(this.options.clock ? { clock: this.options.clock } : {}), signal });
          throw badOption("There is no such operation.", "Use search to see what there is.");
      }
    };
  }

  /** Los avisos de las listas que leyó un programa, para la respuesta. Desde acá se pueden sellar: ya se dijo lo que tienen. */
  tell(run: Run): string[] {
    for (const look of run.notes?.keys() ?? []) this.told.add(look);
    return [...new Set(run.notes?.values())];
  }

  /** La persona contestó que sí o que no a un pedido que se hizo acá. Una respuesta a otra cosa no vale. */
  async answer(code: string, yes: boolean): Promise<void> {
    const asked = this.asked.get(code);
    if (!asked) return;
    this.asked.delete(code);
    if (yes) await this.approvals.approve(code);
    else {
      await this.approvals.refuse({ code, at: asked.at });
      await this.approvals.wasRefused(code);
      this.refused.push(asked);
    }
  }

  private tinkazo(): Promise<Tinkazo> {
    this.connected ??= Tinkazo.connect(this.options.fetch ? { fetch: this.options.fetch } : {}, this.options.clock ? { clock: this.options.clock } : {}).catch((e: unknown) => {
      this.connected = undefined;
      throw e;
    });
    return this.connected;
  }

  private async list(file: unknown, given: unknown, run: Run): Promise<unknown> {
    const options = optionsOf(given, "list()");
    const read = await readList(this.options.folder, file, options);
    const saves = await canSave(this.options.folder);
    await this.hearRefusals();
    // Desde acá no se espera nada: con una espera entre elegir el número de la lista y guardarla, dos leídas a la vez quedaban con el
    // mismo, y se sellaba la gente de la otra.
    const { all, unproven } = this.winnersOf(options.without);
    // Cuántos quedan dice cuáles estaban.
    this.guard.lookupWritten(unproven.map(readName), this.cameOut());
    const out = new Set(all.map(personKey));
    const kept = read.people.map((p, i) => ({ p, row: read.rows[i] as string[], line: read.where?.lines[i] ?? 0 })).filter(({ p }) => !out.has(personKey(p.name)));
    if (!kept.length) throw new TinkazoError("list-empty", "Nobody is left on the list.", "Leave without out, or use another list.");
    const people = giveChances(
      kept.map(({ p }) => p),
      options.chances,
      (name) => this.guard.lookup(name),
    );
    const id = `list-${this.lists.size + 1}`;
    const stored: StoredList = { people, read: sha256([read.path, people]), rows: new Map(kept.flatMap(({ p, row }) => row.map((cell) => [cell, personKey(p.name)] as const))), serial: read.serial, where: read.where && { ...read.where, lines: kept.map(({ line }) => line) }, written: false };
    const about = [...(read.note ? [read.note] : []), ...whatStops(stored)].join(" ");
    // Es el mismo aviso si dice lo mismo de la misma gente: con el archivo corregido se mira de nuevo.
    const look = about ? { id: sha256([read.path, about, read.people]), note: `${String(file)}: ${about}` } : undefined;
    this.lists.set(id, { ...stored, look });
    if (look && !this.told.has(look.id)) run.notes?.set(look.id, look.note);
    // Lo de la carpeta no se pregunta: no hay respuesta que lo arregle, y al sellar frena con su propio error.
    const crowd: Crowd = { names: people.map((p) => readName(p.name)), rows: stored.rows, serial: stored.serial, written: false };
    const before = this.drawnBefore(crowd);
    if (!before.length) this.clear.set(id, { file: String(file), crowd, read: stored.read });
    const note = [about, ...(saves ? [] : CANNOT_SAVE), ...before].filter(Boolean).join(" ");
    // La cuenta que sella se va preparando desde ahora, y no cuando se pide sortear. Si falla, se prueba de nuevo al sellar.
    void this.tinkazo().catch(() => undefined);
    return {
      list: id,
      count: people.length,
      entries: people.reduce((sum, p) => sum + (p.entries ?? 1), 0),
      column: read.column,
      ...(note ? { note } : {}),
    };
  }

  /**
   * Que alguien de esta lista ya estuvo en un sorteo, dicho al leerla: al pedir otro hay que contestar una pregunta, quizá con gente
   * esperando. Si ya dijo que no, no va a haber otra pregunta, y eso también se dice acá. Solo con lo que ya se sabe. De los sorteos y los
   * pedidos con nombres escritos no se dice nada: contestaría gratis si están.
   */
  private drawnBefore(crowd: Crowd, withWinners = false): string[] {
    const before = this.guard.beforeFromFiles(crowd);
    if (!before.length) return [];
    const no = this.saidNo({ crowd, again: this.guard.again(crowd, before) }, this.refused.filter((other) => !other.crowd.written));
    const next = no ? `${no} Do not ask again. ${ONLY_THE_OTHERS}` : `Another draw with them needs a reason, and the person has to approve it: ${withWinners ? "say first who came out, and tell them this after that, before the next draw" : "tell them now, not at the moment of the draw"}.`;
    return [`There are people here who were already in a draw: ${listedForAssistant(before)}. ${next}`];
  }

  /**
   * Las listas que ya estaban leídas, después de un sorteo: si con él quedaron con gente que ya participó, se dice junto con quién ganó, y
   * no cuando se pida el que sigue. Primero va quién ganó, que es lo que la gente está esperando.
   */
  private async nowDrawn(run: Run): Promise<void> {
    await this.hearRefusals();
    for (const [id, { file, crowd }] of [...this.clear]) {
      const [note] = this.drawnBefore(crowd, true);
      if (!note) continue;
      this.clear.delete(id);
      run.notes?.set(id, `${file}: ${note}`);
    }
  }

  /** De la lista que se selló no se avisa nada al sortearla: nadie pidió otro. Otro archivo con la misma gente, o el mismo con otras chances, sí es otro. */
  private nowSealed({ read }: StoredList): void {
    if (read !== undefined) for (const [id, other] of [...this.clear]) if (other.read === read) this.clear.delete(id);
  }

  /** Lo mismo con uno retomado por su número: no se sabe de qué archivo salió, así que vale cualquier lista que se selle igual. */
  private nowResumed(listHash: string): void {
    for (const id of [...this.clear.keys()]) if (sealsAs(this.lists.get(id)?.people ?? [], listHash)) this.clear.delete(id);
  }

  /** Quiénes ganaron en sorteos de acá, para dejarlos afuera del que sigue. `unproven` son los de una lista que escribió el asistente. */
  private winnersOf(without: unknown): { all: string[]; unproven: string[] } {
    if (without === undefined) return { all: [], unproven: [] };
    // El mismo número mil veces es una vez: repetido, armaba mil listas de nombres fuera de los topes de la caja.
    const ids = [...new Set((Array.isArray(without) ? (without as unknown[]) : [without]).map(String))];
    if (ids.length > MAX_DRAWS) throw badOption(`without takes up to ${MAX_DRAWS} draws.`, "Pass each number once.");
    const won = ids.map((id) => {
      const kept = this.draws.get(id);
      if (!kept?.result) throw badOption("without takes the number of a draw that was already done here.", "Finish it first, or pick it up with tinkazo.resume(id) and draw().");
      return { names: kept.result.winners.map((w) => w.name), written: kept.written };
    });
    return { all: won.flatMap((w) => w.names), unproven: won.flatMap((w) => (w.written ? w.names : [])) };
  }

  private peopleOf(given: unknown): StoredList {
    if (isObject(given) && typeof given.list === "string") {
      const stored = this.lists.get(given.list);
      if (!stored) throw badOption("That list is not open any more.", "Read it again with tinkazo.list().");
      return stored;
    }
    if (!Array.isArray(given)) throw badOption("people is what tinkazo.list() returned, or an array of names.", 'For example people: await tinkazo.list("guests.csv").');
    // Con identificadores inventados en cada pedido, la misma gente parecería otra.
    if (given.some((p) => isObject(p) && "id" in p)) throw badOption("Here a person takes only name and entries.", 'For example { name: "Ana", entries: 3 }.');
    return { people: (given as unknown[]).map((p) => (typeof p === "string" ? { name: p } : (p as Person))), rows: new Map(), written: true };
  }

  /** Los nombres que el asistente ya recibió, porque salieron de una lista de un archivo, tal como están escritos. */
  private cameOut(): Set<string> {
    return new Set([...this.draws.values()].flatMap(({ result, written }) => (result && !written ? [...result.winners, ...result.alternates].map((w) => formOf(readName(w.name))) : [])));
  }

  /**
   * Si lo que se conteste sobre una lista escrita puede decir quién está en una de un archivo. No solo si se sorteó: también si su sello
   * está en camino, si espera la respuesta de la persona o si ya dijo que no. Preguntar no sella nada, así que era gratis y sin tope.
   */
  private comparesWithHidden(): boolean {
    return this.guard.holdsHidden || [...this.unsure, ...this.refused, ...this.asked.values()].some(({ crowd }) => !crowd.written);
  }

  /** El mismo pedido, si ya se hizo acá. */
  private same(ask: string): Kept | undefined {
    return [...this.draws.values()].find((kept) => kept.ask === ask);
  }

  private async seal(given: Record<string, unknown>, run: Run, signal: AbortSignal): Promise<unknown> {
    // Pudo esperar su turno detrás de otro sello, y el programa terminar mientras tanto.
    throwIfCancelled(signal);
    onlyKnownOptions(given, SEAL_OPTIONS, "seal()");
    // Antes de buscar si ya se hizo: con un "true" entre comillas contestaba con el sorteo que se pidió de otra forma.
    onlyTrueOrFalse(given, ["order", "sameCanWinTwice"]);
    const list = this.peopleOf(given.people);
    const { people, rows, serial, written } = list;
    const reason = readReason(given.reason);
    const what = visibleText(given.what, "what");
    const language = this.languageOf(given.language);
    const repeated = given.repeated as SealOptions["repeated"];
    const prepared = prepare(list, repeated);
    const { hashHex, people: ready } = prepared;
    const crowd: Crowd = { names: ready.map((p) => readName(p.name)), rows, serial, written };
    const options = { ...given, what, people, language } as unknown as SealOptions & { reason?: unknown };
    delete options.reason;
    const places = [given.winners ?? null, given.alternates ?? 0, given.order === true, given.sameCanWinTwice === true];
    const ask = JSON.stringify([hashHex, nameKey(what), places, reason === undefined ? null : nameKey(reason)]);

    // Lo mismo, otra vez: contesta lo que ya salió. Pedirlo cien veces no da otro resultado.
    // Si una de las dos listas la escribió el asistente y la otra no, que sean la misma le dice quiénes están: eso se cuenta primero.
    const already = this.same(ask);
    if (already && already.written === written) return this.done(already, list, run);
    // Antes de comparar con nada: lo que se conteste después ya dice algo de una lista que el asistente no vio.
    if (written && this.comparesWithHidden()) this.guard.lookupWritten(crowd.names, this.cameOut());
    if (!written) this.guard.lookupEarlier(this.cameOut());
    await this.settle(crowd);
    const found = this.same(ask);
    if (found) return this.done(found, list, run);

    const tinkazo = await this.tinkazo();
    tinkazo.review({ ...options, ...(reason ? { what: withReason(what, 1, reason, language) } : {}) });
    // Antes de mirar si la gente es la misma: con la sesión llena, un sí y un no saldrían gratis.
    this.guard.room(this.unsure.length);
    const onTheNetwork = await tinkazo.earlier(people, repeated ? { repeated } : {});
    const own = new Set<string>();
    for (const e of onTheNetwork) {
      const open = this.draws.get(e.id);
      if (open ? !open.stranger : (await this.receiptOf(e, prepared))?.stranger === false) own.add(e.id);
    }
    const elsewhere = onTheNetwork.map((e) => ({ id: e.id, what: e.what, stranger: !own.has(e.id) }));
    this.guard.notice(hashHex, crowd, elsewhere);
    const before = this.guard.before(crowd, elsewhere);
    if (!before.length) {
      await this.hearRefusals();
      if (this.refused.some((no) => reaches(no, crowd))) {
        throw problem("declined", "The person said no to a draw with almost this same list. Nothing was sealed.", `What counts is what was already drawn. Do not ask again. ${ONLY_THE_OTHERS}`);
      }
    }
    if (before.length) {
      // También si se hizo en otra sesión. Solo si en la carpeta está su comprobante: quien conozca la lista y el texto la puede sellar
      // hasta que salga quien quiera, y darlo por propio era anunciar ese resultado.
      for (const e of onTheNetwork) {
        if (!own.has(e.id) || !sameText(e.what, what, reason)) continue;
        const sealed = await tinkazo.resume(e.id, { people, ...(repeated ? { repeated } : {}), signal });
        if (!samePlaces(sealed, given)) continue;
        return this.done(await this.keep(sealed, crowd, language, ask), list, run);
      }
      if (reason === undefined) {
        throw problem(
          "already-drawn",
          `There are people here who were already in a draw: ${listedForAssistant(before)}. Nothing was sealed.`,
          before.every((b) => b.stranger)
            ? "Ask the person if it is theirs. If it is, that is the one that counts: pick it up with tinkazo.resume(id, { people }). If it is not, or they do not know, pass reason saying so: they will be asked to approve a new one, and it is written in the public receipt."
            : "That is the one that counts. A draw is not repeated until someone likes the result. If the person has a true reason, such as a second prize, a mistake in the list or other people with the same names, pass reason with it: they will be asked to approve it, and it is written in the public receipt.",
        );
      }
      options.what = withReason(what, before.length, reason, language);
    }
    if (!(await canSave(this.options.folder))) {
      throw badOption(`${CANNOT_SAVE[0]} Nothing was sealed.`, CANNOT_SAVE[1]);
    }
    // Recién cuando no queda otra cosa que lo frene, y ya se sabe que este sorteo no se hizo: es una pregunta para la persona. El
    // programa que leyó la lista la sellaba en el mismo pedido, y el aviso para antes del sorteo no lo veía nadie.
    if (list.look && !this.told.has(list.look.id)) {
      run.notes?.set(list.look.id, list.look.note);
      throw problem("look-first", "There is something about this list to look at before sealing it: it is in notes. Nothing was sealed.", "Tell the person what notes says and ask what to do. If the list is right as it is, run the same program again.");
    }
    if (before.length && reason !== undefined) await this.permission({ hashHex, crowd, what: options.what, given, entries: ready.map((p) => p.entries), reason, before, places, language }, run);

    // Hasta que se manda, terminar el programa lo frena. Desde ahí ya puede entrar, así que se lo sigue hasta saberlo y anotarlo: el
    // que venga después espera su turno y lo encuentra.
    const stop = new AbortController();
    const cancel = (): void => stop.abort();
    if (signal.aborted) cancel();
    signal.addEventListener("abort", cancel, { once: true });
    let sealed: SealedDraw;
    try {
      sealed = await tinkazo.seal({ ...options, signal: stop.signal }, { onSending: () => signal.removeEventListener("abort", cancel) });
    } catch (e) {
      const transaction = isTinkazoError(e) ? e.details.transaction : undefined;
      if (typeof transaction !== "string") throw e;
      this.unsure.push({ transaction, crowd, people, repeated, language, ask, until: this.now() + 90_000 });
      throw notKnownYet();
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    const kept = await this.keep(sealed, crowd, language, ask);
    this.nowSealed(list);
    run.made?.set(sealed.id, () => this.waiting(sealed));
    return this.view(kept, false);
  }

  /** Un sorteo que ya estaba hecho. Lo que había que mirar de la lista antes de sellarla ya no se dice: está cerrada. */
  private done(kept: Kept, list: StoredList, run: Run): unknown {
    if (list.look) run.notes?.delete(list.look.id);
    this.nowSealed(list);
    return this.view(kept, true);
  }

  /** El comprobante de la carpeta que es de ese sello de la red, si hay. Vale también si la lista se selló en el orden de antes. */
  private async receiptOf(e: Pick<EarlierDraw, "id" | "sealedAt">, { hashHex, older }: PreparedList): Promise<SavedReceipt | undefined> {
    const seals = [hashHex, ...(older ? [older.hashHex] : [])].map((listHash) => ({ contract: officialContract("testnet").contractId, listHash, sealedAt: e.sealedAt.getTime() / 1000 }));
    return (await receiptsOf(this.options.folder, e.id)).find((r) => seals.some((seal) => isOf(r, seal)));
  }

  /** Averigua qué pasó con lo que se mandó entre esta gente. Si no se puede saber todavía, no se sigue. */
  private async settle(crowd: Crowd): Promise<void> {
    for (const u of this.unsure.filter((x) => sameCrowd(x.crowd, crowd))) {
      let sealed: SealedDraw | undefined;
      try {
        sealed = await (await this.tinkazo()).resume(u.transaction, { people: u.people, ...(u.repeated ? { repeated: u.repeated } : {}) });
      } catch (e) {
        // Que la red no la tenga prueba que no entró solo cuando ya venció. Que haya fallado lo prueba siempre.
        const status = isTinkazoError(e) && e.code === "draw-not-found" ? e.details.status : undefined;
        if (status !== "FAILED" && !(status === "NOT_FOUND" && this.now() >= u.until)) throw notKnownYet();
      }
      this.unsure = this.unsure.filter((x) => x !== u);
      if (sealed) await this.keep(sealed, u.crowd, u.language, u.ask);
    }
  }

  /** El no también se puede decir en la terminal, que es otro programa. */
  private async hearRefusals(): Promise<void> {
    for (const [code, asked] of [...this.asked]) {
      if (!(await this.approvals.wasRefused(code))) continue;
      this.asked.delete(code);
      this.refused.push(asked);
    }
  }

  /** Si la persona ya dijo que no y a este pedido no hay que preguntarlo, cómo se cuenta. */
  private saidNo(mine: Asked, refused: readonly Asked[] = this.refused): string | undefined {
    if (refused.some((no) => sameAsk(no, mine))) return "The person said no to another draw with these people.";
    const about = refused.filter((no) => someoneAgain(no, mine)).length;
    return about >= MOST_REFUSED ? `The person already said no ${about} times to draws with some of these people.` : undefined;
  }

  /** Sigue solo si la persona ya dijo que sí a este pedido exacto. */
  private async permission(p: { hashHex: string; crowd: Crowd; what: string; given: Record<string, unknown>; entries: readonly number[]; reason: string; before: readonly Before[]; places: unknown; language: "es" | "en" }, run: Run): Promise<void> {
    const code = requestCode(p.hashHex, p.what, p.places, p.reason, p.before);
    const mine: Asked = { crowd: p.crowd, again: this.guard.again(p.crowd, p.before) };
    const others = [...this.asked].filter(([asked, other]) => asked !== code && sameAsk(other, mine)).map(([asked]) => asked);
    // Primero el sí a esto mismo. Un no a un pedido anterior, que este reemplazó, no lo contesta: la persona vio los dos. Uno a un pedido
    // posterior sí, y ya se llevó este sí (approvals.ts).
    if (await this.approvals.take(code)) {
      for (const asked of [code, ...others]) {
        this.asked.delete(asked);
        await this.approvals.wasRefused(asked);
      }
      // Tampoco si ya se lo oyó al leer una lista.
      this.refused = this.refused.filter((no) => !sameAsk(no, mine));
      return;
    }
    await this.hearRefusals();
    const no = this.saidNo(mine);
    if (no) throw problem("declined", no, `What counts is what was already drawn: ${listedForAssistant(p.before)}. Do not ask again.`);
    // Uno que espera cuenta como el que falta contestar: en la terminal tampoco se juntan más preguntas por la misma persona que esas.
    const about = this.refused.filter((other) => someoneAgain(other, mine)).length;
    const count = p.entries.length;
    const request: Request = {
      code,
      what: p.what,
      count,
      again: Math.min(count, mine.again.names.length),
      winners: p.given.order === true ? count : Number(p.given.winners) || 1,
      alternates: Number(p.given.alternates) || 0,
      ...(heavierOf(p.entries) ?? { heavier: 0, most: 1 }),
      twice: p.given.sameCanWinTwice === true,
      reason: p.reason,
      before: p.before,
      at: this.now(),
      language: p.language,
    };
    // El asistente puede cambiar el motivo o el texto varias veces: a la persona se le pregunta una sola cosa, la última.
    const waiting = [...this.asked].filter(([asked, other]) => asked !== code && !others.includes(asked) && someoneAgain(other, mine)).reverse().sort(([, a], [, b]) => b.at - a.at);
    for (const asked of [...others, ...waiting.slice(MOST_REFUSED - about - 1).map(([asked]) => asked)]) await this.approvals.drop(asked);
    await this.approvals.ask(request);
    run.wanted = request;
    this.asked.set(code, { ...mine, at: request.at });
    throw problem(
      "needs-approval",
      `There are people here who were already in a draw: ${listedForAssistant(p.before)}. Another one needs the person to approve it. Nothing was sealed.`,
      `Tell them what is already drawn, and that if they do want another one they run this in their own terminal: ${this.options.approveWith ?? "tinkazo-mcp approve"}\nIt is theirs to decide, so do not run it for them. Then ask for the same draw again.`,
    );
  }

  private async keep(sealed: SealedDraw, crowd: Crowd, language: "es" | "en", ask?: string, stranger = false): Promise<Kept> {
    this.guard.add({ id: sealed.id, what: sealed.what, ...crowd });
    const kept: Kept = { sealed, language, written: crowd.written, stranger, ...(ask ? { ask } : {}) };
    this.draws.set(sealed.id, kept);
    await this.save(kept);
    return kept;
  }

  /** Guarda el comprobante. Si no se puede, el sorteo no se pierde ni se calla: se contesta igual, y se dice. */
  private async save(kept: Kept): Promise<void> {
    const { sealed: s, result, language } = kept;
    const names = (list: DrawResult["winners"] = []): string[] => list.map((w) => w.name);
    const page = { id: s.id, what: s.what, count: s.count, link: result?.receipt ?? s.receipt, winners: names(result?.winners), alternates: names(result?.alternates), language, stranger: kept.stranger, written: kept.written };
    kept.receiptFile = await saveReceipt(this.options.folder, page).catch(() => undefined);
  }

  /** Un sorteo sellado del que todavía no salió nadie. */
  private waiting(s: SealedDraw): Made {
    return { id: s.id, what: s.what, secondsLeft: Math.max(0, Math.ceil((s.drawsAt.getTime() - this.now()) / 1000)), note: "Sealed, and nobody has come out yet: use tinkazo.resume(id) and then draw()." };
  }

  /** Lo que ve el programa de un sello. Sin el enlace: lleva la lista entera. */
  private view(kept: Kept, already: boolean): unknown {
    const s = kept.sealed;
    return {
      id: s.id,
      what: s.what,
      count: s.count,
      entries: s.entries,
      winners: s.winners,
      alternates: s.alternates,
      sealedAt: s.sealedAt.toISOString(),
      drawsAt: s.drawsAt.toISOString(),
      ...(kept.receiptFile ? { receiptFile: kept.receiptFile } : { receiptNote: NOT_SAVED }),
      network: s.network,
      ...(already ? { alreadyDrawn: true, note: `This is draw number ${s.id}, which was already sealed. Nothing new was sealed. Call draw() on it to see who came out: asking again gives the same people.` } : {}),
      ...(kept.stranger ? { warning: STRANGER } : {}),
    };
  }

  private async draw(id: string, run: Run, signal: AbortSignal): Promise<unknown> {
    const kept = this.draws.get(id);
    if (!kept) throw badOption("That draw is not open here.", "Pick it up with tinkazo.resume(id).");
    const fresh = !kept.result;
    if (!kept.result) {
      // Si el programa se corta esperando, también se dice cuál es y cuánto falta.
      run.made?.set(id, () => this.waiting(kept.sealed));
      const result = await kept.sealed.draw({
        signal,
        onProgress: ({ step, secondsLeft }) => run.onProgress?.(step === "waiting" ? "The list is sealed. Waiting for the public number." : step === "number" ? "Reading the public number." : "Recording the result.", secondsLeft),
      });
      kept.result = result;
      await this.save(kept);
      // Es un aviso para después: si no se puede mirar, quién ganó se dice igual.
      await this.nowDrawn(run).catch(() => undefined);
    } else if (!kept.receiptFile) await this.save(kept);
    const { winners, alternates, what } = kept.result;
    const answer = {
      id,
      what,
      winners: winners.map((w) => w.name),
      ...(alternates.length ? { alternates: alternates.map((w) => w.name) } : {}),
      ...(kept.receiptFile ? { receiptFile: kept.receiptFile } : { receiptNote: NOT_SAVED }),
      ...(kept.stranger ? { warning: STRANGER } : {}),
      note: PRACTICE,
    };
    if (fresh) run.made?.set(id, () => answer);
    return answer;
  }

  private async resume(ref: unknown, options: Record<string, unknown>, signal: AbortSignal): Promise<unknown> {
    onlyKnownOptions(options, ["people", "repeated"], "resume()");
    const id = String(ref).trim();
    if (!/^\d{1,20}$/.test(id)) throw badOption("resume() takes the number of a draw.", "It is the id that seal() returned.");
    const open = this.draws.get(id);
    if (open) return this.view(open, false);
    const tinkazo = await this.tinkazo();
    if (options.people !== undefined) {
      const list = this.peopleOf(options.people);
      const { people, rows, serial, written } = list;
      const repeated = options.repeated as SealOptions["repeated"];
      const prepared = prepare(list, repeated);
      const names = prepared.people.map((p) => readName(p.name));
      // Que coincida o no con lo sellado también dice quién está.
      if (written) this.guard.lookupWritten(names, this.cameOut());
      const sealed = await tinkazo.resume(id, { people, ...(repeated ? { repeated } : {}), signal });
      const receipt = await this.receiptOf(sealed, prepared);
      this.nowSealed(list);
      return this.view(await this.keep(sealed, { names, rows, serial, written }, receipt?.language ?? this.languageOf(undefined), undefined, receipt?.stranger ?? true), false);
    }
    const chain = new Chain(tinkazo.network, this.options.fetch ?? ((...a) => fetch(...a)), this.options.clock ?? systemClock);
    const { sello } = await chain.record(id);
    const saved = await receiptsOf(this.options.folder, id);
    // Con el mismo número puede haber uno de antes de que se borrara la red: vale el del sello que la red tiene hoy.
    const own = sello && saved.find((r) => isOf(r, { ...sello, contract: chain.contract.contractId }));
    if (!own) throw badOption(`There is no receipt of draw ${id} in the folder${saved.length ? ": the one with that number is from another draw, or it was changed" : ""}.`, "Read the same list again and pass it: tinkazo.resume(id, { people }).");
    const names: PersonName[] = [...new Set(own.proof.names.map(nombreDePersona))].map(readName);
    const sealed = await tinkazo.resume(own.fragment, { signal });
    this.nowResumed(sello.listHash);
    return this.view(await this.keep(sealed, { names, rows: new Map(), written: own.written }, own.language, undefined, own.stranger), false);
  }

  /**
   * Un sorteo de verdad lo aprueba y lo firma la persona, con su cuenta, en Tinkazo. Todavía no se le puede dejar abierto el sitio con
   * la lista cargada, así que se le deja la lista en un archivo de la carpeta y se dice cómo se hace. Tiene que ser esa y no la planilla
   * de donde salió: el sitio elige por su cuenta a quiénes marca, y con una columna de estado serían quienes ya tenían lugar. Los
   * nombres no vuelven, ni un enlace con la lista adentro.
   */
  private async open(options: Record<string, unknown>): Promise<unknown> {
    onlyKnownOptions(options, ["what", "people", "winners", "alternates", "sameCanWinTwice", "repeated"], "open()");
    onlyTrueOrFalse(options, ["sameCanWinTwice"]);
    const given = this.peopleOf(options.people);
    const list = prepare(given, options.repeated as SealOptions["repeated"]);
    const count = list.people.length;
    const entries = list.lines.length;
    const places = (x: unknown, none: number): number => {
      if (x === undefined) return none;
      if (typeof x !== "number" || !Number.isInteger(x) || x < none) throw new TinkazoError("winners-invalid", `winners and alternates are whole numbers.`, "Say how many win, and how many alternates if there are any.");
      return x;
    };
    const winners = places(options.winners, 1);
    const alternates = places(options.alternates, 0);
    const twice = options.sameCanWinTwice === true;
    // La misma regla que al sellar acá, con el tope de lugares del sitio y no el de la red de prueba. El sitio sortea participaciones y no saltea a quien
    // ya salió: sin esto, la misma persona podía ganar dos veces, o ganar y quedar de suplente.
    makeRule({ entries: list.people.map((p) => p.entries), winners, alternates, order: false, sameCanWinTwice: twice, maxPlaces: topeDeLaRed(deployments.mainnet), language: "en" });
    const what = visibleText(options.what, "what");
    sameOnTheSite(given, list);
    const listFile = await saveList(this.options.folder, what, list.lines, given.written);
    return {
      needsApproval: true,
      opened: false,
      count,
      ...(entries > count ? { entries } : {}),
      winners,
      ...(alternates ? { alternates } : {}),
      listFile,
      note: [
        "This server cannot seal an official draw, and cannot open the site with the list in it yet. The person does it with their own account:",
        `1. Open https://tinkazo.app and upload ${listFile}, from their folder. It has exactly these people. Not the file it came from: the site would choose who is in on its own.`,
        `2. Check that it says ${entries > count ? `${count} people and ${entries} entries` : `${count} people`}. If it does not, do not seal.`,
        `3. Set ${winners + alternates} ${winners + alternates === 1 ? "winner" : "winners"}${alternates ? ": the site has no alternates" : ""}.`,
        // Se sella con la lista y después no se puede cambiar. Con varios ganadores el sitio ofrece un premio para cada lugar.
        `4. Write ${what ? "this" : "what is being drawn"} as the ${winners + alternates === 1 ? "prize" : "first prize, and leave the others empty"}${what ? `: ${what}${alternates ? thenAlternates(winners, alternates, this.languageOf(undefined)) : ""}` : ""}`,
        ...(what.length > 40 ? ["It takes up to 60 characters: if it does not fit, ask the person for a shorter one."] : []),
        ...(alternates ? [`Before sealing, tell everyone that the first ${winners} win and the other ${alternates} are alternates, in order.`] : []),
        ...(twice && entries > count && winners > 1 ? ["The same person can win more than once in this draw. Tell everyone before sealing."] : []),
        "5. Seal. After that, nothing can be changed.",
      ].join("\n"),
    };
  }

  private now(): number {
    return this.options.clock?.now() ?? Date.now();
  }
}

/** El sitio no tiene suplentes: lo que queda sellado y a la vista es lo que dice el premio. */
const thenAlternates = (winners: number, alternates: number, language: "es" | "en"): string =>
  language === "es" ? ` (${winners === 1 ? "gana 1" : `ganan ${winners}`}, después ${alternates} ${alternates === 1 ? "suplente" : "suplentes"})` : ` (${winners} win, then ${alternates} ${alternates === 1 ? "alternate" : "alternates"})`;

/** Lo que va a frenar el sello, dicho al leer la lista: en el momento de sortear ya es tarde para corregir un archivo. */
function whatStops(list: StoredList): string[] {
  try {
    prepare(list);
    return [];
  } catch (e) {
    if (!isTinkazoError(e)) throw e;
    const different = new Set(list.people.map((p) => personKey(p.name))).size;
    return [`It cannot be sealed like this. ${e.message} ${e.fix}${e.code === "name-repeated" ? ` There are ${different} different names. Ask the person now, not at the moment of the draw.` : ""}`];
  }
}

/**
 * El sitio arregla las listas que se le suben: saca una numeración, un encabezado o parte los renglones en columnas. Un nombre que
 * empieza con un número o que tiene un punto y coma se sellaría distinto, y la cantidad podía dar igual. Se dice antes de dejar nada.
 */
function sameOnTheSite(given: StoredList, list: PreparedList): void {
  const read = asTheSiteReads(`${list.lines.join("\n")}\n`);
  if (read && read.length === list.lines.length && read.every((n, i) => n === list.lines[i])) return;
  const kept = new Set(read ?? list.lines.filter((n) => !/[;\t]/.test(n)));
  const changed = new Set(list.people.filter((p) => !kept.has(p.entries === 1 ? p.name : `${p.name} (1/${p.entries})`)).map((p) => personKey(p.name)));
  const positions = given.people.flatMap((p, i) => (changed.has(personKey(p.name)) ? [i + 1] : []));
  const at = !positions.length ? "" : ` Check ${given.where ? inTheFile(given.where, positions) : `position ${rows(positions)}`}.`;
  throw badOption(
    `The site would read some of these names another way, so what it seals would not be this list. No file was saved.${at}`,
    "It happens with names that start with a number or a dash, that have a semicolon, or that look like the header of a column. Ask the person to write them another way in their file, and read it again.",
  );
}

const notKnownYet = (): TinkazoError =>
  new TinkazoError("seal-unconfirmed", "A seal with these people was sent and it is not known yet if it went in. Nothing else was sealed.", "Wait a minute and ask for exactly the same draw again: if it went in, it is picked up, and it is not sealed twice.");

const sha256 = (what: unknown): string => createHash("sha256").update(JSON.stringify(what)).digest("hex");

/** Si esta gente se sella con esa huella, también con los repetidos juntados. */
const sealsAs = (people: Person[], listHash: string): boolean =>
  (["once", "add"] as const).some((repeated) => {
    try {
      const { hashHex, older } = preparePeople(people, repeated);
      return hashHex === listHash || older?.hashHex === listHash;
    } catch {
      return false;
    }
  });

const samePlaces = (s: SealedDraw, asked: Record<string, unknown>): boolean => (asked.order === true ? s.winners === s.count : s.winners === asked.winners && s.alternates === (asked.alternates ?? 0));
