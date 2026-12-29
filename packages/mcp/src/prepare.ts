import { randomUUID } from "node:crypto";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { cabenLosPremios, juegoPorDefecto, limiteVisible, recomendar } from "../../../src/ui/recomendar";
import { TinkazoError } from "../../sdk/src/errors";
import { preparePeople } from "../../sdk/src/people";
import { endsLikeRule, makeRule } from "../../sdk/src/rule";
import type { People, SealOptions } from "../../sdk/src/types";
import { MAX_DRAWS, visibleText } from "./guard";

const network = "testnet";
const lifetime = 10 * 60_000;
const input = z.strictObject({
  list: z.string().min(1).max(128), what: z.string().min(1).max(160),
  winners: z.int().positive(), alternates: z.int().nonnegative().default(0),
  repeated: z.enum(["error", "once"]).default("error"),
  game: z.string().max(64).optional(), language: z.enum(["es", "en"]).default("es"),
});

export interface Confirmation {
  readonly account: string;
  readonly revision: string;
  readonly expiresAt: number;
  readonly network: typeof network;
  readonly list: string;
  readonly options: Readonly<SealOptions>;
  readonly game: string;
}

interface Connection {
  authorizedAccount(): string | undefined;
  allowedGames(account: string): readonly string[];
  lookup(account: string, list: string): People | undefined;
  now(): number;
  /** Aplica los controles de Session incluso para revisiones distintas de la misma lista. */
  guardedSealOnce(review: Confirmation): Promise<string | "blocked">;
  /** Solo consulta. Nunca inicia un sello. */
  recover(account: string, revision: string): Promise<string | undefined>;
}

function reply(data: object, isError = false): CallToolResult {
  return { isError, content: [{ type: "text", text: JSON.stringify(data) }] };
}
const fail = (error: string, es: string, en: string) => reply({ error, es, en }, true);
const stale = () => fail("review-required", "Volvé a preparar el sorteo.", "Prepare the draw again.");
const denied = () => fail("permission-required", "Autorizá el acceso.", "Authorize access.");

interface Attempt {
  account: string;
  game: string;
  result?: Promise<string | undefined>;
}

