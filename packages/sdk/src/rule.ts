import { cierraComoReparto, nombreDePersona } from "../../../src/participaciones";
import { TinkazoError } from "./errors";

/**
 * Cuántos lugares se sortean y quién se lleva cada uno.
 *
 * El contrato elige lugares de la lista (docs/protocolo.md, sección 5). Cuando alguien tiene varias participaciones, dos de esos
 * lugares pueden ser suyos. Para que nadie gane dos veces en el mismo sorteo se piden de entrada los lugares que alcanzan en el
 * peor de los casos, y ganan las primeras personas distintas, en el orden en que salieron. Es la regla de docs/protocolo-v3.md,
 * sección 8.5: cada quien se queda con lo primero que le toca, y lo demás pasa a quien sigue.
 *
 * La regla se escribe con palabras en el texto que se sella, antes de que exista el número. Así nadie puede cambiarla después, la
 * lee cualquiera en el comprobante, y `verify` la vuelve a aplicar.
 *
 * Eso lo sabe este paquete y todavía no la página que abre el comprobante (src/verify.ts): ella nombra a una persona ganadora por
 * cada lugar que salió. Con lugares de más mostraría como ganadoras a personas que no ganaron, y las pondría en el mensaje para
 * compartir. Por eso `makeRule` no deja sellar un sorteo así hasta que la página lea la regla.
 *
 * Con una participación por persona y sin suplentes no hay regla que escribir: es el sorteo de siempre.
 */

export type Language = "es" | "en";

export interface Rule {
  readonly winners: number;
  readonly alternates: number;
  /** Cuántos lugares se le piden al contrato. */
  readonly places: number;
  /** Lo que se suma al texto que se sella, o vacío. */
  readonly note: string;
}

/** El peor caso: quienes más participaciones tienen salen primero y con todas. */
export function placesFor(entries: readonly number[], people: number): number {
  const heaviest = [...entries].sort((a, b) => b - a).slice(0, people - 1);
  return heaviest.reduce((sum, n) => sum + n, 0) + 1;
}

const WORDS: Record<Language, { winners: (n: number) => string; alternates: (n: number) => string }> = {
  en: {
    winners: (n) => (n === 1 ? "the first person wins" : `the first ${n} different people win`),
    alternates: (n) => (n === 1 ? "the next one is the alternate" : `the next ${n} are alternates`),
  },
  es: {
    winners: (n) => (n === 1 ? "gana la primera persona" : `ganan las primeras ${n} personas distintas`),
    alternates: (n) => (n === 1 ? "la siguiente es suplente" : `las ${n} siguientes son suplentes`),
  },
};

const noteFor = (language: Language, winners: number, alternates: number): string =>
  ` (${WORDS[language].winners(winners)}${alternates ? `, ${WORDS[language].alternates(alternates)}` : ""})`;

/** Lo mismo, al revés: el grupo del número falta cuando es uno solo. */
const READERS: readonly RegExp[] = [
  / \((?:the first person wins|the first (\d{1,3}) different people win)(, the next one is the alternate|, the next (\d{1,3}) are alternates)?\)$/,
  / \((?:gana la primera persona|ganan las primeras (\d{1,3}) personas distintas)(, la siguiente es suplente|, las (\d{1,3}) siguientes son suplentes)?\)$/,
];

export interface ReadRule {
  /** El texto sin la regla. */
  readonly what: string;
  readonly winners: number;
  readonly alternates: number;
  readonly distinct: boolean;
}

/** Lo que dice el final de un texto, si está escrito como una regla. */
function written(meta: string): Omit<ReadRule, "distinct"> | undefined {
  for (const reader of READERS) {
    const m = reader.exec(meta);
    if (m) return { what: meta.slice(0, m.index), winners: Number(m[1] ?? 1), alternates: m[2] ? Number(m[3] ?? 1) : 0 };
  }
  return undefined;
}

/** Si un texto termina como una regla. Quien sella no lo puede escribir: esa parte la pone el sorteo. */
export const endsLikeRule = (text: string): boolean => written(text) !== undefined;

