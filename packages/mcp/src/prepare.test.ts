import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { expect, it, onTestFinished, vi } from "vitest";
import { registerPreparation, type Confirmation } from "./prepare";

const request = { list: "grupo", what: "Libros", winners: 2, alternates: 1 };

it("conserva el número confirmado aunque se rechacen otros diez intentos", async () => {
  const { prepare, draw, seal } = await chat();
  const { revision } = await prepare();
  const first = await draw(revision);
  expect(first.id).toBe("42");
  seal.mockResolvedValue("blocked");
  for (let i = 0; i < 10; i++) expect((await draw((await prepare()).revision)).error).toBe("blocked");
  expect(await draw(revision)).toEqual(first);
  expect(seal).toHaveBeenCalledTimes(11);
});

it("deja preparar a otra cuenta cuando se vence el borrador anterior", async () => {
  const { state, prepare, draw, seal } = await chat();
  state.account = "otra";
  const first = await prepare();
  expect(first.revision).toBeTruthy();
  state.account = "a";
  state.now = first.expiresAt;
  expect((await prepare()).revision).toBeTruthy();
  expect((await draw(first.revision)).error).toBe("review-required");
  expect(seal).not.toHaveBeenCalled();
});

async function chat() {
  const state = {
    account: "a", now: 0, games: ["race", "wheel", "sapo", "trompo"], entries: 1,
    people: Array.from({ length: 20 }, (_, i) => `Privado ${i}`),
  };
  const seal = vi.fn(async (_review: Confirmation) => "42");
  const recover = vi.fn(async (_account: string, _revision: string) => "42");
  const server = new McpServer({ name: "test", version: "1" }, { capabilities: { tools: {} } });
  registerPreparation(server, {
    authorizedAccount: () => state.account || undefined,
    allowedGames: account => ["a", "otra"].includes(account) ? state.games : [],
    lookup: (account, list) => ["a", "otra"].includes(account) && list === "grupo" ? state.people.map(name => ({ name, entries: state.entries })) : undefined,
    now: () => state.now, guardedSealOnce: seal, recover,
  });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const service = serveStdio(() => server, { transport: remote as never });
  const client = new Client({ name: "chat", version: "1" });
  onTestFinished(async () => { await client.close(); await service.close(); });
  await client.connect(local);
  async function call(name: string, args: Record<string, unknown>) {
    const r = await client.callTool({ name, arguments: args });
    expect(JSON.stringify(r)).not.toContain("Privado");
    return JSON.parse((r.content as { text: string }[])[0]!.text);
  }
  const prepare = (changes = {}) => call("prepare_draw", { ...request, ...changes });
  const draw = (revision: string, confirm = true) => call("draw", { revision, confirm });
  return { state, seal, recover, prepare, draw, client };
}

it("cambia la presentación sin sellar y confirma la última revisión una sola vez", async () => {
  const { prepare, draw, seal } = await chat();
  const first = await prepare({ game: "wheel" });
  expect(first).toMatchObject({ what: "Libros", count: 20, winners: 2, alternates: 1, network: "testnet", game: "wheel", warnings: [] });
  const next = await prepare({ game: "race" });
  expect((await draw(first.revision)).error).toBeTruthy();
  expect(seal).not.toHaveBeenCalled();
  const result = { id: "42", game: "race", network: "testnet" };
  expect(await Promise.all([draw(next.revision), draw(next.revision)])).toEqual([result, result]);
  expect(seal).toHaveBeenCalledOnce();
  expect(seal.mock.calls[0]![0]).toMatchObject({ account: "a", revision: next.revision, game: "race", options: { winners: 2, alternates: 1, what: "Libros" } });
});

it("sugiere un juego, rechaza otro incompatible y no expone nombres repetidos", async () => {
  const { prepare, state, seal } = await chat();
  const summary = await prepare();
  expect(summary.suggestions).toContain(summary.game);
  expect(summary.warnings).toHaveLength(1);
  expect((await prepare({ game: "xyz" })).error).toBe("choose-game");
  expect((await prepare({ game: "race", winners: 9 })).error).toBe("choose-game");
  expect((await prepare({ winners: 20 })).error).toBe("winners-invalid");
  state.people.push(state.people[0]!);
  expect((await prepare()).error).toBe("name-repeated");
  expect((await prepare({ repeated: "once" })).count).toBe(20);
  expect(seal).not.toHaveBeenCalled();
});

