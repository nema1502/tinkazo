import { nameKey } from "../../../src/ui/csv";
import { TinkazoError } from "../../sdk/src/errors";

/**
 * Lo que cuida que un sorteo no se repita hasta que guste, y que la lista no salga de a pedazos.
 */

export interface PastDraw {
  readonly id: string;
  readonly what: string;
  readonly people: ReadonlySet<string>;
}

/** Cuántas veces se puede sellar la misma lista en una sesión, contando la primera. */
export const MAX_SAME_LIST = 3;
export const MAX_DRAWS = 10;
const MIN_REASON = 8;
export const MAX_REASON = 70;

/**
 * Cada sello queda público y en orden. Un sorteo que repite otro, con la misma gente o con el mismo nombre, pide un motivo, y el
 * motivo se sella con él: quien abre el comprobante ve que hubo otro antes.
 *
 * La misma gente es la que coincide en la mitad o más de la lista más corta. Así tampoco sirve cambiar un nombre, sumar a alguien o
 * partir la lista. Un segundo premio entre quienes quedan también cae acá, y está bien: se dice que es el segundo premio.
 */
export class RepeatGuard {
  private readonly past: PastDraw[] = [];
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly maxDraws = MAX_DRAWS) {}

  /** De a uno: dos sellos pedidos a la vez se verían los dos como el primero. */
  oneAtATime<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(work, work);
    this.turn = mine.catch(() => undefined);
    return mine;
  }

  get drawn(): number {
    return this.past.length;
  }

  related(people: ReadonlySet<string>, what: string): PastDraw[] {
    const same = (p: PastDraw): boolean => {
      let common = 0;
      for (const n of people) if (p.people.has(n)) common++;
      return common * 2 >= Math.min(people.size, p.people.size) || nameKey(p.what) === nameKey(what);
    };
    return this.past.filter(same);
  }

  /** Cuántas veces se repite (0 si es el primero), o un error que dice qué falta. `elsewhere` son los que ya están en la red. */
  check(people: ReadonlySet<string>, what: string, reason: string | undefined, elsewhere: readonly { id: string; what: string }[]): number {
    if (this.past.length >= this.maxDraws) {
      throw new TinkazoError(
        "option-invalid",
        `This session already sealed ${this.past.length} draws, and that is the most.`,
        "Do not look for a way around it. Tell the person: they can open a new session if they really need more.",
      );
    }
    const before = new Map<string, string>();
    for (const d of [...this.related(people, what), ...elsewhere]) before.set(d.id, d.what);
    if (!before.size) return 0;
    const which = [...before].map(([id, w]) => `number ${id}, "${w}"`).join(" and ");
    if (before.size >= MAX_SAME_LIST) {
      throw new TinkazoError("option-invalid", `This draw was already done ${before.size} times (${which}).`, "It is not repeated again. Tell the person which ones there are: each has its receipt and all of them are public.");
    }
    if (!reason) {
      throw new TinkazoError(
        "option-invalid",
        `This draw was already done: ${which}.`,
        "A draw is not repeated until someone likes the result. If there is a true reason, such as a second prize or a mistake in the list, pass reason with it. It is written in the public receipt. Never repeat it to get a certain winner.",
      );
    }
    return before.size;
  }

  add(draw: PastDraw): void {
    this.past.push(draw);
  }
}

export function readReason(reason: unknown): string | undefined {
  if (reason === undefined) return undefined;
  const text = typeof reason === "string" ? reason.replace(/\s+/g, " ").trim() : "";
  if (text.length < MIN_REASON || text.length > MAX_REASON) {
    throw new TinkazoError("option-invalid", `reason has to say why, in ${MIN_REASON} to ${MAX_REASON} characters.`, 'For example reason: "second prize, without the first winner".');
  }
  return text;
}

/**
 * Cuántos nombres de una lista secreta puede ver el asistente en toda la sesión: hasta la mitad de la gente. Los de quienes ganan un
 * sorteo entran de sobra. Pedir que ganen todos, o ir sacando de a poco, no: esos resultados quedan en el comprobante, que lo abre
 * la persona.
 */
export class NameBudget {
  private readonly seen = new Map<string, Set<string>>();
  private readonly asked = new Set<string>();

  constructor(private readonly shareAll = false) {}

  allow(list: string, people: number, names: readonly string[]): boolean {
    if (this.shareAll) return true;
    const before = this.seen.get(list) ?? new Set<string>();
    const after = new Set([...before, ...names]);
    if (after.size > Math.max(1, Math.ceil(people / 2))) return false;
    this.seen.set(list, after);
    return true;
  }

  /** Preguntar por un nombre dice si está. Se puede con unos pocos, no con una guía de nombres. */
  lookup(name: string): void {
    this.asked.add(name);
    if (!this.shareAll && this.asked.size > MAX_LOOKUPS) {
      throw new TinkazoError("option-invalid", `Only ${MAX_LOOKUPS} different names can be given chances in a session.`, "Ask the person to add a column with the entries to the file, and pass entries with its name.");
    }
  }
}

export const MAX_LOOKUPS = 10;
