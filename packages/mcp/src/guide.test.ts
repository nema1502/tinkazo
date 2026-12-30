import { expect, it } from "vitest";
import { mesa } from "../pruebas/asistente";
import { guideHandler } from "./guide";
import { actions } from "./remote";

const origin = "https://docs.example";
const handle = guideHandler({ origin, enabled: true });
const request = (path: string, init?: RequestInit) => new Request(`https://other.invalid${path}`, init);

it("no publica nada por defecto ni acepta una activación desde la URL", async () => {
  for (const path of ["/docs", "/docs-mcp"]) {
    expect((await guideHandler({ origin })(request(`${path}?enabled=true`))).status).toBe(404);
  }
  expect((await handle(request("/mcp"))).status).toBe(404);
  expect((await handle(request("/docs", { method: "POST" }))).status).toBe(405);
  expect(() => guideHandler({ origin: "https://docs.example/path", enabled: true })).toThrow();
});

it("lleva al navegador a la guía del origen configurado, sin copiar parámetros privados", async () => {
  const r = await handle(request("/docs-mcp?lang=en&private=x", { headers: { accept: "text/html,*/*" } }));
  expect(r.status).toBe(302);
  expect(r.headers.get("location")).toBe(`${origin}/docs?lang=en`);
});

async function rpc(method: string, params: object, lang = "es") {
  const r = await handle(request(`/docs-mcp?lang=${lang}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  expect(r.headers.has("mcp-session-id")).toBe(false);
  expect(r.status).toBe(200);
  return r.json();
}

it("rechaza consultas desde otro origen y no acepta datos extra en la ayuda", async () => {
  const r = await handle(request("/docs-mcp", { method: "POST", headers: { Origin: "https://other.invalid" } }));
  expect(r.status).toBe(403);
  const answer = await rpc("tools/call", { name: "get_connection_guide", arguments: { file: "list.csv" } });
  expect(answer.error ?? answer.result.isError).toBeTruthy();
});

it("desde cero solo ofrece ayuda, sin sesión, programas ni acceso a listas", async () => {
  const init = await rpc("initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  expect(init.result.instructions).toContain(`${origin}/docs`);
  const names = ["get_connection_guide", "list_capabilities", "get_troubleshooting"] as const;
  const { tools } = (await rpc("tools/list", {})).result;
  expect(tools.map((t: { name: string }) => t.name)).toEqual(names);
  for (const name of names) {
    const { result } = await rpc("tools/call", { name, arguments: {} });
    const text = result.content[0].text;
    expect(text).toContain({ get_connection_guide: "sin revelar", list_capabilities: "search", get_troubleshooting: "draw-waiting" }[name]);
  }
  for (const name of ["execute", "check", "search"]) {
    const r = await rpc("tools/call", { name, arguments: {} });
    expect(r.error ?? r.result.isError).toBeTruthy();
  }
});

it.each(["es", "en"])("publica en %s ejemplos que coinciden con tools/list y tools/call locales", async (lang) => {
  const r = await handle(request(`/docs?lang=${lang}`));
  expect(r.headers.get("content-type")).toContain("text/markdown");
  const doc = await r.text();
  // Lo primero que se lee es que no se puede conectar todavía.
  expect(doc.split("\n")[0]).toBe(lang === "es" ? "**El servidor remoto es una propuesta: todavía no se puede conectar.** Hoy funciona el servidor local." : "**The remote server is a proposal: you cannot connect to it yet.** The local server works today.");
  expect(doc).toContain(lang === "es" ? "sin revelar" : "without revealing");
  const { result } = await rpc("tools/call", { name: "list_capabilities", arguments: {} }, lang);
  expect(doc).toContain(result.content[0].text);
  const m = await mesa();
  try {
    const { client } = await m.abrir();
    const { tools } = await client.listTools();
    const examples = [...doc.matchAll(/```json\n(.+)\n```/g)].map((match) => JSON.parse(match[1]!));
    expect(examples.map(e => e.name).sort()).toEqual(tools.map(t => t.name).sort());
    // Cada servidor, con las herramientas que de verdad tiene.
    const help = (await rpc("tools/list", {}, lang)).result.tools.map((t: { name: string }) => t.name);
    const lists = doc.split("\n").filter((line) => /^- (Servidor|Local|Remote|Esta ayuda|This help)/.test(line)).map((line) => line.slice(line.lastIndexOf(": ") + 2));
    const named = (line: string) => line.match(/\b(?!y\b|and\b)[a-z_]+\b/g) ?? [];
    expect(named(lists[0]!).sort()).toEqual(tools.map(t => t.name).sort());
    expect(named(lists[1]!).slice(0, actions.length)).toEqual(actions.map(([name]) => name));
    expect(named(lists[2]!)).toEqual(help);
    if (lang === "en") expect(doc.replace("Español", "")).toMatch(/^[\x00-\x7f]*$/);
    for (const { name, arguments: args, response } of examples) {
      const schema = tools.find(t => t.name === name)!.inputSchema;
      expect(Object.keys(args)).toEqual(Object.keys(schema.properties!));
      if (name === "execute") expect(args).toEqual({ code: "return 2 + 2" });
      const answer = await client.callTool({ name, arguments: args });
      const [block] = answer.content as { text: string }[];
      expect(JSON.parse(block!.text)).toMatchObject(response);
    }
    expect(m.red.sorteos).toHaveLength(0);
  } finally {
    await m.borrar();
  }
});
