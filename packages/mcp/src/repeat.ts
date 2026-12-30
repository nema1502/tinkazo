import { readName } from "../../sdk/src/person";
import type { SealOptions } from "../../sdk/src/types";
import { question } from "./approvals";
import { heavierOf } from "./chances";
import { RepeatGuard, reaches, saidNo, sameCrowd, withReason, type Asked, type Before, type Crowd } from "./guard";

/**
 * El freno de guard.ts para los sorteos por cuenta. Pasan por acá los dos caminos que sellan: `draw`, después de `prepare_draw`
 * (prepare.ts), y `create`, desde un borrador (remote.ts). Es una sola instancia por cuenta, compartida por los dos.
 *
 * Es la misma regla que en el servidor local: otro sorteo entre la misma gente necesita un motivo, que se sella con él, y el sí de la
 * persona, que nunca pasa por el asistente. Lo que se puede saber antes de ese sí lo dice `look`.
 */

/** Un sorteo revisado, listo para sellar. */
export interface Review {
  readonly account: string;
  readonly revision: string;
  /** En milisegundos desde la época Unix. */
  readonly expiresAt: number;
  readonly network: "testnet";
  readonly list: string;
  readonly listHash: string;
  /** Lo que el archivo dice de cada persona, además de su nombre. */
  readonly rows: Crowd["rows"];
  readonly serial?: Crowd["serial"];
  /** Con `what` sin el motivo, que se suma al sellar. `people` ya viene preparada, con `name` y `entries`. */
  readonly options: Readonly<Omit<SealOptions, "people" | "language">> & { readonly people: readonly { readonly name: string; readonly entries: number }[]; readonly language: "es" | "en" };
  readonly reason?: string | undefined;
  readonly game: string;
  /** Los sorteos de antes que ya se le dijeron a la persona. Si al sellar son otros, se revisa de nuevo. */
  readonly seen?: readonly string[];
}

/** Lo que pone el anfitrión. Nada de esto llega de los argumentos del asistente. */
export interface SealNetwork {
  /** Los sorteos que la red ya tiene de esta lista exacta. */
  earlier(account: string, listHash: string): Promise<readonly Before[]>;
  /** Le muestra la pregunta entera a la persona, fuera del asistente. Si no contestó, lanza un error. */
  approve(account: string, question: string): Promise<boolean>;
  /** Sella una sola vez por cuenta y revisión. Lanza un error si no se sabe si entró. */
  seal(review: Review): Promise<string>;
  /** Solo consulta: el número si entró, `null` si se sabe que no entró, y nada si todavía no se sabe. */
  recover(account: string, revision: string): Promise<string | null | undefined>;
}

const texts = {
  "too-many-draws": ["En esta conexión ya se hicieron todos los sorteos que entran. Para hacer otro, abrí una conexión nueva.", "This connection already ran as many draws as it can. To run another one, open a new connection."],
  "already-drawn": ["Esta gente ya estuvo en un sorteo, y ese es el que vale. Si la persona tiene un motivo para otro, como un segundo premio, prepará de nuevo con reason.", "These people were already in a draw, and that is the one that counts. If the person has a reason for another one, such as a second prize, prepare again with reason."],
  declined: ["La persona dijo que no a otro sorteo con esta gente. No se selló nada. No lo pidas de nuevo.", "The person said no to another draw with these people. Nothing was sealed. Do not ask again."],
  "needs-approval": ["Falta que la persona conteste. No se selló nada. Repetí la misma revisión para preguntarle otra vez.", "The person has not answered yet. Nothing was sealed. Repeat the same revision to ask them again."],
  "network-down": ["No se pudo consultar la red. No se selló nada. Probá de nuevo.", "The network could not be reached. Nothing was sealed. Try again."],
  "review-required": ["Volvé a preparar el sorteo.", "Prepare the draw again."],
  retry: ["Todavía no se sabe si ese sorteo entró. Esperá un momento y repetí el mismo pedido, sin preparar otro.", "It is not known yet if that draw went through. Wait a moment and repeat the same request, without preparing another one."],
} as const;
export type RefusalCode = keyof typeof texts;

/** Por qué no se sella, en los dos idiomas. */
export class Refusal extends Error {
  constructor(readonly code: RefusalCode, readonly before: readonly Before[] = []) {
    super(code);
  }

  toJSON(): object {
    const [es, en] = texts[this.code];
    return { error: this.code, es, en, ...(this.before.length ? { before: this.before.map(({ id, what }) => ({ id, what })) } : {}) };
  }
}

