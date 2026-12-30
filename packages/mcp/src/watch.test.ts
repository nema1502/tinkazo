import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MOST_WATCH_MS, formatSealWatch, registerWatchLink, sayWhen, type WatchAccess } from "./watch";

const draw = { id: "42", network: "testnet", owner: "A", game: "wheel", receipt: "private", winners: ["private"] };
const now = Date.UTC(2030, 0, 1);
const expiresAt = now + 60000;
const reference = "_".repeat(22);
const guest = { id: "42", audience: "guest", expiresAt };
const grant = { id: "42", network: "testnet", owner: "A", permission: "read", status: "active", expiresAt, reference, writeKey: "private" };
const access = {
  authorize: vi.fn<WatchAccess["authorize"]>(),
  lookup: vi.fn<WatchAccess["lookup"]>(),
  confirm: vi.fn<WatchAccess["confirm"]>(),
  resolve: vi.fn<WatchAccess["resolve"]>(),
  revoke: vi.fn<WatchAccess["revoke"]>(),
  now: () => now,
  isCatalogGame: game => game === "wheel",
  language: "es",
  timeZone: "America/La_Paz",
} satisfies WatchAccess;
let client: Client;

beforeEach(async () => {
  vi.resetAllMocks();
  access.authorize.mockResolvedValue({ account: "A", scopes: ["read", "share"] });
  access.lookup.mockResolvedValue(draw);
  access.confirm.mockResolvedValue(true);
  access.resolve.mockResolvedValue(grant);
  const server = new McpServer({ name: "test", version: "1" });
  registerWatchLink(server, access);
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "1" });
  await server.connect(b);
  await client.connect(a);
});
afterEach(() => client.close());

async function call(args: Record<string, unknown>, name = "get_watch_link") {
  const response = await client.callTool({ name, arguments: args });
  expect(JSON.stringify(response)).not.toContain("private");
  const [item] = response.content;
  if (item?.type !== "text") throw Error("Sin texto");
  if (response.isError) expect(item.text).not.toContain("watchUrl");
  return { error: response.isError === true, text: item.text };
}

it("entrega el mismo enlace personal al sellar y al volver, sin el resultado", async () => {
  const result = await call({ id: "42" });
  expect(result.error).toBe(false);
  const seal = await formatSealWatch(access, "42");
  expect(JSON.parse(result.text)).toEqual(seal);
  expect(seal).toMatchObject({ id: "42", game: "wheel", gameName: "Ruleta", watchUrl: "https://tinkazo.app/verificar.html#sorteo=42", verification: { tool: "check", arguments: { id: "42" } } });
  expect(access.resolve).not.toHaveBeenCalled();
});

it("no entrega la referencia si se revoca el permiso mientras se resuelve", async () => {
  access.resolve.mockImplementationOnce(async () => {
    access.authorize.mockResolvedValue(null);
    return grant;
  });
  expect((await call(guest)).error).toBe(true);
});

it("no entrega datos del sello si se revoca la lectura durante la consulta", async () => {
  access.lookup.mockImplementationOnce(async () => {
    access.authorize.mockResolvedValue(null);
    return draw;
  });
  expect(await formatSealWatch(access, "42")).toEqual({ code: "denied", message: expect.any(String) });
});

it("recupera el enlace con el mismo número tras un corte", async () => {
  access.lookup.mockRejectedValueOnce(Error("private"));
  expect(await formatSealWatch(access, "42")).toMatchObject({ id: "42", code: "retry" });
  expect((await call({ id: "42" })).error).toBe(false);
});

it.each(["0", "01", "1&x", "9".repeat(21)])("rechaza el número %s", async id => {
  expect((await call({ id })).error).toBe(true);
  expect(access.lookup).not.toHaveBeenCalled();
});

it("comprueba la cuenta y los permisos en cada consulta", async () => {
  access.authorize.mockResolvedValueOnce(null).mockResolvedValueOnce({ account: "A", scopes: [] })
    .mockResolvedValueOnce({ account: "A", scopes: ["read"] }).mockResolvedValueOnce({ account: "B", scopes: ["read", "share"] });
  for (const args of [{ id: "42" }, { id: "42" }, guest, guest]) expect((await call(args)).error).toBe(true);
  expect(access.confirm).not.toHaveBeenCalled();
  expect(access.resolve).not.toHaveBeenCalled();
});

it("no comparte si se retira el permiso durante la confirmación", async () => {
  access.confirm.mockImplementationOnce(async () => {
    access.authorize.mockResolvedValue(null);
    return true;
  });
  expect((await call(guest)).error).toBe(true);
  expect(access.resolve).not.toHaveBeenCalled();
});