/** Una instancia por conexión. No se instala en el servidor local. */
export function registerPreparation(server: McpServer, connection: Connection): void {
  let draft: { review: Confirmation; source: string } | undefined;
  const attempts = new Map<string, Attempt>();
  const rejected = new Map<string, Attempt>();
  const blocked = () => fail("blocked", "No se autorizó otro sello.", "Another seal was not authorized.");

  server.registerTool("prepare_draw", {
    description: "Revisá el sorteo sin sellar. Mostrá el resumen y pedí confirmación. / Review without sealing. Show the summary and ask for confirmation.",
    inputSchema: input,
  }, (args) => {
    try {
      const account = connection.authorizedAccount();
      if (!account) return denied();
      if (draft && connection.now() >= draft.review.expiresAt) draft = undefined;
      if (draft && account !== draft.review.account) return denied();
      draft = undefined;
      const { list, winners, alternates, repeated, language } = args;
      const people = connection.lookup(account, list);
      if (!people) return denied();
      const prepared = preparePeople(people, repeated);
      const count = prepared.people.length;
      const rule = makeRule({
        entries: prepared.people.map(p => p.entries), winners, alternates, language,
        order: false, sameCanWinTwice: false, maxPlaces: topeDeLaRed(deployments.testnet),
      });
      const what = visibleText(args.what.normalize("NFC"), "what");
      if (!what || endsLikeRule(what) || Buffer.byteLength(what + rule.note) > 160) {
        return fail("what-invalid", "Escribí solo el premio en pocas palabras.", "Briefly describe just the prize.");
      }
      const entries = prepared.lines.length;
      const allowed = connection.allowedGames(account);
      const supported = recomendar(entries, rule.places).games.filter(({ game }) =>
        allowed.includes(game) && cabenLosPremios(game, rule.places) &&
        !(game === "wheel" && limiteVisible(game, entries)?.clave === "recHasta"),
      );
      const preferred = supported.filter(g => g.fits !== false);
      const suggestions = (preferred.length ? preferred : supported).map(g => g.game);
      const usual = juegoPorDefecto(entries, rule.places);
      const choice = args.game ?? (suggestions.includes(usual) ? usual : suggestions[0]);
      const selected = supported.find(g => g.game === choice);
      if (!selected) return reply({ error: "choose-game", suggestions, es: "Elegí otro juego.", en: "Choose another game." }, true);
      const { game } = selected;
      const warnings = [];
      if (selected.fits === false) warnings.push(language === "es" ? "No recomendamos este juego para esta cantidad de participaciones." : "We don’t recommend this game for this many entries.");
      if (!args.game) warnings.push(language === "es" ? `Si confirmás, se verá ${game}.` : `If you confirm, you’ll see ${game}.`);
      if (count !== people.length) warnings.push(language === "es" ? "Cada nombre repetido cuenta una vez." : "Repeated names count once.");
      const revision = randomUUID();
      const expiresAt = connection.now() + lifetime;
      const options = Object.freeze({ what, winners, alternates, language, people: Object.freeze(prepared.people.map(p => Object.freeze(p))) });
      const review = Object.freeze({ account, list, revision, expiresAt, network, options, game });
      draft = { review, source: JSON.stringify(people) };
      return reply({ revision, expiresAt, what, count, winners, alternates, network, game, suggestions, warnings });
    } catch (e) {
      return fail(e instanceof TinkazoError ? e.code : "invalid", "Revisá la lista, el premio y los puestos.", "Check the list, prize and places.");
    }
  });

  // Un corte puede llegar incluso antes de que el adaptador devuelva la promesa.
  async function submit(review: Confirmation) {
    return connection.guardedSealOnce(review);
  }

  server.registerTool("draw", {
    description: "Solo tras el sí de la persona, confirmá la revisión. Con false cancelás. / Confirm this revision only after the person agrees. Use false to cancel.",
    inputSchema: z.strictObject({ revision: z.uuid(), confirm: z.boolean() }),
  }, async ({ revision, confirm }) => {
    try {
      const account = connection.authorizedAccount();
      if (!account) return denied();
      let attempt = attempts.get(revision) ?? rejected.get(revision);
      if (attempt) {
        if (attempt.account !== account || !confirm) return stale();
        if (!connection.allowedGames(account).includes(attempt.game)) return denied();
        attempt.result ??= connection.recover(account, revision);
      } else {
        if (!draft || draft.review.revision !== revision || draft.review.account !== account) return stale();
        const { review, source } = draft;
        draft = undefined;
        if (!confirm) return reply({ cancelled: true });
        if (!connection.allowedGames(account).includes(review.game)) return denied();
        if (source !== JSON.stringify(connection.lookup(account, review.list)) || connection.now() >= review.expiresAt) return stale();
        // Reservar antes de ceder el turno. El adaptador controla también otras conexiones.
        if (attempts.size >= MAX_DRAWS) return blocked();
        attempt = { account, game: review.game };
        attempts.set(revision, attempt);
        attempt.result = submit(review);
      }
      const pending = attempt.result;
      const id = await pending.catch(() => undefined);
      if (id === "blocked") {
        if (attempts.delete(revision)) {
          rejected.set(revision, attempt);
          if (rejected.size > MAX_DRAWS) rejected.delete(rejected.keys().next().value!);
        }
        return blocked();
      }
      if (typeof id !== "string" || !/^[1-9]\d{0,19}$/.test(id)) {
        if (attempt.result === pending) delete attempt.result;
        return fail("retry", "Consultá otra vez con la misma revisión.", "Retry with the same revision.");
      }
      return reply({ id, network, game: attempt.game });
    } catch {
      return stale();
    }
  });
}
