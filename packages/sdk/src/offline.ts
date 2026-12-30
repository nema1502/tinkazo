import { JUEGOS } from "../../../src/games/pixi/kit/catalogo";
import { isTurnOrder } from "../../../src/modos/turnos";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { SELECTOR, cabenLosPremios, limiteVisible, recomendar } from "../../../src/ui/recomendar";
import { TinkazoError, onlyTrueOrFalse, type ErrorCode } from "./errors";
import { MAX_LIST } from "./people";
import { describeDraw, reviewList, reviewPlaces, wholeNumber } from "./review";
import type { AppPeople, SealOptions } from "./types";

// Es la red que admite connect(). No se consulta el contrato.
const maxPlaces = topeDeLaRed(deployments.testnet);

export interface Diagnostic {
  code: ErrorCode;
  /** One-based input rows, empty for draw-wide issues. */
  positions: number[];
}

export interface DrawReview {
  people: number | null;
  entries: number | null;
  places: number | null;
  order: boolean | null;
  warnings: Diagnostic[];
  errors: Diagnostic[];
}

export function reviewDraw(options: SealOptions<AppPeople>): DrawReview {
  const result: DrawReview = { people: null, entries: null, places: null, order: null, warnings: [], errors: [] };
  let rowErrors: readonly TinkazoError[] | undefined;
  try {
    const list = reviewList(options, errors => { rowErrors = errors; });
    result.people = list.people.length;
    result.entries = list.lines.length;
    if (list.repeatedRows.length) result.warnings.push({ code: "name-repeated", positions: [...list.repeatedRows] });
    const { places, meta } = describeDraw(options, list, maxPlaces, "en");
    result.places = places;
    result.order = isTurnOrder(result.entries, places, meta);
  } catch (error) {
    if (!(error instanceof TinkazoError)) throw error;
    // Ni el mensaje ni las claves desconocidas: quien integra pudo poner ahí un nombre.
    for (const { code, details } of rowErrors ?? [error]) {
      result.errors.push({ code, positions: Array.isArray(details.positions) ? details.positions : [] });
    }
  }
  return result;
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

export interface GameRecommendation {
  id: string;
  status: "incompatible" | "discouraged" | "neutral" | "recommended";
  ideal: boolean;
  note: string | null;
  args: number[];
}

export function recommendGames(counts: GameCounts): GameRecommendation[] {
  const { entries, order, winners, alternates } = counts;
  if (!wholeNumber(entries) || entries < 2 || entries > MAX_LIST) {
    throw new TinkazoError("entries-invalid", `Expected 2 to ${MAX_LIST} entries.`, "Count every entry.");
  }
  onlyTrueOrFalse(counts, ["order"]);
  // Sin nombres solo sabemos cuántas líneas hay. La distribución se valida en reviewDraw.
  const { places } = reviewPlaces({ order, winners, alternates }, Array(entries).fill(1), maxPlaces, "en");
  return recomendar(entries, places, order).games.map(({ game, apagado, fits, ideal, note, args }) => ({
    id: game,
    status: apagado || !cabenLosPremios(game, places) || (game === "wheel" && limiteVisible(game, entries)?.clave === "recHasta")
      ? "incompatible" : fits === false ? "discouraged" : fits ? "recommended" : "neutral",
    ideal, note, args,
  }));
}
