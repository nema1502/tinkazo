import { McpServer, WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { z } from "zod";
import { version } from "../package.json";
import { guideText } from "./guide-text";

/** Solo ayuda pública. No comparte sesión, herramientas ni archivos con /mcp. */
export function guideHandler({ origin, enabled = false }: { origin: string; enabled?: boolean }) {
  const base = new URL(origin);
  if (base.protocol !== "https:" || origin !== base.origin) throw new Error("Se necesita un origen HTTPS sin ruta");

  return async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);
    if (enabled !== true || (pathname !== "/docs" && pathname !== "/docs-mcp")) return new Response(null, { status: 404 });
    const lang = searchParams.get("lang") === "en" ? "en" : "es";
    const url = `${origin}/docs?lang=${lang}`;
    if (pathname === "/docs") {
      if (request.method !== "GET") return methodNotAllowed("GET");
      return new Response(guideText(origin, lang).markdown, {
        headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Language": lang, "X-Content-Type-Options": "nosniff" },
      });
    }
    if (request.method === "GET" && request.headers.get("accept")?.includes("text/html")) return Response.redirect(url, 302);
    if (request.method !== "POST") return methodNotAllowed("POST");
    if (request.headers.has("origin") && request.headers.get("origin") !== origin) return new Response(null, { status: 403 });

    const { tools } = guideText(origin, lang);
    const server = new McpServer({ name: "tinkazo-docs", version }, {
      instructions: `${url}\n${tools.get_connection_guide.text}`,
    });
    for (const [name, { description, text }] of Object.entries(tools)) {
      server.registerTool(name, {
        description,
        inputSchema: z.strictObject({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
      }, () => ({ content: [{ type: "text", text }] }));
    }
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request);
    } finally {
      await server.close();
    }
  };
}

function methodNotAllowed(allow: string) {
  return new Response(null, { status: 405, headers: { Allow: allow } });
}
