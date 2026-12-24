import { nameKey } from "../../../src/ui/csv";
import { badOption, problem } from "./problems";

/**
 * Lo que cuida que un sorteo no se repita hasta que guste.
 *
 * Una lista se sella una vez. Pedir lo mismo de nuevo contesta lo que ya salió, y pedir otro sorteo entre la misma gente necesita dos
 * cosas: un motivo, que se sella con él, y que lo apruebe la persona. El motivo lo escribe el asistente, que es quien puede querer
 * repetir: por eso nunca alcanza solo. Un segundo premio entre quienes quedan es un buen motivo, y va por el mismo camino.
 *
 * Esto frena a quien repite desde acá. No impide que alguien selle la misma lista desde otra cuenta o con otro programa: eso queda a
 * la vista en la red, y el README lo dice.
 */

/** Quiénes están en una lista: por su nombre y por la fila del archivo, así no sirve sortear una vez por nombre y otra por correo. */
export interface Crowd {
  readonly names: ReadonlySet<string>;
  readonly rows: ReadonlySet<string>;
  /** Los nombres los escribió el asistente en el programa: ya los sabe. Los de un archivo, no. */
  readonly written: boolean;
}

export interface PastDraw extends Crowd {
  readonly id: string;
  readonly what: string;
}

export interface Before {
  readonly id: string;
  readonly what: string;
  /**
   * Lo escribió el asistente y se lo está comparando con una lista que no vio. A la persona se le dice cuál es. Al asistente no: con
   * un sorteo por cada nombre que quisiera averiguar, los números le dirían cuáles están.
   */
  readonly guessed?: boolean;
  /** Está en la red y en la carpeta no había un comprobante suyo: puede haberlo sellado otra persona. */
  readonly stranger?: boolean;
}

/**
 * El nombre, para saber si es la misma gente: solo las letras y los números. En una lista escrita por el asistente no hay filas de un
 * archivo que comparar, y con un punto de más cada persona pasaba por otra. No cambia lo que se sella.
 */
export const personKey = (name: string): string => nameKey(name).replace(/[^\p{L}\p{N}]/gu, "") || nameKey(name);

/** Cuántas veces se sella la misma lista sin que lo apruebe la persona. */
export const MAX_SAME_LIST = 1;
/** Cuántos sorteos entran en una sesión, aprobados o no. */
export const MAX_DRAWS = 10;
const MIN_REASON = 8;
export const MAX_REASON = 70;
/** Preguntar por un nombre dice si está. Se puede con unos pocos, no con una guía de nombres. */
export const MAX_LOOKUPS = 10;

/** Los caracteres que no se ven, dan vuelta el texto o le dan órdenes a una terminal. */
const HIDDEN = /[\p{Cc}\p{Cf}]/u;

/**
 * Un texto que escribe el asistente y que la persona va a leer para decir que sí. Con un carácter de control podría borrar la pantalla
 * de su terminal y mostrarle otra cosa.
 */
export function visibleText(text: unknown, option: string): string {
  const clean = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (HIDDEN.test(clean)) throw badOption(`${option} has characters that cannot be seen.`, "Write it with plain letters, numbers and signs.");
  return clean;
}

/** Lo mismo con lo que llega de la red o de un archivo, que lo pudo escribir cualquiera: se le saca y se sigue. */
export const plain = (text: string): string => text.replace(/\s+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").trim();

const mostlyTheSame = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  const smaller = Math.min(a.size, b.size);
  if (!smaller) return false;
  let common = 0;
  for (const x of a) if (b.has(x)) common++;
  return common * 2 >= smaller;
};

/** Si dos listas son la misma gente: coinciden en la mitad o más de la más corta. */
export const sameCrowd = (a: Crowd, b: Crowd): boolean => mostlyTheSame(a.names, b.names) || mostlyTheSame(a.rows, b.rows);

export class RepeatGuard {
  private readonly past: PastDraw[] = [];
  private readonly asked = new Set<string>();
  private turn: Promise<unknown> = Promise.resolve();

  constructor(private readonly maxDraws = MAX_DRAWS) {}

