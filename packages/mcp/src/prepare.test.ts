import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { expect, it, onTestFinished, vi } from "vitest";
import { MAX_DRAWS } from "./guard";
import { personKey } from "../../sdk/src/person";
import { registerPreparation } from "./prepare";
import { AccountBrake, type SealNetwork } from "./repeat";

const request = { list: "grupo", what: "Libros", winners: 2, alternates: 1 };

it("al llegar al tope de sorteos lo dice al preparar, antes de pedir el sí, y conserva los números", async () => {
  const { state, prepare, draw, seal } = await chat();
  const revisions: string[] = [];
  for (let i = 0; i < MAX_DRAWS; i++) {
    state.people = Array.from({ length: 4 }, (_, n) => `Privado ${i} ${n}`);
    const { revision } = await prepare({ winners: 1, alternates: 0 });
    expect(await draw(revision)).toMatchObject({ id: String(42 + i) });
    revisions.push(revision);
  }
  state.people = Array.from({ length: 4 }, (_, n) => `Privado nuevo ${n}`);
  const full = await prepare({ winners: 1, alternates: 0 });
  expect(full).toMatchObject({ error: "too-many-draws", es: expect.stringContaining("abrí una conexión nueva"), en: expect.stringContaining("open a new connection") });
  expect(await draw(revisions[0]!)).toMatchObject({ id: "42" });
  expect(seal).toHaveBeenCalledTimes(MAX_DRAWS);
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
    people: Array.from({ length: 20 }, (_, i) => `Privado ${i}`), emails: [] as string[],
  };
  let sealed = 41;
  const seal = vi.fn<SealNetwork["seal"]>(async () => String(++sealed));
  const recover = vi.fn<SealNetwork["recover"]>(async () => "42");
  const approve = vi.fn<SealNetwork["approve"]>(async () => true);
  const earlier = vi.fn<SealNetwork["earlier"]>(async () => []);
  const brakes = new Map<string, AccountBrake>();
  const brake = (account: string) => brakes.get(account) ?? brakes.set(account, new AccountBrake({ seal, recover, approve, earlier })).get(account)!;
  const server = new McpServer({ name: "test", version: "1" }, { capabilities: { tools: {} } });
  registerPreparation(server, {
    authorizedAccount: () => state.account || undefined,
    allowedGames: account => ["a", "otra"].includes(account) ? state.games : [],
    lookup: (account, list) => ["a", "otra"].includes(account) && list === "grupo"
      ? { people: state.people.map(name => ({ name, entries: state.entries })), rows: new Map(state.people.flatMap((name, i) => state.emails[i] ? [[state.emails[i]!, personKey(name)] as const] : [])) }
      : undefined,
    now: () => state.now, brake,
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
  return { state, seal, recover, approve, earlier, brake, prepare, draw, client };
}

it("cambia la presentación sin sellar y confirma la última revisión una sola vez", async () => {
  const { prepare, draw, seal } = await chat();
  const first = await prepare({ game: "wheel" });
  expect(first).toMatchObject({ what: "Libros", count: 20, winners: 2, alternates: 1, network: "testnet", game: "wheel", gameName: "Ruleta", warnings: [] });
  const next = await prepare({ game: "race" });
  expect((await draw(first.revision)).error).toBeTruthy();
  expect(seal).not.toHaveBeenCalled();
  const result = { id: "42", game: "race", gameName: "Carrera de llamas", network: "testnet" };
  expect(await Promise.all([draw(next.revision), draw(next.revision)])).toEqual([result, result]);
  expect(seal).toHaveBeenCalledOnce();
  expect(seal.mock.calls[0]![0]).toMatchObject({ account: "a", revision: next.revision, game: "race", options: { winners: 2, alternates: 1, what: "Libros" } });
});

it("sugiere un juego, rechaza otro incompatible y no expone nombres repetidos", async () => {
  const { prepare, state, seal } = await chat();
  const summary = await prepare();
  expect(summary.suggestions[0]).toEqual({ id: summary.game, name: summary.gameName });
  expect(summary.warnings).toEqual(["Si confirmás, el juego va a ser Carrera de llamas."]);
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
  expect(result.suggestions.map((g: { id: string }) => g.id)).not.toContain(game);
});

it("no ofrece la ruleta con 500 participaciones de 50 personas", async () => {
  const { prepare, state } = await chat();
  state.people = Array.from({ length: 50 }, (_, i) => `Privado ${i}`);
  state.entries = 10;
  const result = await prepare({ game: "wheel", winners: 1, alternates: 0 });
  expect(result.error).toBe("choose-game");
  expect(result.suggestions.map((g: { id: string }) => g.id)).not.toContain("wheel");
});

it("ofrece juegos desaconsejados si son los únicos autorizados y avisa al elegirlos", async () => {
  const { prepare, state } = await chat();
  state.games = ["trompo"];
  expect(await prepare({ game: "race" })).toMatchObject({ error: "choose-game", suggestions: [{ id: "trompo", name: "Trompo" }] });
  expect(await prepare()).toMatchObject({ game: "trompo", suggestions: [{ id: "trompo", name: "Trompo" }] });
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
  recover.mockResolvedValueOnce(undefined).mockResolvedValueOnce("01").mockResolvedValueOnce("1".repeat(21)).mockResolvedValueOnce("1".repeat(20));
  for (let i = 0; i < 4; i++) expect((await draw(revision)).error).toBe("retry");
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

it("otro juego no evita el freno: la misma gente necesita un motivo y el sí de la persona", async () => {
  const { prepare, draw, seal, approve } = await chat();
  await draw((await prepare({ game: "wheel" })).revision);
  // Antes de pedir el sí ya se sabe, y se dice con el número del sorteo de antes.
  expect(await prepare({ game: "race" })).toMatchObject({ error: "already-drawn", before: [{ id: "42", what: "Libros" }] });

  const second = await prepare({ game: "race", reason: "segundo premio del grupo" });
  const what = "Libros (sorteo 2: segundo premio del grupo)";
  expect(second).toMatchObject({ what, before: [{ id: "42" }], warnings: [expect.stringContaining("ya estuvo en un sorteo")] });
  expect(approve).not.toHaveBeenCalled();
  expect(await draw(second.revision)).toMatchObject({ id: "43" });
  expect(approve).toHaveBeenCalledExactlyOnceWith("a", expect.stringContaining("segundo premio del grupo"));
  expect(seal.mock.calls[1]![0].options.what).toBe(what);
});

it("reconoce a la misma gente por su correo aunque cambien los nombres", async () => {
  const { prepare, draw, state } = await chat();
  state.people = ["Privado A", "Privado B", "Privado C", "Privado D"];
  state.emails = ["a@example.org", "b@example.org", "c@example.org", "d@example.org"];
  await draw((await prepare({ winners: 1, alternates: 0 })).revision);
  state.people = ["Privado E", "Privado F", "Privado G", "Privado H"];
  expect(await prepare({ winners: 1, alternates: 0 })).toMatchObject({ error: "already-drawn" });
});

it("un no de la persona no se vuelve a preguntar, y sin respuesta se puede repetir la misma revisión", async () => {
  const { prepare, draw, seal, approve } = await chat();
  await draw((await prepare()).revision);
  const reason = "segundo premio del grupo";
  const { revision } = await prepare({ reason });
  approve.mockRejectedValueOnce(new Error("Privado"));
  expect(await draw(revision)).toMatchObject({ error: "needs-approval" });
  approve.mockResolvedValueOnce(false);
  expect(await draw(revision)).toMatchObject({ error: "declined" });
  expect(await prepare({ reason: "tercer premio del grupo" })).toMatchObject({ error: "declined" });
  expect(approve).toHaveBeenCalledTimes(2);
  expect(seal).toHaveBeenCalledOnce();
});

it("un sorteo de esta lista que ya está en la red también frena, aunque lo hayan sellado desde otra conexión", async () => {
  const { prepare, earlier } = await chat();
  earlier.mockResolvedValue([{ id: "7", what: "Tazas" }]);
  expect(await prepare()).toMatchObject({ error: "already-drawn", before: [{ id: "7", what: "Tazas" }] });
  earlier.mockRejectedValueOnce(new Error("Privado"));
  expect(await prepare()).toMatchObject({ error: "network-down" });
});

it("si se sella otro entre la misma gente mientras la persona contesta, se revisa de nuevo", async () => {
  const { prepare, draw, approve, brake, seal } = await chat();
  await draw((await prepare()).revision);
  const { revision } = await prepare({ reason: "segundo premio del grupo" });
  // Otra conexión de la misma cuenta, por el otro camino, con el mismo freno.
  approve.mockImplementationOnce(async () => {
    await brake("a").seal({ ...seal.mock.calls[0]![0], revision: "otra", reason: "premio para otra mesa", seen: ["42"] });
    return true;
  });
  expect(await draw(revision)).toMatchObject({ error: "review-required" });
  expect(seal).toHaveBeenCalledTimes(2);
});

it("tras un corte solo recupera por cuenta y revisión, y no sella otro entre esa gente hasta saberlo", async () => {
  const { prepare, draw, seal, recover } = await chat();
  seal.mockRejectedValueOnce(new Error("Privado"));
  const { revision } = await prepare();
  expect((await draw(revision)).error).toBe("retry");
  recover.mockResolvedValueOnce(undefined);
  expect((await prepare({ reason: "segundo premio del grupo" })).error).toBe("retry");
  expect(await draw(revision)).toMatchObject({ id: "42" });
  expect(recover).toHaveBeenLastCalledWith("a", revision);
  expect(await draw(revision)).toMatchObject({ id: "42" });
  expect(seal).toHaveBeenCalledOnce();
});

it("si se sabe que no entró, se prepara de nuevo sin motivo", async () => {
  const { prepare, draw, seal, recover } = await chat();
  seal.mockRejectedValueOnce(new Error("Privado"));
  const { revision } = await prepare();
  await draw(revision);
  recover.mockResolvedValueOnce(null);
  expect((await draw(revision)).error).toBe("review-required");
  expect(await draw((await prepare()).revision)).toMatchObject({ id: "42" });
});
