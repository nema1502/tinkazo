import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { expect, it, vi } from "vitest";
import { followSeal, reconcile, registerFollow, type Draw, type Repository, type NetworkReader } from "./follow";

const seal = { account: "a", id: "42", network: "testnet", game: "wheel", round: 100, receipt: "privado" } as const;
const places = { winners: ["Luna", "Sol"], alternates: ["Mar"] };

function fixture() {
  let row: Draw | undefined;
  const store: Repository = {
    insert: vi.fn(async (draw: Draw) => { row ??= structuredClone(draw); }),
    get: async () => structuredClone(row), // Incluso si el adaptador se equivoca de cuenta.
    recent: async () => row ? [structuredClone(row)] : [],
    due: async (now) => row && row.retryAt !== null && row.retryAt <= now ? [structuredClone(row)] : [],
    replace: async (before, after) => {
      if (row?.version !== before.version) return false;
      row = structuredClone(after);
      return true;
    },
  };
  const observe = vi.fn<NetworkReader["observe"]>().mockResolvedValue("waiting-round");
  const complete = vi.fn(async () => {});
  const read = {
    result: vi.fn(async () => places),
    check: vi.fn(async () => ({ holds: true, status: "valid" as const, extra: places })),
  };
  return { store, observe, complete, read };
}

async function open(f: ReturnType<typeof fixture>, account = "a") {
  const server = new McpServer({ name: "test", version: "1" }, { capabilities: { tools: {} } });
  registerFollow(server, { store: f.store, ...f.read, account: async () => account, language: "es" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  const host = serveStdio(() => server, { transport: remote as never });
  const client = new Client({ name: "test", version: "1" });
  await client.connect(local);
  return {
    async call(name: string, args = name === "list_draws" ? {} : { id: seal.id }) {
      const r = await client.callTool({ name, arguments: args });
      return JSON.parse((r.content as { text: string }[])[0]!.text);
    },
    client,
    async close() { await client.close(); await host.close(); },
  };
}

it("continúa sin chat, recupera la confirmación tras un corte y solo revela el orden al pedirlo", async () => {
  const f = fixture();
  const chat = await open(f);
  await followSeal(f.store, seal, 0);
  await chat.close();
  await reconcile(f.store, f, 0);
  const again = await open(f);
  expect(await again.call("result")).toMatchObject({ state: "waiting-round", next: "draw_status", retryAt: 5000 });
  expect(f.read.result).not.toHaveBeenCalled();
  f.observe.mockResolvedValue("ready");
  f.complete.mockRejectedValueOnce(new Error("privado"));
  await Promise.all([reconcile(f.store, f, 5000), reconcile(f.store, f, 5000)]);
  expect(f.complete).toHaveBeenCalledTimes(1);
  expect(await again.call("draw_status")).toMatchObject({ state: "confirming" });
  f.observe.mockResolvedValue("confirmed");
  await reconcile({ ...f.store }, { ...f }, 10000);
  const [status, list] = await Promise.all([again.call("draw_status"), again.call("list_draws")]);
  expect(status).toEqual({ id: "42", network: "testnet", game: "wheel", round: 100, state: "confirmed", next: "result", retryAt: null });
  expect(list).toEqual([status]);
  expect(await again.call("check")).toEqual({ holds: true, status: "valid" });
  expect(await again.call("result")).toEqual(places);
  expect(f.read.result).toHaveBeenCalledWith(expect.objectContaining({ receipt: seal.receipt }));
  expect(f.complete).toHaveBeenCalledTimes(1);
  expect(f.store.insert).toHaveBeenCalledTimes(1);
  await again.close();
});

it("no muestra sorteos ajenos ni acepta la cuenta del pedido", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  const other = await open(f, "b");
  expect(await other.call("list_draws")).toEqual([]);
  for (const name of ["draw_status", "result", "check"]) {
    expect(await other.call(name)).toEqual({ error: "not-found" });
  }
  const spoof = await other.client.callTool({ name: "draw_status", arguments: { id: seal.id, account: seal.account } });
  expect(spoof.isError).toBe(true);
  expect(f.read.check).not.toHaveBeenCalled();
  expect(f.observe).not.toHaveBeenCalled();
  await other.close();
});

it("solo reintenta el mismo sello si la red vuelve a habilitarlo", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  f.observe.mockResolvedValueOnce("ready").mockResolvedValueOnce("confirming").mockResolvedValueOnce("ready");
  await reconcile(f.store, f, 0);
  await reconcile(f.store, f, 5000);
  expect(f.complete).toHaveBeenCalledTimes(1);
  await reconcile(f.store, f, 10000);
  expect(f.complete).toHaveBeenCalledTimes(2);
  expect(f.complete).toHaveBeenLastCalledWith(expect.objectContaining(seal));
  expect(f.observe.mock.invocationCallOrder[2]).toBeLessThan(f.complete.mock.invocationCallOrder[1]!);
});

it("no escribe si la red no responde o todavía no confirma y distingue el fallo definitivo", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  const chat = await open(f);
  f.observe.mockRejectedValueOnce(new Error("privado")).mockResolvedValueOnce("confirming").mockResolvedValueOnce("failed");
  for (const now of [0, 5000, 10000]) {
    await reconcile(f.store, f, now);
    expect(await chat.call("result")).toMatchObject({ state: now < 10000 ? "confirming" : "failed" });
  }
  expect(f.complete).not.toHaveBeenCalled();
  expect(f.read.result).not.toHaveBeenCalled();
  await chat.close();
});
