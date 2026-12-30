import { randomUUID } from "node:crypto";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { TinkazoError } from "../../sdk/src/errors";
import { recommendGames } from "../../sdk/src/offline";
import { preparePeople } from "../../sdk/src/people";
import { endsLikeRule, makeRule } from "../../sdk/src/rule";
import type { People } from "../../sdk/src/types";
import { gameName } from "./games";
import { readReason, visibleText, type Crowd } from "./guard";
import { Refusal, type AccountBrake, type Review } from "./repeat";

const network = "testnet";
const lifetime = 10 * 60_000;
const input = z.strictObject({
  list: z.string().min(1).max(128), what: z.string().min(1).max(160),
  winners: z.int().positive(), alternates: z.int().nonnegative().default(0),
  repeated: z.enum(["error", "once"]).default("error"),
  reason: z.string().max(200).optional(), game: z.string().max(64).optional(), language: z.enum(["es", "en"]).default("es"),
});

/** Una lista que abrió la persona, con lo que su archivo dice de cada quien: con eso el freno reconoce a la misma gente con otro nombre. */
export interface OpenList extends Pick<Crowd, "rows" | "serial"> {
  readonly people: People;
}

interface Connection {
  authorizedAccount(): string | undefined;
  allowedGames(account: string): readonly string[];
  /** Solo listas que la persona abrió en esta conexión, nunca nombres escritos por el asistente. No se guardan. */
  lookup(account: string, list: string): OpenList | undefined;
  now(): number;
  /** Siempre la misma instancia para una cuenta: es la que usa también `create` (remote.ts). */
  brake(account: string): AccountBrake;
}

function reply(data: object, isError = false): CallToolResult {
  return { isError, content: [{ type: "text", text: JSON.stringify(data) }] };
}
const fail = (error: string, es: string, en: string) => reply({ error, es, en }, true);
const refuse = (e: Refusal) => reply(e.toJSON(), true);
const stale = () => refuse(new Refusal("review-required"));
const denied = () => fail("permission-required", "Autorizá el acceso.", "Authorize access.");

/** Lo que tiene que seguir igual entre la revisión y el sí. */
const sourceOf = ({ people, rows, serial }: OpenList): string => JSON.stringify([people, [...rows], [...(serial ?? [])]]);