  /** De a uno: dos sellos pedidos a la vez se verían los dos como el primero. */
  oneAtATime<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(work, work);
    this.turn = mine.catch(() => undefined);
    return mine;
  }

  /**
   * Los sorteos que ya se hicieron entre esta gente. Es la misma gente si coincide en la mitad o más de la lista más corta: así no
   * sirve cambiar un nombre, sumar a alguien o partir la lista. `elsewhere` son los sellos de esta lista exacta que ya están en la red.
   */
  before(crowd: Crowd, elsewhere: readonly Before[]): Before[] {
    const found = new Map<string, Before>();
    for (const p of this.past) if (sameCrowd(crowd, p)) found.set(p.id, { id: p.id, what: p.what, ...(p.written && !crowd.written ? { guessed: true } : {}) });
    // La lista exacta ya es de todos: está en la red con su número.
    for (const e of elsewhere) found.set(e.id, { id: e.id, what: e.what, ...(e.stranger ? { stranger: true } : {}) });
    return [...found.values()];
  }

  /** Antes de sellar uno más. `onTheWay` son los que se mandaron y todavía no se sabe si entraron: también cuentan. */
  room(onTheWay = 0): void {
    if (this.past.length + onTheWay < this.maxDraws) return;
    throw problem(
      "too-many-draws",
      `This session already sealed ${this.past.length + onTheWay} draws, and that is the most.`,
      "Do not look for a way around it. Tell the person: they can open a new session if they really need more.",
    );
  }

  add(draw: PastDraw): void {
    if (!this.past.some((p) => p.id === draw.id)) this.past.push(draw);
  }

  lookup(name: string): void {
    this.ask([personKey(name)], () => badOption(`Only ${MAX_LOOKUPS} different names can be given chances in a session.`, "Ask the person to add a column with the entries to the file, and pass entries with its name."));
  }

  /**
   * Antes de comparar nombres que escribió el asistente con una lista que no vio. "Ya se sorteó" también dice que están, así que salen
   * de la misma cuenta que las chances. No cuentan los que salieron de una lista de un archivo, que ya sabe que están. Los de un
   * sorteo que escribió él sí: sabe cómo se llaman, y no si están.
   */
  lookupWritten(names: Iterable<string>, cameOut: ReadonlySet<string>): void {
    this.ask(
      [...names].filter((n) => !cameOut.has(n)),
      () => badOption(`Only ${MAX_LOOKUPS} names written in a program can be compared with the lists of this session.`, "Save the names in a file of the folder, one per line, and read it with tinkazo.list()."),
    );
  }

  /**
   * Lo mismo, al revés: los nombres escritos se sortearon antes de leer el archivo, y "ya se sorteó" dice que varios están. Cada sorteo
   * así es una pregunta más, salvo que sus nombres ya se hayan contado.
   */
  lookupEarlier(cameOut: ReadonlySet<string>): void {
    this.ask(
      this.past.filter((p) => p.written && ![...p.names].every((n) => this.asked.has(n) || cameOut.has(n))).map((p) => `draw ${p.id}`),
      () => badOption(`Only ${MAX_LOOKUPS} names or lists written in a program can be compared with the files of a session.`, "Tell the person: they can open a new session and draw from the file first."),
    );
  }

  /** Si hay un sorteo entre gente de un archivo: sus nombres el asistente no los sabe. */
  get holdsHidden(): boolean {
    return this.past.some((p) => !p.written);
  }

  /** Todos o ninguno: un pedido que no entra no gasta la cuenta de los que siguen. */
  private ask(names: readonly string[], tooMany: () => Error): void {
    const fresh = new Set(names.filter((n) => !this.asked.has(n)));
    if (!fresh.size) return;
    if (this.asked.size + fresh.size > MAX_LOOKUPS) throw tooMany();
    for (const n of fresh) this.asked.add(n);
  }
}

/** Cuántos sorteos de antes se nombran. Cualquiera puede sellar una lista que conoce muchas veces, y la pregunta se tiene que leer. */
export const MOST_LISTED = 3;
const listed = (draws: readonly Before[]): string =>
  [
    ...draws.slice(0, MOST_LISTED).map((d) => `number ${d.id}, "${plain(d.what)}"${d.stranger ? " (its receipt was not in this folder, so someone else may have sealed it)" : ""}`),
    ...(draws.length > MOST_LISTED ? [`${draws.length - MOST_LISTED} more`] : []),
  ].join(" and ");
/** Los sorteos de antes, para la persona. */
export const listedForPerson = listed;
/** Y para el asistente, que no sabe cuáles de los nombres que escribió están en la lista. */
export function listedForAssistant(draws: readonly Before[]): string {
  const said = draws.filter((d) => !d.guessed);
  return [...(said.length ? [listed(said)] : []), ...(said.length < draws.length ? ["one with names written in a program"] : [])].join(" and ");
}

export function readReason(reason: unknown): string | undefined {
  if (reason === undefined) return undefined;
  const text = visibleText(reason, "reason");
  if (text.length < MIN_REASON || text.length > MAX_REASON) {
    throw badOption(`reason has to say why, in ${MIN_REASON} to ${MAX_REASON} characters.`, 'For example reason: "second prize, without the first winner".');
  }
  return text;
}

/** El motivo se sella con el sorteo: quien abre el comprobante ve que hubo otro antes, y por qué. */
export const withReason = (what: string, times: number, reason: string, language: "es" | "en"): string => `${what} (${language === "es" ? "sorteo" : "draw"} ${times + 1}: ${reason})`;

/** Si un texto sellado es este mismo pedido, con el mismo motivo o sin ninguno. La página le suma una palabra adelante a un orden. */
export function sameText(sealed: string, what: string, reason: string | undefined): boolean {
  const s = nameKey(sealed);
  const w = nameKey(what);
  if (reason === undefined) return s === w || s === `turnos: ${w}` || s === `turns: ${w}`;
  return s.includes(w) && s.endsWith(`: ${nameKey(reason)})`);
}
