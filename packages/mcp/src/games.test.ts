import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { afterEach, expect, it, vi } from "vitest";
import { T } from "../../../src/i18n";
import { SELECTOR } from "../../../src/ui/recomendar";
import { recommendGames } from "../../sdk/src/offline";
import { gameName } from "./games";
import { createServer, type ServerOptions } from "./server";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

async function connect(options: Partial<ServerOptions> = { games: SELECTOR }) {
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const server = serveStdio(() => createServer({ folder: "", language: "es", fetch, ...options }), { transport: remote as never });
  const client = new Client({ name: "prueba", version: "1" });
  cleanup.push(async () => {
    await client.close();
    await server.close();
    expect(fetch).not.toHaveBeenCalled();
  });
  await client.connect(local);
  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).not.toBe(true);
    return JSON.parse((result.content as { text: string }[])[0]!.text);
  }
  return { client, call };
}

it("conserva las tres herramientas locales salvo activación explícita", async () => {
  const { client } = await connect({});
  expect((await client.listTools()).tools.map(t => t.name).sort()).toEqual(["check", "execute", "search"]);
});

it("anuncia solo consultas sin nombres de participantes", async () => {
  const { client } = await connect();
  const { tools } = await client.listTools();
  for (const name of ["list_games", "get_game", "recommend_games"]) {
    const tool = tools.find(t => t.name === name);
    expect(tool?.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(Object.keys(tool!.inputSchema.properties ?? {}).every(k => ["game", "entries", "winners", "alternates"].includes(k))).toBe(true);
  }
});

it("consulta nombres en ambos idiomas e identificadores sin inventar una elección", async () => {
  const { call } = await connect();
  const { games } = await call("list_games");
  expect(games.map((g: { id: string }) => g.id)).toEqual(SELECTOR);
  for (const game of ["race", "la carrera de llamas", "Llama race"]) {
    expect(await call("get_game", { game })).toMatchObject({ game: { id: "race", name: "Carrera de llamas" } });
  }
  const ambiguous = await call("get_game", { game: "la" });
  expect(ambiguous).toMatchObject({ status: "ambiguous", message: expect.any(String) });
  expect(ambiguous.choices.length).toBeGreaterThan(1);
  expect(await call("get_game", { game: "llamas" })).toMatchObject({ status: "ambiguous", choices: [{ id: "race" }] });
  expect(await call("get_game", { game: "quien" })).toEqual(expect.objectContaining({ status: "unavailable" }));
});

it.each(["es", "en"] as const)("cada juego del selector tiene su ficha en %s, con el nombre del sitio", async (language) => {
  const { call } = await connect({ games: SELECTOR, language });
  const { games } = await call("list_games");
  expect(games).toHaveLength(SELECTOR.length);
  for (const { id, name, description } of games) {
    expect(name, `${id} no se llama como en el sitio: sumá su ficha en games.ts`).toBe(T[language][`game${id[0].toUpperCase()}${id.slice(1)}`]);
    expect(description, `a ${id} le falta su descripción en games.ts`).not.toMatch(/^(Juego del selector|Game from the selector)\.$/);
    expect(gameName(id, language)).toBe(name);
    expect((await call("get_game", { game: name })).game.id).toBe(id);
  }
});

it("intersecta el permiso de la cuenta y el selector en las tres consultas", async () => {
  const { call } = await connect({ games: ["quien", "wheel"], language: "en" });
  expect((await call("list_games")).games).toMatchObject([{ id: "wheel", name: "Wheel" }]);
  expect(await call("get_game", { game: "race" })).toMatchObject({ status: "unavailable" });
  expect((await call("recommend_games", { entries: 20, winners: 2, alternates: 1 })).games).toMatchObject([{ id: "wheel", status: "neutral" }]);
});

it("no recomienda si los puestos superan la cantidad de participaciones", async () => {
  const { client } = await connect();
  const result = await client.callTool({ name: "recommend_games", arguments: { entries: 2, winners: 2, alternates: 1 } });
  expect(result.isError).toBe(true);
  expect(result.content).toMatchObject([{ text: expect.stringContaining("too-many-places") }]);
});

it.each([[20, 2, 1], [20, 8, 1], [50, 12, 1], [500, 2, 1], [2, 1, 0]])("con %i participaciones, %i ganadores y %i suplentes dice lo mismo que el SDK", async (entries, winners, alternates) => {
  const { call } = await connect();
  const result = await call("recommend_games", { entries, winners, alternates });
  expect(result.places).toBe(winners + alternates);
  const said = result.games.map(({ id, status, ideal }: Record<string, unknown>) => ({ id, status, ideal }));
  expect(said).toEqual(recommendGames({ entries, winners, alternates }).map(({ id, status, ideal }) => ({ id, status, ideal })));
});

it("cuando se pasa del máximo dice hasta cuántas participaciones", async () => {
  const { call } = await connect();
  const { games } = await call("recommend_games", { entries: 500, winners: 2, alternates: 1 });
  expect(games).toContainEqual(expect.objectContaining({ id: "wheel", status: "incompatible", reason: "No admite más de 200 participaciones." }));
  expect(games).toContainEqual(expect.objectContaining({ id: "race", status: "discouraged", reason: "Se ve bien hasta 200 participaciones." }));
});

it("cuenta a los suplentes entre los puestos que muestra un juego", async () => {
  const { call } = await connect();
  const race = async (alternates: number) => (await call("recommend_games", { entries: 20, winners: 8, alternates })).games.find((g: { id: string }) => g.id === "race");
  expect(await race(0)).toMatchObject({ status: "recommended" });
  expect(await race(1)).toMatchObject({ status: "incompatible", reason: "Muestra hasta 8 puestos." });
});
