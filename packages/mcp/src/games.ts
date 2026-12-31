import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Game } from "../../../src/state";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { RANGOS, SELECTOR } from "../../../src/ui/recomendar";
import { isTinkazoError } from "../../sdk/src/errors";
import { recommendGames, type GameRecommendation } from "../../sdk/src/offline";
import { MAX_LIST } from "../../sdk/src/people";
import { systemLanguage } from "./approvals";

// Solo textos, con el nombre que cada juego tiene en el sitio (lo compara una prueba). El diccionario de la página también inicia la
// interfaz al cargarse, y por eso no se importa acá.
type Label = readonly [name: string, description: string];
const labels: Partial<Record<Game, { es: Label; en: Label }>> = {
  race: {
    es: ["Carrera de llamas", "Las llamas corren hasta la recta final."],
    en: ["Llama race", "The llamas race to the final stretch."],
  },
  sapo: {
    es: ["Sapo", "Las argollas saltan de rana en rana hasta coronar a las que ganan."],
    en: ["Sapo", "Rings hop from frog to frog to crown the winners."],
  },
  trompo: {
    es: ["Trompo", "Los trompos giran y chocan dentro de un círculo de tiza."],
    en: ["Spinning tops", "The tops spin and bump into each other in a chalk circle."],
  },
  pinata: {
    es: ["Piñata", "Cuando se abre la piñata, cae una estrella entre los dulces."],
    en: ["Piñata", "When the piñata opens, a star falls among the sweets."],
  },
  wheel: {
    es: ["Ruleta", "Una luz recorre la rueda y se detiene para mostrar el resultado."],
    en: ["Wheel", "A light travels around the wheel and stops to show the result."],
  },
  guajojo: {
    es: ["Guajojó", "El guajojó canta y las velas se apagan una a una."],
    en: ["Guajojó", "The guajojó sings and the candles go out one by one."],
  },
  toborochi: {
    es: ["El Toborochi", "El viento suelta las flores y el colibrí busca la que gana."],
    en: ["The Toborochi", "The wind loosens the flowers and a hummingbird finds the winning one."],
  },
  bolillas: {
    es: ["Bolillas", "Hay un hoyo donde entra una sola bolilla, y gana quien se queda en el hoyo."],
    en: ["Bolillas", "One hole, room for just one marble, and whoever stays in the hole wins."],
  },
};

/** Cómo se llama un juego para la persona, igual que en el sitio. */
export const gameName = (id: string, language: "es" | "en"): string => (labels as Partial<Record<string, { es: Label; en: Label }>>)[id]?.[language][0] ?? id;

const normalize = (name: string) => name.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ");

function matches(games: Game[], query: string) {
  const key = normalize(query);
  const withoutArticle = (name: string) => name.replace(/^(la|el|the) /, "");
  const names = (id: Game) => [id, labels[id]?.es[0], labels[id]?.en[0]].map(name => withoutArticle(normalize(name ?? id)));
  const exact = games.filter(id => names(id).includes(withoutArticle(key)));
  if (exact.length) return { found: exact, clarify: exact.length > 1 };
  // Una parte del nombre solo sirve para sugerir, nunca para elegir por la persona.
  return { found: games.filter(id => key && names(id).some(name => name.includes(key))), clarify: true };
}

export function registerGames(server: McpServer, allowed: readonly Game[], text: (value: unknown, error?: boolean) => CallToolResult, language = systemLanguage()) {
  const es = language === "es";
  const annotations = { readOnlyHint: true, openWorldHint: false };
  const games = SELECTOR.filter(id => allowed.includes(id));
  const card = (id: Game) => {
    const [name, description] = labels[id]?.[language] ?? [id, es ? "Juego del selector." : "Game from the selector."];
    const { minimo = 2, maximo = null, premios = null } = RANGOS[id] ?? {};
    return { id, name, description, minEntries: minimo, maxEntries: maximo, maxPlaces: premios };
  };

  server.registerTool("list_games", {
    annotations, inputSchema: z.strictObject({}),
    description: es ? "Consulta los juegos disponibles para esta cuenta." : "List the games available to this account.",
  }, () => text({ games: games.map(card) }));

  server.registerTool("get_game", {
    annotations, inputSchema: z.strictObject({ game: z.string().trim().min(1).max(100) }),
    description: es ? "Busca un juego por nombre o identificador. No lo sustituyas por otro." : "Find a game by name or ID. Never substitute another game.",
  }, ({ game }) => {
    const { found, clarify } = matches(games, game);
    if (!found.length) return text({ status: "unavailable", message: es ? "Ese juego no está disponible." : "That game is unavailable." });
    if (clarify) return text({
      status: "ambiguous", choices: found.map(card),
      message: es ? "Preguntá qué juego quiere antes de seguir." : "Ask which game they want before continuing.",
    });
    return text({ status: "found", game: card(found[0]!) });
  });

  /** Qué juego conviene lo decide `recommendGames` del SDK. Acá solo se dice con palabras. */
  function why({ status, ideal, reason, limit }: GameRecommendation) {
    if (reason === "too-many-winners") return es ? `Muestra hasta ${limit} puestos.` : `It can show up to ${limit} places.`;
    if (reason === "too-many-entries") {
      if (status === "incompatible") return es ? `No admite más de ${limit} participaciones.` : `It cannot take more than ${limit} entries.`;
      return es ? `Se ve bien hasta ${limit} participaciones.` : `It looks good with up to ${limit} entries.`;
    }
    if (reason === "too-few-entries") return es ? `Se ve bien desde ${limit} participaciones.` : `It looks good from ${limit} entries.`;
    if (ideal) return es ? "Es de los que mejor se ven con esta cantidad." : "It is one of the best for this many entries.";
    if (status === "recommended") return es ? "Se ve bien con esta cantidad." : "It looks good with this many entries.";
    return es ? "Admite esta cantidad, sin una recomendación especial." : "It takes this many entries, without a special recommendation.";
  }

  server.registerTool("recommend_games", {
    annotations,
    description: es
      ? "Compara por cantidades, sin nombres. entries es el total de participaciones, no de personas: quien tiene tres cuenta tres. status dice si conviene, y solo incompatible descarta un juego. No cambies la elección sin preguntar."
      : "Compare by counts, without names. entries is the total number of entries, not of people: someone with three counts as three. status says how well a game fits, and only incompatible rules it out. Ask before changing a choice.",
    inputSchema: z.strictObject({ entries: z.int().min(2).max(MAX_LIST), winners: z.int().positive(), alternates: z.int().nonnegative().optional() }),
  }, ({ entries, winners, alternates = 0 }) => {
    try {
      const ranked = recommendGames({ entries, winners, alternates }).flatMap((r) => {
        const id = games.find((game) => game === r.id);
        return id ? [{ ...card(id), status: r.status, ideal: r.ideal, reason: why(r) }] : [];
      });
      return text({ places: winners + alternates, games: ranked });
    } catch (e) {
      if (!isTinkazoError(e)) throw e;
      const max = Math.min(entries, topeDeLaRed(deployments.testnet));
      return text({ status: "too-many-places", message: es ? `Entre ganadores y suplentes caben hasta ${max} puestos.` : `Winners and alternates together cannot exceed ${max} places.` }, true);
    }
  });
}