/** Una instancia por conexión. No se instala en el servidor local. */
export function registerPreparation(server: McpServer, connection: Connection): void {
  let draft: { review: Review; source: string } | undefined;
  let latest = 0;
  /** Los que la persona ya confirmó: repetir su revisión entrega el mismo número. */
  const confirmed = new Map<string, Review>();

  server.registerTool("prepare_draw", {
    description: "Revisá el sorteo sin sellar. Mostrá el resumen y pedí confirmación. / Review without sealing. Show the summary and ask for confirmation.",
    inputSchema: input,
  }, async (args) => {
    const turn = ++latest;
    try {
      const account = connection.authorizedAccount();
      if (!account) return denied();
      if (draft && connection.now() >= draft.review.expiresAt) draft = undefined;
      if (draft && account !== draft.review.account) return denied();
      draft = undefined;
      const { list, winners, alternates, repeated, language } = args;
      const opened = connection.lookup(account, list);
      if (!opened) return denied();
      const prepared = preparePeople(opened.people, repeated);
      const reason = readReason(args.reason);
      const count = prepared.people.length;
      const rule = makeRule({
        entries: prepared.people.map(p => p.entries), winners, alternates, language,
        order: false, sameCanWinTwice: false, maxPlaces: topeDeLaRed(deployments.testnet),
      });
      const what = visibleText(args.what.normalize("NFC"), "what");
      const fits = (text: string) => Buffer.byteLength(text + rule.note) <= 160;
      if (!what || endsLikeRule(what) || !fits(what)) {
        return fail("what-invalid", "Escribí solo el premio en pocas palabras.", "Briefly describe just the prize.");
      }
      const allowed = connection.allowedGames(account);
      const supported = recommendGames({ entries: prepared.lines.length, winners, alternates }).filter((g) => allowed.includes(g.id) && g.status !== "incompatible");
      const preferred = supported.filter((g) => g.status !== "discouraged");
      const suggestions = (preferred.length ? preferred : supported).map(({ id }) => ({ id, name: gameName(id, language) }));
      const selected = supported.find((g) => g.id === (args.game ?? suggestions[0]?.id));
      if (!selected) return reply({ error: "choose-game", suggestions, es: "Elegí otro juego.", en: "Choose another game." }, true);
      const game = selected.id;
      const revision = randomUUID();
      const expiresAt = connection.now() + lifetime;
      const options = Object.freeze({ what, winners, alternates, language, people: Object.freeze(prepared.people.map((p) => Object.freeze(p))) });
      const review: Review = { account, list, listHash: prepared.hashHex, rows: opened.rows, serial: opened.serial, revision, expiresAt, network, options, reason, game };
      const { before, what: sealedText } = await connection.brake(account).look(review);
      if (!fits(sealedText)) return fail("what-invalid", "El premio y el motivo no entran juntos. Acortá uno de los dos.", "The prize and the reason do not fit together. Make one of them shorter.");
      // Mientras se consultaba la red pudo cambiar la cuenta o llegar otro pedido, que es el que vale.
      if (turn !== latest || connection.authorizedAccount() !== account) return stale();
      const es = language === "es";
      const warnings: string[] = [];
      if (before.length) warnings.push(es ? "Esta gente ya estuvo en un sorteo. Al confirmar, Tinkazo le pregunta a la persona si quiere otro. El motivo queda público." : "These people were already in a draw. On confirming, Tinkazo asks the person if they want another one. The reason is public.");
      if (selected.status === "discouraged") warnings.push(es ? "No recomendamos este juego para esta cantidad de participaciones." : "We do not recommend this game for this many entries.");
      if (!args.game) warnings.push(es ? `Si confirmás, el juego va a ser ${gameName(game, language)}.` : `If you confirm, the game will be ${gameName(game, language)}.`);
      if (count !== opened.people.length) warnings.push(es ? "Cada nombre repetido cuenta una vez." : "Repeated names count once.");
      draft = { review: { ...review, seen: before.map((b) => b.id) }, source: sourceOf(opened) };
      return reply({
        revision, expiresAt, what: sealedText, count, winners, alternates, network, game, gameName: gameName(game, language), suggestions, warnings,
        ...(before.length ? { before: before.map(({ id, what: earlier }) => ({ id, what: earlier })) } : {}),
      });
    } catch (e) {
      if (e instanceof Refusal) return refuse(e);
      return fail(e instanceof TinkazoError ? e.code : "invalid", "Revisá la lista, el premio, los puestos y el motivo.", "Check the list, prize, places and reason.");
    }
  });

  server.registerTool("draw", {
    description: "Solo tras el sí de la persona, confirmá la revisión. Con false cancelás. / Confirm this revision only after the person agrees. Use false to cancel.",
    inputSchema: z.strictObject({ revision: z.uuid(), confirm: z.boolean() }),
  }, async ({ revision, confirm }) => {
    try {
      const account = connection.authorizedAccount();
      if (!account) return denied();
      let review = confirmed.get(revision);
      if (review && (review.account !== account || !confirm)) return stale();
      const kept = draft;
      if (!review) {
        if (!kept || kept.review.revision !== revision || kept.review.account !== account) return stale();
        draft = undefined;
        if (!confirm) return reply({ cancelled: true });
        review = kept.review;
        const opened = connection.lookup(account, review.list);
        if (!opened || kept.source !== sourceOf(opened) || connection.now() >= review.expiresAt) return stale();
      }
      if (!connection.allowedGames(account).includes(review.game)) return denied();
      confirmed.set(revision, review);
      try {
        const id = await connection.brake(account).seal(review);
        return reply({ id, network, game: review.game, gameName: gameName(review.game, review.options.language) });
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        // Con `retry` pudo entrar: se sigue preguntando por esa revisión. En los demás casos no se mandó nada, y si solo falta la
        // respuesta de la persona o la red, el borrador vuelve a estar listo hasta que venza.
        if (e.code !== "retry") confirmed.delete(revision);
        if (e.code === "needs-approval" || e.code === "network-down") draft ??= kept;
        return refuse(e);
      }
    } catch {
      return stale();
    }
  });
}
