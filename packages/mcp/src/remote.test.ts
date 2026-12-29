import { Client, StreamableHTTPClientTransport, discoverOAuthProtectedResourceMetadata, extractWWWAuthenticateParams } from "@modelcontextprotocol/client";
import { expect, it, vi } from "vitest";
import { remoteHandler, type Grant, type RemoteOptions } from "./remote";

const origin = "https://draw.example";
const resource = `${origin}/mcp`;
const metadata = `${origin}/.well-known/oauth-protected-resource/mcp`;
const issuer = "https://login.example";
const grant: Grant = {
  issuer, audience: resource, account: "a", client: "chat", expiresAt: 101,
  connection: { account: "a", client: "chat" }, scopes: ["draw:read"], active: true, consented: true, pkce: "S256",
};

function setup() {
  const grants = new Map([["first", grant]]);
  const run = vi.fn(async (account: string, action: string, id: string) =>
    account === "a" && id === "1" ? `private:${action}` : null);
  const verify = vi.fn(async (token: string) => grants.get(token));
  const config: RemoteOptions = { enabled: true, origin, issuer, clients: ["chat"], verify, run, now: () => 100 };
  const handle = remoteHandler(config);
  const request = (token = "first", url = resource) => handle(new Request(url, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  }));
  async function connect(token = "first") {
    const client = new Client({ name: "chat", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(resource), {
      fetch: (url, init) => {
        const req = new Request(url, init);
        req.headers.set("authorization", `Bearer ${token}`);
        return handle(req);
      },
    }));
    return client;
  }
  return { grants, run, config, request, connect, verify };
}

it("no publica nada por defecto, ni siquiera el descubrimiento", async () => {
  const { config, verify } = setup();
  delete config.enabled;
  const off = remoteHandler(config);
  for (const url of [resource, metadata]) expect((await off(new Request(url))).status).toBe(404);
  expect(verify).not.toHaveBeenCalled();
});

it("descubre el recurso desde la URL sin autorizar el acceso al cancelar", async () => {
  const { request, connect, run, grants } = setup();
  const response = await request("");
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain(`resource_metadata="${metadata}"`);
  const params = extractWWWAuthenticateParams(response);
  expect(await discoverOAuthProtectedResourceMetadata(resource, params, url => request("", String(url)))).toMatchObject({
    resource, authorization_servers: [issuer], scopes_supported: ["draw:read", "draw:create", "draw:complete"],
  });
  grants.set("cancelled", { ...grant, consented: false });
  await expect(connect("cancelled")).rejects.toThrow();
  expect(run).not.toHaveBeenCalled();
});

it.each<Partial<Grant>>([
  { connection: { account: "b", client: "chat" } }, { connection: { account: "a", client: "other" } },
  { issuer: origin }, { audience: origin }, { client: "other" }, { account: " " }, { active: false },
  { expiresAt: 100 }, { expiresAt: NaN }, { consented: false }, { pkce: "plain" }, { scopes: [] }, { scopes: ["*"] },
])("rechaza una autorización inválida: %j", async (change) => {
  const { grants, request } = setup();
  grants.set("first", { ...grant, ...change });
  expect((await request()).status).toBe(401);
});

it("guía antes de enviar datos, oculta acciones y rechaza llamadas directas", async () => {
  const { connect, run } = setup();
  const client = await connect();
  expect(client.getInstructions()).toContain(`${origin}/docs`);
  expect((await client.listTools()).tools.map(t => t.name)).toEqual(["receipt"]);
  for (const name of ["create", "complete", "execute"]) {
    await expect(client.callTool({ name, arguments: { id: "1" } })).rejects.toThrow(`Tool ${name} not found`);
  }
  expect(run).not.toHaveBeenCalled();
  await client.close();
});

it("comprueba otra vez el permiso al ejecutar, incluso dentro del mismo pedido", async () => {
  const { connect, grants, verify, run, request } = setup();
  grants.set("first", { ...grant, scopes: ["draw:complete"] });
  const client = await connect();
  expect((await client.listTools()).tools.map(t => t.name)).toEqual(["complete"]);
  verify.mockResolvedValueOnce(grants.get("first")).mockResolvedValueOnce(grant);
  const call = { name: "complete", arguments: { id: "1" } };
  expect((await client.callTool(call)).isError).toBe(true);
  expect(run).not.toHaveBeenCalled();
  verify.mockRejectedValueOnce(new Error("internal"));
  const denied = await request();
  expect(denied.status).toBe(401);
  expect(await denied.text()).not.toContain("internal");
  await client.close();
});

it("renueva, cambia de cuenta y revoca sin compartir comprobantes", async () => {
  const { connect, grants, run } = setup();
  const first = await connect();
  const call = { name: "receipt", arguments: { id: "1" } };
  expect(await first.callTool(call)).toMatchObject({ content: [{ text: "private:receipt" }] });
  grants.set("first", { ...grant, expiresAt: 100 });
  await expect(first.callTool(call)).rejects.toThrow();
  grants.delete("first");
  grants.set("next", { ...grant, scopes: ["draw:create"] });
  await expect(first.callTool(call)).rejects.toThrow();
  const next = await connect("next");
  expect((await next.listTools()).tools.map(t => t.name)).toEqual(["create"]);
  expect(await next.callTool({ ...call, name: "create" })).toMatchObject({ content: [{ text: "private:create" }] });
  grants.delete("next");
  grants.set("second", { ...grant, account: "b", connection: { account: "b", client: "chat" } });
  const second = await connect("second");
  expect((await second.callTool({ ...call, arguments: { id: "1", account: "a" } })).isError).toBe(true);
  expect((await second.callTool(call)).isError).toBe(true);
  expect(run).toHaveBeenLastCalledWith("b", "receipt", "1");
  grants.clear();
  await expect(second.listTools()).rejects.toThrow();
  await Promise.all([first.close(), next.close(), second.close()]);
});
