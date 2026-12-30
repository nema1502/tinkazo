import { JUEGOS } from "../../../src/games/pixi/kit/catalogo";
import { isTurnOrder } from "../../../src/modos/turnos";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { RANGOS, SELECTOR, cabenLosPremios, limiteVisible, recomendar, type Recomendacion } from "../../../src/ui/recomendar";
import { TinkazoError, onlyTrueOrFalse, type ErrorCode } from "./errors";
import { MAX_LIST, type PreparedList } from "./people";
import { describeDraw, reviewList, reviewPlaces, wholeNumber } from "./review";
import type { AppPeople, SealOptions } from "./types";

// Es la red que admite connect(). No se consulta el contrato.
const maxPlaces = topeDeLaRed(deployments.testnet);

export interface Diagnostic {
  code: ErrorCode;
  /** One-based input rows, empty for draw-wide issues. */
  positions: number[];
}

interface Reviewed {
  /** Unique people. */
  people: number;
  /** Chances in total. */
  entries: number;
  /** Winners plus alternates. */
  places: number;
  /** True if it is an order of turns. */
  order: boolean;
}

/** If `ok`, every count is there. If not, `errors` has at least one, and what could not be known is null. */
export type DrawReview =
  | ({ ok: true; warnings: Diagnostic[]; errors: [] } & Reviewed)
  | ({ ok: false; warnings: Diagnostic[]; errors: Diagnostic[] } & { [K in keyof Reviewed]: Reviewed[K] | null });

export function reviewDraw(options: SealOptions<AppPeople>): DrawReview {
  let rowErrors: readonly TinkazoError[] | undefined;
  let list: PreparedList | undefined;
  const warnings: Diagnostic[] = [];
  try {
    list = reviewList(options, errors => { rowErrors = errors; });
    const { people, lines, repeatedRows } = list;
    if (repeatedRows.length) warnings.push({ code: "name-repeated", positions: [...repeatedRows] });
    const { places, meta } = describeDraw(options, list, maxPlaces, "en");
    return { ok: true, people: people.length, entries: lines.length, places, order: isTurnOrder(lines.length, places, meta), warnings, errors: [] };
  } catch (error) {
    if (!(error instanceof TinkazoError)) throw error;
    // Ni el mensaje ni las claves desconocidas: quien integra pudo poner ahí un nombre.
    const errors = (rowErrors ?? [error]).map(({ code, details }): Diagnostic => ({ code, positions: Array.isArray(details.positions) ? details.positions : [] }));
    return { ok: false, people: list?.people.length ?? null, entries: list?.lines.length ?? null, places: null, order: null, warnings, errors };
  }
}

export interface GameInfo {
  id: string;
  hidden: boolean;
}

export function listGames(): GameInfo[] {
  return [
    ...SELECTOR.map(id => ({ id, hidden: false })),
    ...JUEGOS.filter(g => !SELECTOR.includes(g.id)).map(({ id }) => ({ id, hidden: true })),
  ];
}

export interface GameCounts extends Pick<SealOptions, "order" | "winners" | "alternates"> {
  /** Total entries on screen, not unique names. */
  entries: number;
}

/** Why a game does not fit. */
export type GameReason =
  /** Fewer entries than the game needs. `limit` is the least. */
  | "too-few-entries"
  /** More entries than the game can show. `limit` is the most. */
  | "too-many-entries"
  /** More winners plus alternates than the game can show. `limit` is the most. */
  | "too-many-winners"
  /** The same, in an order of turns. */
  | "too-many-turns"
  /** The game speaks of prizes, and an order of turns has none. */
  | "not-for-turns";

export interface GameRecommendation {
  id: string;
  status: "incompatible" | "discouraged" | "neutral" | "recommended";
  /** True if the game looks its best with that many entries. */
  ideal: boolean;
  /** Set when status is "incompatible" or "discouraged", and null otherwise. */
  reason: GameReason | null;
  /** The number that goes with `reason`, if it has one. */
  limit: number | null;
}

/** El mismo motivo que muestra el selector, en el mismo orden: primero los puestos, después los turnos y al final la cantidad. */
function whyNot({ game, fits, apagado }: Recomendacion, entries: number, places: number, order: boolean): Pick<GameRecommendation, "reason" | "limit"> {
  const { minimo = 0, maximo = Infinity, premios = Infinity } = RANGOS[game] ?? {};
  if (fits !== false) return { reason: null, limit: null };
  if (places > premios) return { reason: order ? "too-many-turns" : "too-many-winners", limit: premios };
  if (apagado) return { reason: "not-for-turns", limit: null };
  return entries > maximo ? { reason: "too-many-entries", limit: maximo } : { reason: "too-few-entries", limit: minimo };
}

export function recommendGames(counts: GameCounts): GameRecommendation[] {
  const { entries, order, winners, alternates } = counts;
  if (!wholeNumber(entries) || entries < 2 || entries > MAX_LIST) {
    throw new TinkazoError("entries-invalid", `Expected 2 to ${MAX_LIST} entries.`, "Count every entry.");
  }
  onlyTrueOrFalse(counts, ["order"]);
  // Sin nombres solo sabemos cuántas líneas hay. La distribución se valida en reviewDraw.
  const { places } = reviewPlaces({ order, winners, alternates }, Array(entries).fill(1), maxPlaces, "en");
  return recomendar(entries, places, order).games.map((found) => {
    const { game, apagado, fits, ideal } = found;
    const status = apagado || !cabenLosPremios(game, places) || (game === "wheel" && limiteVisible(game, entries)?.clave === "recHasta")
      ? "incompatible" : fits === false ? "discouraged" : fits ? "recommended" : "neutral";
    return { id: game, status, ideal, ...whyNot(found, entries, places, order === true) };
  });
}