it.each([{ game: "private" }, { network: "other" }, { id: "43" }])("rechaza un sello ajeno al pedido %j", async patch => {
  access.lookup.mockResolvedValueOnce({ ...draw, ...patch });
  expect((await call({ id: "42" })).error).toBe(true);
});

it("pide permiso fuera del chat para ese sorteo, datos y fecha", async () => {
  access.confirm.mockResolvedValueOnce(false);
  expect((await call(guest)).error).toBe(true);
  expect(access.confirm).toHaveBeenCalledWith("A", "42", expiresAt, expect.stringMatching(/sin nombres.*hasta el lunes, 31 de diciembre, 20:01 hora de Bolivia\.$/));
  expect(access.resolve).not.toHaveBeenCalled();
  const result = await call(guest);
  expect(JSON.parse(result.text)).toMatchObject({ watchUrl: `https://tinkazo.app/verificar.html#espectador=${reference}`, expiresAt, message: expect.stringContaining("20:01 hora de Bolivia") });
});

it.each([{ expiresAt: now }, { expiresAt: undefined }, { confirmed: true }])("rechaza una solicitud inválida %j", async patch => {
  expect((await call({ ...guest, ...patch })).error).toBe(true);
  expect(access.confirm).not.toHaveBeenCalled();
});

it.each([{ owner: "B" }, { id: "43" }, { network: "other" }, { permission: "write" }, { expiresAt: expiresAt + 1 },
  { reference: "a".repeat(21) }, { reference: "b".repeat(129) }, { reference: reference + "&key" }])("no devuelve una referencia inválida %j", async patch => {
  access.resolve.mockResolvedValueOnce({ ...grant, ...patch });
  expect((await call(guest)).error).toBe(true);
});

it.each(["revoked", "expired"])("explica %s y conserva el acceso personal", async status => {
  access.resolve.mockResolvedValueOnce({ ...grant, status });
  const result = await call(guest);
  expect(result.error).toBe(true);
  expect(result.text).toContain(status);
  expect(result.text).toContain("comprobante");
  expect((await call({ id: "42" })).error).toBe(false);
});

it("dice hasta cuándo en la hora de la persona, en los dos idiomas", () => {
  expect(sayWhen(expiresAt, "es", "America/La_Paz")).toBe("lunes, 31 de diciembre, 20:01 hora de Bolivia");
  expect(sayWhen(expiresAt, "en", "America/La_Paz")).toBe("Monday, December 31 at 8:01 PM Bolivia Time");
});

it("el enlace para mirar dura 24 horas como mucho, y se dice antes de preguntar", async () => {
  const late = await call({ ...guest, expiresAt: now + MOST_WATCH_MS + 1 });
  expect(late.error).toBe(true);
  expect(late.text).toContain("24 horas");
  expect(access.confirm).not.toHaveBeenCalled();
  const longest = now + MOST_WATCH_MS;
  access.resolve.mockResolvedValueOnce({ ...grant, expiresAt: longest });
  expect((await call({ ...guest, expiresAt: longest })).error).toBe(false);
});

it("quien organiza quita el enlace, y el que pide después lleva otra clave", async () => {
  let key = 0;
  let live: string | null = null;
  access.resolve.mockImplementation(async (_account, _id, until) => ({ ...grant, expiresAt: until, reference: (live ??= String(++key).repeat(22)) }));
  access.revoke.mockImplementation(async () => { live = null; });
  const first = await call(guest);
  expect(await call(guest)).toEqual(first);
  expect(await call({ id: "42" }, "remove_watch_link")).toMatchObject({ error: false });
  expect(access.revoke).toHaveBeenCalledExactlyOnceWith("A", "42");
  const second = await call(guest);
  expect(second.error).toBe(false);
  expect(JSON.parse(second.text).watchUrl).not.toBe(JSON.parse(first.text).watchUrl);
});

it("solo la cuenta dueña, con permiso para compartir, quita el enlace", async () => {
  access.authorize.mockResolvedValueOnce(null).mockResolvedValueOnce({ account: "A", scopes: ["read"] }).mockResolvedValueOnce({ account: "B", scopes: ["read", "share"] });
  for (let i = 0; i < 3; i++) expect((await call({ id: "42" }, "remove_watch_link")).error).toBe(true);
  expect(access.revoke).not.toHaveBeenCalled();
  // Si no se sabe si se cortó, no se dice que sí.
  access.revoke.mockRejectedValueOnce(Error("private"));
  expect(await call({ id: "42" }, "remove_watch_link")).toMatchObject({ error: true, text: expect.stringContaining("Volvé a quitarlo") });
});
