import { isTurnPrize } from "../../../src/modos/turnos";
import { TinkazoError, onlyKnownOptions, onlyTrueOrFalse } from "./errors";
import { preparePeople, type PreparedList } from "./people";
import { endsLikeRule, makeRule, type Language } from "./rule";
import type { AppPeople, SealOptions } from "./types";

const MAX_WHAT_BYTES = 160;

const SEAL_OPTIONS = ["what", "people", "winners", "alternates", "order", "sameCanWinTwice", "repeated", "codes", "onTickets", "language", "signal", "onProgress"] as const;

export const wholeNumber = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

export const checkLanguage = (language: unknown): void => {
  if (language !== undefined && language !== "es" && language !== "en") throw new TinkazoError("option-invalid", 'language is "es" or "en".', "Leave it out to use the usual one.");
};

export function reviewList(options: SealOptions<AppPeople>, onErrors?: (errors: readonly TinkazoError[]) => void): PreparedList {
  if (!options || typeof options !== "object") throw new TinkazoError("option-invalid", "seal() takes an object.", "Pass what, people and winners.");
  onlyKnownOptions(options, SEAL_OPTIONS, "seal()");
  onlyTrueOrFalse(options, ["codes"]);
  if (options.onTickets !== undefined && (options.codes !== true || typeof options.onTickets !== "function")) {
    throw new TinkazoError("option-invalid", "onTickets is a function, and it goes with codes: true.", "Leave it out if the list has names.");
  }
  return preparePeople(options.people, options.repeated, options.codes === true, onErrors);
}

export function reviewPlaces(o: Pick<SealOptions, "order" | "winners" | "alternates" | "sameCanWinTwice">, entries: number[], maxPlaces: number, language: Language) {
  const order = o.order === true;
  if (order && o.winners !== undefined) throw new TinkazoError("option-invalid", "With order: true everyone gets a place, so winners is left out.", "Remove winners.");
  if (order && o.alternates) throw new TinkazoError("option-invalid", "With order: true there are no alternates.", "Remove alternates.");
  const winners = order ? entries.length : o.winners;
  if (!wholeNumber(winners) || winners < 1) throw new TinkazoError("winners-invalid", "winners has to be a whole number, 1 or more.", "Say how many win, or pass order: true to put everyone in order.");
  const alternates = o.alternates ?? 0;
  if (!wholeNumber(alternates) || alternates < 0) throw new TinkazoError("winners-invalid", "alternates has to be a whole number, 0 or more.", "Leave it out if there are none.");
  return makeRule({
    entries,
    winners,
    alternates,
    order,
    sameCanWinTwice: o.sameCanWinTwice === true,
    maxPlaces,
    language,
  });
}

/** El texto que se sella, con su regla, y cuántos lugares se piden. */
export function describeDraw(o: SealOptions<AppPeople>, list: PreparedList, maxPlaces: number, defaultLanguage: Language): { meta: string; places: number } {
  onlyTrueOrFalse(o, ["order", "sameCanWinTwice"]);
  const order = o.order === true;
  const language = o.language ?? defaultLanguage;
  checkLanguage(o.language);
  const what = typeof o.what === "string" ? o.what.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if (!what) throw new TinkazoError("what-invalid", "what is missing: say what is being drawn.", 'For example what: "3 places at the workshop".');
  if (endsLikeRule(what)) {
    throw new TinkazoError("what-invalid", "what cannot end with a sentence about who wins: that part is written by the draw itself.", "Leave only what is being drawn.");
  }
  const rule = reviewPlaces(o, list.people.map(p => p.entries), maxPlaces, language);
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
