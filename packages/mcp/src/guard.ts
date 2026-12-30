import { nameKey } from "../../../src/ui/csv";
import { formOf, isAmong, personKey, type PersonName } from "../../sdk/src/person";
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

/**
 * Quiénes están en una lista: por lo que se sortea, que es su nombre, y por lo que el archivo dice de cada quien, así no sirve sortear una
 * vez por nombre y otra por correo. Cuentan las personas, y no el lugar del renglón ni cuántas columnas tiene.
 */
export interface Crowd {
  readonly names: readonly PersonName[];
  /** Cada cosa que el archivo dice de una sola persona, y de quién es: la clave de su nombre. */
  readonly rows: ReadonlyMap<string, string>;
  /** De esas, los números de inscripción: van uno detrás del otro, y en otro archivo son de otra persona. */
  readonly serial?: ReadonlySet<string> | undefined;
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

/** Una lista que ya se sorteó. Con `here`, su sorteo se hizo o se retomó en esta sesión. Si no, se lo vio en la red. */
interface Known extends Crowd {
  rows: ReadonlyMap<string, string>;
  draws: readonly Before[];
  readonly here: boolean;
  /** La huella, si se la vio en la red. */
  readonly list?: string;
}

/** Cuántas veces se sella la misma lista sin que lo apruebe la persona. */
export const MAX_SAME_LIST = 1;
/** Con tantas personas que vuelven, es la misma gente aunque venga con mucha otra: el relleno no cuesta nada. */
const MANY_AGAIN = 5;
/** Con menos, cada quien puede estar en dos sorteos de una sesión. En el tercero ya se lo está buscando. */
const MOST_APART = 2;
/** Cuántas veces dice que no la persona a sorteos donde vuelve alguien, antes de que no se le pregunte más por esa gente. */
export const MOST_REFUSED = 2;
/** Cuántos sorteos entran en una sesión, aprobados o no. */
export const MAX_DRAWS = 10;
const MIN_REASON = 8;
/** De esos, cuántos son letras o números: un motivo de puros signos no explica nada. */
const MIN_REASON_LETTERS = 5;
export const MAX_REASON = 70;
/** Preguntar por un nombre dice si está. Se puede con unos pocos, no con una guía de nombres. */
export const MAX_LOOKUPS = 10;

/**
 * Los caracteres que no se ven, dan vuelta el texto o le dan órdenes a una terminal. Algunos cuentan como letras (el relleno del coreano)
 * o como signos (el braille vacío). El que le da color a un emoji tampoco se ve, y va con su emoji.
 */
const HIDDEN = /[\p{Cc}\p{Cf}\u2800]|(?!\ufe0f)\p{Default_Ignorable_Code_Point}|(?<![\p{Extended_Pictographic}#*0-9])\ufe0f/gu;

/**
 * Un texto que escribe el asistente y que la persona va a leer para decir que sí. Con un carácter de control podría borrar la pantalla
 * de su terminal y mostrarle otra cosa.
 */
export function visibleText(text: unknown, option: string): string {
  const clean = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (clean.replace(HIDDEN, "") !== clean) throw badOption(`${option} has characters that cannot be seen.`, "Write it with plain letters, numbers and signs.");
  return clean;
}

/** Lo mismo con lo que llega de la red o de un archivo, que lo pudo escribir cualquiera: se le saca y se sigue. */
export const plain = (text: string): string => text.replace(/\s+/g, " ").replace(HIDDEN, "").trim();

type Enough = (common: number, a: number, b: number) => boolean;
const half = (common: number, of: number): boolean => common > 0 && common * 2 >= of;

/** Un correo, un teléfono o un documento: es de una persona en cualquier archivo. Una ciudad o una mesa, no. */
const isTheirs = (cell: string): boolean => cell.includes("@") || /\d{6}/.test(cell.replaceAll(" ", ""));

/**
 * Quiénes de otra lista están en esta, por la clave de su nombre. Alguien está si se llama igual, si con lo que se sorteó en una aparece en
 * su renglón de la otra, o si las dos tienen su correo, su teléfono o su documento. Un número de inscripción igual no alcanza.
 */
function whoIsIn(list: Crowd): (other: Crowd) => Set<string> {
  const among = isAmong(list.names);
  const drawn = new Set(list.names.flatMap((n) => [n.key, ...n.readings]));
  return ({ names, rows, serial }) =>
    new Set([
      ...names.filter((n) => among(n) || list.rows.has(n.key) || n.readings.some((r) => list.rows.has(r))).map((n) => n.key),
      ...[...rows].filter(([cell]) => drawn.has(cell) || (list.rows.has(cell) && isTheirs(cell) && !serial?.has(cell) && !list.serial?.has(cell))).map(([, who]) => who),
    ]);
}

const sizeOf = ({ names }: Crowd): number => new Set(names.map((n) => n.key)).size;
const meet = (a: Crowd, b: Crowd, enough: Enough): boolean => enough(Math.min(whoIsIn(a)(b).size, whoIsIn(b)(a).size), sizeOf(a), sizeOf(b));

/** Si dos listas son la misma gente: vuelven varias personas, o la mitad o más de la lista más corta. Alcanza para preguntar. */
export const sameCrowd = (a: Crowd, b: Crowd): boolean => meet(a, b, (common, x, y) => common >= MANY_AGAIN || half(common, Math.min(x, y)));

/** Si dos listas son casi la misma: comparten la mitad de la más corta. Con unas pocas personas en común no alcanza, que pueden ser dos grupos. */
const sameList = (a: Crowd, b: Crowd): boolean => meet(a, b, (common, x, y) => half(common, Math.min(x, y)));

/** Un pedido que espera o que ya tuvo un no: entre quiénes, y quiénes de ellos ya estaban en los sorteos por los que se preguntó. */
export interface Asked {
  readonly crowd: Crowd;
  readonly again: Crowd;
}

/** Si dos pedidos son el mismo, para que un no valga también para el que sigue. Si no, sería contestar por la persona sobre otro grupo. */
export const sameAsk = (a: Asked, b: Asked): boolean => sameList(a.crowd, b.crowd);

/**
 * Si en los dos pedidos vuelve alguien en común. Mirando las listas no se distingue otro evento de la misma gente con otro relleno, así que
 * se pregunta aparte, y esto pone el tope: con relleno nuevo cada vez se podía insistir hasta que dijera que sí por cansancio.
 */
export const someoneAgain = (a: Asked, b: Asked): boolean => meet(a.again, b.again, (common) => common > 0);

/**
 * Si un no alcanza a una lista por la que no habría que preguntar: es casi la misma de aquel pedido, y sigue alguien de los que ya habían
 * estado en un sorteo. Sin ninguno de ellos es gente que nunca estuvo en un sorteo, y sacarlos es justo lo que se hace después de un no.
 */
export const reaches = (no: Asked, crowd: Crowd): boolean => sameAsk(no, { crowd, again: crowd }) && someoneAgain(no, { crowd, again: crowd });

/** Si la persona ya dijo que no y a este pedido no hay que preguntarlo, cómo se cuenta. */
export function saidNo(mine: Asked, refused: readonly Asked[]): string | undefined {
  if (refused.some((no) => sameAsk(no, mine))) return "The person said no to another draw with these people.";
  const about = refused.filter((no) => someoneAgain(no, mine)).length;
  return about >= MOST_REFUSED ? `The person already said no ${about} times to draws with some of these people.` : undefined;
}

export class RepeatGuard {
  private readonly past: Known[] = [];
  /** De cada sorteo, los de antes que son del mismo grupo (`sameList`). Se compara una vez, al anotarlo: hacerlo por cada nombre trababa el programa. */
  private readonly alike = new Map<Known, ReadonlySet<Known>>();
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
   * Los sorteos que ya se hicieron entre esta gente (`sameCrowd`): así no sirve cambiar un nombre, sumar a alguien o partir la lista. Y los
   * de quien ya estuvo en dos, aunque el resto sea siempre otra gente: así no sirve rellenar. `elsewhere` son los sellos de esta lista exacta que ya están en la red.
   */
  before(crowd: Crowd, elsewhere: readonly Before[]): Before[] {
    return this.among(this.past, crowd, elsewhere);
  }

  /** Lo mismo, solo con los sorteos de listas de archivos: el asistente no escribió esos nombres, así que no se entera de quién está. */
  beforeFromFiles(crowd: Crowd): Before[] {
    return this.among(this.past.filter((p) => !p.written), crowd, []);
  }

  private among(known: readonly Known[], crowd: Crowd, elsewhere: readonly Before[]): Before[] {
    const found = new Map<string, Before>();
    // Los de esta misma lista ya vienen en `elsewhere`: contarlos otra vez como otro grupo haría frenar por quien estuvo en uno solo.
    const past = known.filter((p) => p.here || !p.draws.every((d) => elsewhere.some((e) => e.id === d.id)));
    const again = this.oftenDrawn(crowd, past);
    for (const p of past) {
      if (!again.has(p) && !sameCrowd(crowd, p)) continue;
      for (const d of p.draws) if (p.here || !this.isHere(d.id)) found.set(d.id, { ...d, ...(p.written && !crowd.written ? { guessed: true } : {}) });
    }
    // La lista exacta ya es de todos: está en la red con su número.
    for (const e of elsewhere) found.set(e.id, { id: e.id, what: e.what, ...(e.stranger ? { stranger: true } : {}) });
    return [...found.values()];
  }

  /** Quiénes de esta lista ya estuvieron en esos sorteos. */
  again(crowd: Crowd, before: readonly Before[]): Crowd {
    const back = new Set(this.past.filter((p) => p.draws.some((d) => before.some((b) => b.id === d.id))).flatMap((p) => [...whoIsIn(p)(crowd)]));
    return { names: crowd.names.filter((n) => back.has(n.key)), rows: new Map([...crowd.rows].filter(([, who]) => back.has(who))), serial: crowd.serial, written: crowd.written };
  }

  /**
   * Los sorteos donde ya estuvo alguien de esta lista que no puede estar en uno más sin que se pregunte. Un segundo premio entre la misma
   * gente ya lo aprobó la persona: los dos cuentan como uno, y no frenan a otro grupo donde va alguien de ese.
   */
  private oftenDrawn(crowd: Crowd, known: readonly Known[]): Set<Known> {
    const often = new Set<Known>();
    if (known.length < MOST_APART) return often;
    const seen = new Map<string, Known[]>();
    for (const p of known) for (const who of whoIsIn(p)(crowd)) seen.set(who, [...(seen.get(who) ?? []), p]);
    for (const draws of seen.values()) if (this.apart(draws) >= MOST_APART) for (const p of draws) often.add(p);
    return often;
  }

  /** Cuántos grupos distintos hay entre esos sorteos, que van en el orden en que se anotaron. */
  private apart(draws: readonly Known[]): number {
    return draws.filter((d, i) => !draws.slice(0, i).some((before) => this.alike.get(d)?.has(before))).length;
  }

  /** Antes de sellar uno más. `onTheWay` son los que se mandaron y todavía no se sabe si entraron: también cuentan. */
  room(onTheWay = 0): void {
    // Los que solo se vieron en la red no: los puede haber sellado cualquiera.
    const sealed = this.past.filter((p) => p.here).length + onTheWay;
    if (sealed < this.maxDraws) return;
    throw problem(
      "too-many-draws",
      `This session already sealed ${sealed} draws, and that is the most.`,
      "Do not look for a way around it. Tell the person: they can open a new session if they really need more.",
    );
  }

  add(draw: PastDraw): void {
    if (this.isHere(draw.id)) return;
    this.remember({ names: draw.names, rows: draw.rows, serial: draw.serial, written: draw.written, draws: [{ id: draw.id, what: draw.what }], here: true });
  }

  /**
   * Esta gente ya tenía sorteos en la red. Hay que acordarse: ahí se busca la lista exacta, y con un nombre cambiado no aparecía nada y se
   * sellaba sin preguntar, también después de un no.
   */
  notice(list: string, crowd: Crowd, draws: readonly Before[]): void {
    const fresh = draws.filter((d) => !this.isHere(d.id));
    if (!fresh.length) return;
    const known = this.past.find((p) => p.list === list && p.written === crowd.written);
    if (!known) return this.remember({ ...crowd, draws: fresh, here: false, list });
    known.draws = fresh;
    known.rows = new Map([...known.rows, ...crowd.rows]);
  }

  private isHere(id: string): boolean {
    return this.past.some((p) => p.here && p.draws.some((d) => d.id === id));
  }

  private remember(known: Known): void {
    this.alike.set(known, new Set(this.past.filter((p) => sameList(p, known))));
    this.past.push(known);
  }

  lookup(name: string): void {
    this.ask([personKey(name)], () => badOption(`Only ${MAX_LOOKUPS} different names can be given chances in a session.`, "Ask the person to add a column with the entries to the file, and pass entries with its name."));
  }

  /**
   * Las lecturas de estos nombres que todavía no se contaron, o nada si son tantas que no entran. Los que ya salieron los sabe, si los
   * escribe como salieron: con las letras de alguien que ganó y algunas en un círculo se podía preguntar gratis por otra persona.
   */
  private unknown(names: readonly PersonName[], cameOut: ReadonlySet<string>): string[] | undefined {
    const left = names.filter((n) => !cameOut.has(formOf(n)));
    if (left.some((n) => !n.whole)) return undefined;
    return [...new Set(left.flatMap((n) => n.readings))].filter((r) => !this.asked.has(r));
  }

  /**
   * Antes de comparar nombres que escribió el asistente con una lista que no vio. "Ya se sorteó" también dice que están, así que salen
   * de la misma cuenta que las chances. No cuentan los que salieron de una lista de un archivo, que ya sabe que están. Los de un
   * sorteo que escribió él sí: sabe cómo se llaman, y no si están. Uno que se puede leer como varios cuesta lo que cuestan todos.
   */
  lookupWritten(names: readonly PersonName[], cameOut: ReadonlySet<string>): void {
    this.ask(
      this.unknown(names, cameOut),
      () => badOption(`Only ${MAX_LOOKUPS} names written in a program can be compared with the lists of this session.`, "Save the names in a file of the folder, one per line, and read it with tinkazo.list()."),
    );
  }

  /**
   * Lo mismo, al revés: los nombres escritos se sortearon antes de leer el archivo, y "ya se sorteó" dice que varios están. Cada sorteo
   * así es una pregunta más, salvo que sus nombres ya se hayan contado.
   */
  lookupEarlier(cameOut: ReadonlySet<string>): void {
    this.ask(
      this.past.filter((p) => p.written && this.unknown(p.names, cameOut)?.length !== 0).map((p) => `draw ${p.draws[0]?.id}`),
      () => badOption(`Only ${MAX_LOOKUPS} names or lists written in a program can be compared with the files of a session.`, "Tell the person: they can open a new session and draw from the file first."),
    );
  }

  /** Si hay un sorteo entre gente de un archivo: sus nombres el asistente no los sabe. */
  get holdsHidden(): boolean {
    return this.past.some((p) => !p.written);
  }

  /** Todos o ninguno: un pedido que no entra no gasta la cuenta de los que siguen. */
  private ask(names: readonly string[] | undefined, tooMany: () => Error): void {
    if (!names) throw tooMany();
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
  if (text.length < MIN_REASON || text.length > MAX_REASON || (text.match(/[\p{L}\p{N}]/gu) ?? []).length < MIN_REASON_LETTERS) {
    throw badOption(`reason has to say why, with words, in ${MIN_REASON} to ${MAX_REASON} characters.`, 'For example reason: "second prize, without the first winner".');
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
