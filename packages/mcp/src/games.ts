import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Game } from "../../../src/state";
import { topeDeLaRed } from "../../../src/stellar/config";
import deployments from "../../../src/stellar/deployments.json";
import { RANGOS, SELECTOR, cabenLosPremios, limiteVisible, rangoVisible, recomendar, type Recomendacion } from "../../../src/ui/recomendar";
import { MAX_LIST } from "../../sdk/src/people";
import { systemLanguage } from "./approvals";

// Solo textos. El diccionario de la página también inicia la interfaz al cargarse.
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
    es: ["Bolillas", "Las canicas se sacan del círculo por turnos sobre el salar."],
    en: ["Bolillas", "Marbles take turns knocking each other out of a circle on the salt flats."],
  },
};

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
    return { id, name, description, peopleRange: rangoVisible(id), maxPlaces: RANGOS[id]?.premios ?? null };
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

  function assess({ game: id, fits, ideal }: Recomendacion, people: number, places: number) {
    const game = card(id);
    const limit = limiteVisible(id, people);
    // Como en playableGame: solo la ruleta cambia de juego por exceso de personas.
    const room = cabenLosPremios(id, places);
    const compatible = room && !(id === "wheel" && limit?.clave === "recHasta");
    function reason() {
      if (!room) return es ? `Solo muestra hasta ${game.maxPlaces} puestos.` : `It can show at most ${game.maxPlaces} places.`;
      if (!compatible) return es ? `No admite más de ${limit?.n} personas.` : `It cannot run for more than ${limit?.n} people.`;
      if (limit) return es ? `Luce más con ${game.peopleRange} personas.` : `It works best with ${game.peopleRange} people.`;
      if (ideal) return es ? "La cantidad de personas está en el tramo ideal." : "The group size is in the ideal range.";
      if (fits) return es ? "La cantidad de personas está en el tramo recomendado." : "The group size is in the recommended range.";
      return es ? "Admite esta cantidad sin una recomendación especial." : "This size is supported without a specific recommendation.";
    }
    return { ...game, compatible, fits, ideal, reason: reason() };
  }

  server.registerTool("recommend_games", {
    annotations,
    description: es
      ? "Compara por cantidades, sin nombres. fits indica recomendación, null es neutral. Descartá solo si compatible es false. No cambies la elección sin preguntar."
      : "Compare by counts, without names. fits indicates a recommendation, null is neutral. Only compatible false rules a game out. Ask before changing a choice.",
    inputSchema: z.strictObject({ people: z.int().min(2).max(MAX_LIST), winners: z.int().positive(), alternates: z.int().nonnegative().optional() }),
  }, ({ people, winners, alternates = 0 }) => {
    const places = winners + alternates;
    const max = Math.min(people, topeDeLaRed(deployments.testnet));
    if (places > max) return text({ status: "too-many-places", message: es ? `Entre ganadores y suplentes caben hasta ${max} puestos.` : `Winners and alternates together cannot exceed ${max} places.` }, true);
    const ranked = recomendar(people, places).games.filter(r => games.includes(r.game));
    return text({ places, games: ranked.map(r => assess(r, people, places)) });
  });
}
