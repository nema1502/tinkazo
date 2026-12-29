import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { afterEach, expect, it, vi } from "vitest";
import { SELECTOR, recomendar } from "../../../src/ui/recomendar";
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
    expect(Object.keys(tool!.inputSchema.properties ?? {}).every(k => ["game", "people", "winners", "alternates"].includes(k))).toBe(true);
  }
});

it("consulta nombres en ambos idiomas e identificadores sin inventar una elección", async () => {
  const { call } = await connect();
  const { games } = await call("list_games");
  expect(games.map((g: { id: string }) => g.id)).toEqual(SELECTOR);
  for (const g of games) expect(g.description).toBeTruthy();
  for (const game of ["race", "la carrera de llamas", "Llama race"]) {
    expect(await call("get_game", { game })).toMatchObject({ game: { id: "race", name: "Carrera de llamas" } });
  }
  const ambiguous = await call("get_game", { game: "la" });
  expect(ambiguous).toMatchObject({ status: "ambiguous", message: expect.any(String) });
  expect(ambiguous.choices.length).toBeGreaterThan(1);
  expect(await call("get_game", { game: "llamas" })).toMatchObject({ status: "ambiguous", choices: [{ id: "race" }] });
  expect(await call("get_game", { game: "quien" })).toEqual(expect.objectContaining({ status: "unavailable" }));
});

it("intersecta el permiso de la cuenta y el selector en las tres consultas", async () => {
  const { call } = await connect({ games: ["quien", "wheel"], language: "en" });
  expect((await call("list_games")).games).toMatchObject([{ id: "wheel", name: "Wheel" }]);
  expect(await call("get_game", { game: "race" })).toMatchObject({ status: "unavailable" });
  expect((await call("recommend_games", { people: 20, winners: 2, alternates: 1 })).games).toMatchObject([{ id: "wheel", fits: null }]);
});

it("no recomienda si los puestos superan la cantidad de personas", async () => {
  const { client } = await connect();
  const result = await client.callTool({ name: "recommend_games", arguments: { people: 2, winners: 2, alternates: 1 } });
  expect(result.isError).toBe(true);
  expect(result.content).toMatchObject([{ text: expect.stringContaining("too-many-places") }]);
});

it("respeta el orden y el ajuste del selector con veinte personas y tres puestos", async () => {
  const { call } = await connect();
  const result = await call("recommend_games", { people: 20, winners: 2, alternates: 1 });
  expect(result.places).toBe(3);
  expect(result.games).toMatchObject(recomendar(20, 3).games.map(({ game, fits, ideal }) => ({ id: game, fits, ideal, reason: expect.any(String) })));
});

it.each([["race", 8], ["sapo", 12], ["bolillas", 11]] as const)("cuenta suplentes en el último puesto de %s", async (game, limit) => {
  const { call } = await connect();
  for (const alternates of [0, 1]) {
    const result = await call("recommend_games", { people: 20, winners: limit, alternates });
    expect(result.games.find((g: { id: string }) => g.id === game)).toMatchObject({ compatible: !alternates, fits: !alternates });
  }
});

it("con 500 personas no recomienda ninguno y distingue la ruleta de la carrera", async () => {
  const { call } = await connect();
  const { games } = await call("recommend_games", { people: 500, winners: 2, alternates: 1 });
  expect(games.every((g: { fits: boolean }) => g.fits === false)).toBe(true);
  expect(games).toContainEqual(expect.objectContaining({ id: "wheel", compatible: false }));
  expect(games).toContainEqual(expect.objectContaining({ id: "race", compatible: true }));
});