/**
 * La regla escrita en un texto sellado. Sin ella, gana cada lugar, como en cualquier sorteo de la página.
 *
 * Vale solo si reparte justo los lugares que se sortearon, que es lo que escribe `makeRule`. El texto de un sorteo sellado en la página
 * lo escribe una persona, y puede terminar igual: con dos lugares y "(gana la primera persona)", la página muestra a dos.
 */
export function readRule(meta: string, places: number): ReadRule {
  const rule = written(meta);
  if (rule && rule.winners >= 1 && rule.winners + rule.alternates === places) return { ...rule, distinct: true };
  return { what: meta, winners: places, alternates: 0, distinct: false };
}

export function makeRule(op: {
  entries: readonly number[];
  winners: number;
  alternates: number;
  order: boolean;
  sameCanWinTwice: boolean;
  maxPlaces: number;
  language: Language;
}): Rule {
  const { entries, winners, alternates, order, maxPlaces } = op;
  const people = entries.length;
  const lines = entries.reduce((a, b) => a + b, 0);
  const several = lines > people;
  const wanted = winners + alternates;
  const limit = (places: number): void => {
    if (places <= maxPlaces) return;
    throw new TinkazoError(
      "too-many-places",
      several && !op.sameCanWinTwice
        ? `So that nobody wins twice, this draw needs ${places} places and the network takes up to ${maxPlaces}.`
        : `This draw needs ${places} places and the network takes up to ${maxPlaces}.`,
      several && !op.sameCanWinTwice
        ? "Ask for fewer winners, give fewer entries, or pass sameCanWinTwice: true."
        : "Ask for fewer winners, or split it in several draws.",
      { places, max: maxPlaces },
    );
  };
  if (op.sameCanWinTwice) {
    if (order || alternates) {
      throw new TinkazoError("option-invalid", "sameCanWinTwice does not go with order or alternates.", "Leave out one of them.");
    }
    if (winners > lines) throw new TinkazoError("winners-invalid", `There are ${lines} entries and ${winners} winners were asked for.`, `Ask for ${lines} or fewer.`, { max: lines });
    limit(winners);
    return { winners, alternates: 0, places: winners, note: "" };
  }
  if (wanted > people) {
    throw new TinkazoError(
      "winners-invalid",
      `There are ${people} people and ${wanted} were asked for${alternates ? ", counting alternates" : ""}.`,
      `Ask for ${people} or fewer in total.`,
      { max: people },
    );
  }
  if (!several && !alternates) {
    limit(wanted);
    return { winners, alternates: 0, places: wanted, note: "" };
  }
  const places = order ? lines : several ? placesFor(entries, wanted) : wanted;
  if (places > wanted) {
    throw new TinkazoError(
      "option-invalid",
      order ? "An order needs one entry per person." : "When someone has more entries, a draw can have one winner and no alternates, unless the same person can win twice.",
      order
        ? "Leave out entries, so everyone has one."
        : "Pass sameCanWinTwice: true, ask for one winner, or give everyone one entry. The page that opens the receipt cannot tell yet who is skipped for having won already.",
      { places, wanted },
    );
  }
  limit(places);
  // Con un solo ganador y sin suplentes se pide un lugar: no hay nadie a quien saltear.
  if (places === winners && !alternates) return { winners, alternates, places, note: "" };
  return { winners, alternates, places, note: noteFor(op.language, winners, alternates) };
}

/** Quiénes ganan y quiénes quedan de suplentes, de los lugares que salieron. */
export function applyRule(lines: readonly string[], selected: readonly number[], rule: Pick<ReadRule, "winners" | "alternates" | "distinct">): { winners: string[]; alternates: string[] } {
  // "Mesa 4 (1/2)" sola no es una participación de nadie: así se llama. Lo es si la lista entera cierra como un reparto.
  const shared = cierraComoReparto(lines);
  const names: string[] = [];
  const seen = new Set<string>();
  for (const i of selected) {
    const line = lines[i] ?? "";
    const name = shared ? nombreDePersona(line) : line;
    if (rule.distinct) {
      if (seen.has(name)) continue;
      seen.add(name);
    }
    names.push(name);
  }
  return { winners: names.slice(0, rule.winners), alternates: names.slice(rule.winners, rule.winners + rule.alternates) };
}