const ids = (draws: readonly { id: string }[]): string => draws.map((d) => d.id).sort().join();
export const crowdOf = (r: Review): Crowd => ({ names: r.options.people.map((p) => readName(p.name)), rows: r.rows, serial: r.serial, written: false });

export class AccountBrake {
  private readonly guard = new RepeatGuard();
  private readonly refused: Asked[] = [];
  /** Los que se mandaron y no se sabe si entraron. Mientras haya uno entre esta gente no se sella otro. */
  private readonly unsure = new Map<string, Review>();
  private readonly results = new Map<string, Promise<string>>();

  constructor(private readonly network: SealNetwork) {}

  /** Lo que se sabe antes del sí de la persona: los sorteos de antes y el texto que se va a sellar. Lanza el motivo si no se puede. */
  async look(r: Review): Promise<{ before: Before[]; what: string }> {
    const crowd = crowdOf(r);
    for (const u of [...this.unsure.values()]) {
      if (!sameCrowd(crowdOf(u), crowd)) continue;
      await this.recover(u).catch((e: unknown) => {
        if (!(e instanceof Refusal) || e.code !== "review-required") throw e;
      });
    }
    try {
      this.guard.room(this.unsure.size);
    } catch {
      throw new Refusal("too-many-draws");
    }
    const elsewhere = await this.network.earlier(r.account, r.listHash).catch(() => {
      throw new Refusal("network-down");
    });
    this.guard.notice(r.listHash, crowd, elsewhere);
    const before = this.guard.before(crowd, elsewhere);
    if (before.length ? saidNo(this.asking(crowd, before), this.refused) : this.refused.some((no) => reaches(no, crowd))) throw new Refusal("declined");
    if (!before.length) return { before, what: r.options.what };
    if (!r.reason) throw new Refusal("already-drawn", before);
    return { before, what: withReason(r.options.what, before.length, r.reason, r.options.language) };
  }

  /** Repetir la misma revisión espera o recibe el mismo número: nunca sella dos veces. */
  seal(r: Review): Promise<string> {
    const running = this.results.get(r.revision);
    if (running) return running;
    const result = this.once(r);
    this.results.set(r.revision, result);
    result.catch(() => {
      if (this.results.get(r.revision) === result) this.results.delete(r.revision);
    });
    return result;
  }

  private async once(r: Review): Promise<string> {
    if (this.unsure.has(r.revision)) return this.recover(r);
    const { before, what } = await this.look(r);
    if (r.seen && ids(before) !== [...r.seen].sort().join()) throw new Refusal("review-required");
    if (before.length) await this.ask(r, before, what);
    return this.guard.oneAtATime(async () => {
      // Mientras la persona contestaba pudo sellarse otro entre la misma gente.
      if (ids((await this.look(r)).before) !== ids(before)) throw new Refusal("review-required");
      const final = { ...r, options: { ...r.options, what } };
      this.unsure.set(r.revision, final);
      return this.sealed(final, await this.network.seal(final).catch(() => undefined));
    });
  }

  private asking(crowd: Crowd, before: readonly Before[]): Asked {
    return { crowd, again: this.guard.again(crowd, before) };
  }

  private async ask(r: Review, before: readonly Before[], what: string): Promise<void> {
    const mine = this.asking(crowdOf(r), before);
    const { people, winners = 1, alternates = 0, language } = r.options;
    const yes = await this.network
      .approve(r.account, question({
        what, winners, alternates, language, before, reason: r.reason ?? "", twice: false,
        count: people.length, again: Math.min(people.length, mine.again.names.length),
        ...(heavierOf(people.map((p) => p.entries)) ?? { heavier: 0, most: 1 }),
      }))
      .catch(() => {
        throw new Refusal("needs-approval");
      });
    if (yes === true) return;
    this.refused.push(mine);
    throw new Refusal("declined");
  }

  private async recover(r: Review): Promise<string> {
    const id = await this.network.recover(r.account, r.revision).catch(() => undefined);
    if (id !== null) return this.sealed(r, id);
    this.unsure.delete(r.revision);
    throw new Refusal("review-required");
  }

  private sealed(r: Review, id: string | undefined): string {
    if (typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id)) throw new Refusal("retry");
    this.unsure.delete(r.revision);
    this.guard.add({ id, what: r.options.what, ...crowdOf(r) });
    this.results.set(r.revision, Promise.resolve(id));
    return id;
  }
}
