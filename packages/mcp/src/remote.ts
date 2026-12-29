import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { version } from "../package.json";

const actions = [
  ["receipt", "draw:read", "Consultar un comprobante / Read a receipt"],
  ["create", "draw:create", "Crear un sorteo desde un borrador / Create a draw from a draft"],
  ["complete", "draw:complete", "Completar un sorteo / Complete a draw"],
] as const;
const scopes = actions.map(([, scope]) => scope);
type Action = typeof actions[number][0];

/** Resultado de verificar el token y consultar la conexión vigente en el proveedor. */
export interface Grant {
  issuer: string;
  audience: string;
  account: string;
  client: string;
  connection: { account: string; client: string };
  expiresAt: number;
  scopes: readonly string[];
  active: boolean;
  consented: boolean;
  pkce: string;
}

export interface RemoteOptions {
  enabled?: boolean;
  origin: string;
  issuer: string;
  clients: readonly string[];
  verify(token: string): Promise<Grant | undefined>;
  /** Resolver el identificador solo dentro de la cuenta indicada. */
  run(account: string, action: Action, id: string): Promise<string | null>;
  now?(): number;
}

function secureOrigin(value: string): boolean {
  return URL.canParse(value) && value.startsWith("https://") && new URL(value).origin === value;
}

export function remoteHandler(options: RemoteOptions) {
  const { origin, issuer } = options;
  const resource = `${origin}/mcp`;
  const metadata = `${origin}/.well-known/oauth-protected-resource/mcp`;

  async function authorize(token: string) {
    try {
      const grant = await options.verify(token);
      const now = options.now?.() ?? Date.now() / 1000;
      if (grant && grant.active === true && grant.consented === true && grant.pkce === "S256"
        && grant.issuer === issuer && grant.audience === resource
        && Number.isSafeInteger(grant.expiresAt) && grant.expiresAt > now
        && grant.account.trim() && grant.account === grant.connection.account
        && grant.client.trim() && options.clients.includes(grant.client) && grant.client === grant.connection.client
        && Array.isArray(grant.scopes) && grant.scopes.length && grant.scopes.every(s => scopes.includes(s))) {
        return { account: grant.account, client: grant.client, scopes: new Set(grant.scopes) };
      }
    } catch {
      // Un fallo del proveedor no concede permisos ni revela detalles al cliente.
    }
    return undefined;
  }

  return async (request: Request): Promise<Response> => {
    if (options.enabled !== true || !secureOrigin(origin) || !secureOrigin(issuer)) return new Response(null, { status: 404 });
    if (request.url === metadata && request.method === "GET") {
      return Response.json({ resource, authorization_servers: [issuer], scopes_supported: scopes, bearer_methods_supported: ["header"] });
    }
    if (request.url !== resource) return new Response(null, { status: 404 });
    const from = request.headers.get("origin");
    if (from !== null && from !== origin) return new Response(null, { status: 403 });
    const token = /^Bearer +([\w.~+/-]+=*)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const grant = token && await authorize(token);
    if (!token || !grant) {
      return new Response(null, { status: 401, headers: {
        "WWW-Authenticate": `Bearer resource_metadata="${metadata}", scope="draw:read"`,
      } });
    }
    const allowed = actions.filter(([, scope]) => grant.scopes.has(scope));
    const instructions = `Primero leé ${origin}/docs antes de enviar datos. No envíes nombres. Usá solo identificadores. `
      + `Read ${origin}/docs before sending data. Send IDs only, never names. `
      + `Permisos / Permissions: ${allowed.map(([, , description]) => description).join(", ")}.`;
    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: "tinkazo", version }, { instructions });
      for (const [name, scope, description] of allowed) {
        server.registerTool(name, {
          description, inputSchema: z.strictObject({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }),
          annotations: { readOnlyHint: name === "receipt" },
        }, async ({ id }) => {
          const current = await authorize(token);
          if (current?.account === grant.account && current.client === grant.client && current.scopes.has(scope)) {
            try {
              const text = await options.run(current.account, name, id);
              if (text !== null) return { content: [{ type: "text", text }] };
            } catch {
              // No distinguir entre un recurso ajeno, uno inexistente y un fallo interno.
            }
          }
          return { isError: true, content: [{ type: "text", text: "No disponible / Unavailable" }] };
        });
      }
      return server;
    });
    const response = await handler.fetch(request);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
}