it("no acepta otra cuenta, un permiso revocado ni cambios en la lista o el pedido", async () => {
  const { prepare, draw, client, state, seal } = await chat();
  const { revision } = await prepare();
  for (state.account of ["b", ""]) expect((await draw(revision)).error).toBeTruthy();
  expect((await prepare()).error).toBeTruthy();
  state.account = "a";
  for (const args of [{ revision }, { revision, confirm: true, winners: 3 }]) {
    expect((await client.callTool({ name: "draw", arguments: args })).isError).toBe(true);
  }
  state.people[1] = "Privado 50";
  expect((await draw(revision)).error).toBeTruthy();
  expect(await prepare({ what: "Pases", winners: 3 })).toMatchObject({ what: "Pases", winners: 3 });
  expect(seal).not.toHaveBeenCalled();
});

it.each([["race", 8], ["sapo", 12]] as const)("cuenta el suplente para el límite de %s", async (game, winners) => {
  const { prepare } = await chat();
  const result = await prepare({ game, winners });
  expect(result.error).toBe("choose-game");
  expect(result.suggestions).not.toContain(game);
});

it("no ofrece la ruleta con 500 participaciones de 50 personas", async () => {
  const { prepare, state } = await chat();
  state.people = Array.from({ length: 50 }, (_, i) => `Privado ${i}`);
  state.entries = 10;
  const result = await prepare({ game: "wheel", winners: 1, alternates: 0 });
  expect(result.error).toBe("choose-game");
  expect(result.suggestions).not.toContain("wheel");
});

it("ofrece juegos desaconsejados si son los únicos autorizados y avisa al elegirlos", async () => {
  const { prepare, state } = await chat();
  state.games = ["trompo"];
  expect(await prepare({ game: "race" })).toMatchObject({ error: "choose-game", suggestions: ["trompo"] });
  expect(await prepare()).toMatchObject({ game: "trompo", suggestions: ["trompo"] });
  const result = await prepare({ game: "trompo", language: "en" });
  expect(result.game).toBe("trompo");
  expect(result.warnings).toHaveLength(1);
});

it("vuelve a comprobar los juegos permitidos al confirmar", async () => {
  const { prepare, draw, state, seal } = await chat();
  const { revision } = await prepare({ game: "race" });
  state.games = [];
  expect((await draw(revision)).error).toBeTruthy();
  expect(seal).not.toHaveBeenCalled();
  expect(await prepare()).toMatchObject({ error: "choose-game", suggestions: [] });
});

it("solo entrega números de sello positivos de hasta 20 dígitos sin ceros iniciales", async () => {
  const { prepare, draw, seal, recover } = await chat();
  const { revision } = await prepare();
  seal.mockResolvedValueOnce("0");
  recover.mockResolvedValueOnce("01").mockResolvedValueOnce("1".repeat(21)).mockResolvedValueOnce("1".repeat(20));
  for (let i = 0; i < 3; i++) expect((await draw(revision)).error).toBe("retry");
  expect((await draw(revision)).id).toBe("1".repeat(20));
});

it("cancelar o dejar vencer no sella", async () => {
  const { prepare, draw, state, seal } = await chat();
  const first = await prepare();
  expect(await draw(first.revision, false)).toEqual({ cancelled: true });
  expect((await draw(first.revision)).error).toBeTruthy();
  const second = await prepare();
  state.now = second.expiresAt;
  expect((await draw(second.revision)).error).toBeTruthy();
  expect(seal).not.toHaveBeenCalled();
});

it("otra presentación no evita el control de repeticiones del adaptador", async () => {
  const { prepare, draw, seal, recover } = await chat();
  await draw((await prepare({ game: "wheel" })).revision);
  seal.mockResolvedValueOnce("blocked");
  const { revision } = await prepare({ game: "race" });
  expect((await draw(revision)).error).toBe("blocked");
  expect((await draw(revision)).error).toBe("blocked");
  expect(seal.mock.calls[0]![0].options).toEqual(seal.mock.calls[1]![0].options);
  expect(seal).toHaveBeenCalledTimes(2);
  expect(recover).not.toHaveBeenCalled();
});

it("tras un corte solo recupera por cuenta y revisión", async () => {
  const { prepare, draw, seal, recover } = await chat();
  seal.mockRejectedValueOnce(new Error("Privado"));
  const { revision } = await prepare();
  expect((await draw(revision)).error).toBeTruthy();
  expect(await draw(revision)).toMatchObject({ id: "42" });
  expect(recover).toHaveBeenCalledWith("a", revision);
  expect(seal).toHaveBeenCalledOnce();
});
