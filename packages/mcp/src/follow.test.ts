import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { expect, it, vi } from "vitest";
import { KEEP_MS, followSeal, reconcile, registerFollow, type Draw, type Repository, type NetworkReader } from "./follow";

const seal = { account: "a", id: "42", network: "testnet", game: "wheel", round: 100, listHash: "ab".repeat(32), count: 20 } as const;
const places = { winners: [7, 3], alternates: [12] };

function fixture() {
  let rows: Draw[] = [];
  const same = (a: Draw) => (b: Draw) => a.account === b.account && a.id === b.id;
  const store = {
    insert: vi.fn(async (draw: Draw) => { if (!rows.some(same(draw))) rows.push(structuredClone(draw)); }),
    get: async (_account: string, id: string) => structuredClone(rows.find((r) => r.id === id)), // Incluso si el adaptador se equivoca de cuenta.
    recent: async () => structuredClone(rows),
    due: async (now: number) => structuredClone(rows.filter((r) => r.retryAt !== null && r.retryAt <= now)),
    replace: vi.fn(async (before: Draw, after: Draw) => {
      const at = rows.findIndex((r) => same(before)(r) && r.version === before.version);
      if (at < 0) return false;
      rows[at] = structuredClone(after);
      return true;
    }),
    remove: vi.fn(async (account: string, id: string) => { rows = rows.filter((r) => r.account !== account || r.id !== id); }),
    removeExpired: vi.fn(async (now: number) => { rows = rows.filter((r) => r.expiresAt > now); }),
  } satisfies Repository;
  const observe = vi.fn<NetworkReader["observe"]>().mockResolvedValue("waiting-round");
  const complete = vi.fn(async () => {});
  const checked = { holds: true, status: "valid" as const, summary: "Sealed.", sameListSealed: 2, doesNotProve: ["that the prize was given"], what: "privado", extra: places };
  const read = { result: vi.fn(async () => places), check: vi.fn(async () => checked) };
  const clock = { now: 0 };
  return { store, observe, complete, read, clock, rows: () => rows };
}

async function open(f: ReturnType<typeof fixture>, account = "a") {
  const server = new McpServer({ name: "test", version: "1" }, { capabilities: { tools: {} } });
  registerFollow(server, { store: f.store, ...f.read, now: () => f.clock.now, account: async () => account, language: "es" });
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
  expect(status).toEqual({
    id: "42", network: "testnet", game: "wheel", gameName: "Ruleta", round: 100, count: 20, listHash: seal.listHash,
    state: "confirmed", next: "result", retryAt: null, keptUntil: new Date(KEEP_MS).toISOString(),
  });
  expect(list).toEqual([status]);
  // La misma lista sellada dos veces y lo que no prueba se dicen siempre.
  expect(await again.call("check")).toEqual({ holds: true, status: "valid", summary: "Sealed.", sameListSealed: 2, doesNotProve: ["that the prize was given"] });
  expect(await again.call("result")).toEqual({ ...places, note: expect.stringContaining("comprobante") });
  expect(f.complete).toHaveBeenCalledTimes(1);
  expect(f.store.insert).toHaveBeenCalledTimes(1);
  await again.close();
});

it("no muestra sorteos ajenos ni acepta la cuenta del pedido", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  const other = await open(f, "b");
  expect(await other.call("list_draws")).toEqual([]);
  for (const name of ["draw_status", "result", "check", "forget_draw"]) {
    expect(await other.call(name)).toEqual({ error: "not-found" });
  }
  const spoof = await other.client.callTool({ name: "draw_status", arguments: { id: seal.id, account: seal.account } });
  expect(spoof.isError).toBe(true);
  expect(f.read.check).not.toHaveBeenCalled();
  expect(f.store.remove).not.toHaveBeenCalled();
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

it("guarda la huella y la cantidad, nunca la lista ni el comprobante", async () => {
  const f = fixture();
  await followSeal(f.store, { ...seal, receipt: "privado", people: ["Ana"] } as typeof seal, 0);
  expect(f.rows()).toEqual([{ ...seal, state: "waiting-round", retryAt: 0, expiresAt: KEEP_MS, version: 0 }]);
  expect(() => followSeal(f.store, { ...seal, listHash: "Ana" }, 0)).toThrow("invalid-seal");
});

it("no entrega nombres aunque se los den en lugar de los lugares", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  f.observe.mockResolvedValue("confirmed");
  await reconcile(f.store, f, 0);
  f.read.result.mockResolvedValueOnce({ winners: ["Ana"], alternates: [] } as never);
  const chat = await open(f);
  expect(await chat.call("result")).toEqual({ error: "unavailable" });
  await chat.close();
});

it("a los 30 días se borra solo, y antes si la persona lo pide", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  const chat = await open(f);
  f.clock.now = KEEP_MS - 1;
  expect(await chat.call("draw_status")).toMatchObject({ id: "42" });
  f.clock.now = KEEP_MS;
  // Vencido no se muestra, aunque el servicio todavía no haya pasado a borrarlo.
  expect(await chat.call("draw_status")).toEqual({ error: "not-found" });
  expect(await chat.call("list_draws")).toEqual([]);
  await reconcile(f.store, f, KEEP_MS);
  expect(f.rows()).toEqual([]);
  expect(f.observe).not.toHaveBeenCalled();

  await followSeal(f.store, seal, KEEP_MS);
  expect(await chat.call("forget_draw")).toEqual({ id: "42", forgotten: true });
  expect(f.rows()).toEqual([]);
  await chat.close();
});

it("un sorteo que falla al guardarse, o al borrar los vencidos, no frena a los de las demás cuentas", async () => {
  const f = fixture();
  await followSeal(f.store, seal, 0);
  await followSeal(f.store, { ...seal, account: "b", id: "43" }, 0);
  f.observe.mockResolvedValue("ready");
  f.store.removeExpired.mockRejectedValueOnce(new Error("privado"));
  f.store.replace.mockRejectedValueOnce(new Error("privado"));
  await reconcile(f.store, f, 0);
  expect(f.complete).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "43" }));
  // El que falló sigue pendiente y se atiende en el turno que viene.
  await reconcile(f.store, f, 1);
  expect(f.complete).toHaveBeenLastCalledWith(expect.objectContaining({ id: "42" }));
});
