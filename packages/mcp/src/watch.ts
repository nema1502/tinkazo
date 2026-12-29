import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

interface Identity {
  id: string;
  owner: string;
  network: string;
}

interface Share extends Identity {
  status: string;
  permission?: string;
  reference?: string;
  expiresAt?: number;
}

/** Adaptadores ligados a la sesión autenticada, nunca a argumentos del modelo. */
export interface WatchAccess {
  language: "es" | "en";
  now(): number;
  authorize(): Promise<{ account: string; scopes: readonly string[] } | null>;
  lookup(account: string, id: string): Promise<(Identity & { game: string }) | null>;
  isCatalogGame(game: string): boolean;
  confirm(account: string, id: string, expiresAt: number, question: string): Promise<boolean>;
  resolve(account: string, id: string, expiresAt: number): Promise<Share | null>;
}

const words = {
  es: {
    title: "Ver sorteo",
    description: "Entregá watchUrl sin adelantar el resultado. Usá guest solo si te piden compartir, con expiresAt en milisegundos desde la época Unix.",
    personal: "Enlace personal. Entrá con tu cuenta para ver el sorteo de prueba.",
    guest: "Enlace privado para espectadores. Cualquiera que lo tenga puede ver los nombres y el resultado.",
    question: (id: string, date: string) => `¿Compartís el sorteo de prueba ${id}? Cualquiera con el enlace verá el juego, el premio, los nombres y el resultado, sin poder hacer cambios, hasta ${date}.`,
    denied: "No se pudo autorizar el acceso. Revisá la cuenta y los permisos.",
    retry: "Volvé a pedir el enlace con get_watch_link y el mismo número. No vuelvas a sellar.",
    expired: "El acceso compartido venció. Tu cuenta conserva el sorteo y el comprobante.",
    revoked: "El acceso compartido terminó. Tu cuenta conserva el sorteo y el comprobante.",
  },
  en: {
    title: "Watch draw",
    description: "Give watchUrl without revealing the result. Use guest only when asked to share, with expiresAt in milliseconds since the Unix epoch.",
    personal: "Personal link. Sign in to your account to watch the test draw.",
    guest: "Private spectator link. Anyone with the link can see the names and the result.",
    question: (id: string, date: string) => `Share test draw ${id}? Anyone with the link can see the game, prize, names and result without making changes until ${date}.`,
    denied: "Access was not authorized. Check your account and permissions.",
    retry: "Request the link again with get_watch_link and the same number. Do not seal again.",
    expired: "Shared access expired. Your account keeps the draw and receipt.",
    revoked: "Shared access ended. Your account keeps the draw and receipt.",
  },
};

const number = z.string().regex(/^[1-9][0-9]{0,19}$/);
const inputSchema = z.strictObject({
  id: number,
  audience: z.enum(["owner", "guest"]).optional(),
  expiresAt: z.int().positive().max(8640000000000000).optional(),
});
const base = "https://tinkazo.app/ver#";

async function link(access: WatchAccess, { id, audience = "owner", expiresAt }: z.infer<typeof inputSchema>) {
  const w = words[access.language];
  const denied = { code: "denied", message: w.denied } as const;
  if (!number.safeParse(id).success) return denied;
  const retry = { id, code: "retry", message: w.retry } as const;
  try {
    const authorizedAccount = async () => {
      const auth = await access.authorize();
      if (!auth?.account || !Array.isArray(auth.scopes) || !auth.scopes.includes("read")) return null;
      if (audience === "guest" && !auth.scopes.includes("share")) return null;
      return auth.account;
    };
    const account = await authorizedAccount();
    if (!account) return denied;
    const matches = (record: Identity) => record.network === "testnet" && record.id === id && record.owner === account;
    const draw = await access.lookup(account, id);
    if (!draw || !matches(draw) || !access.isCatalogGame(draw.game) || await authorizedAccount() !== account) return denied;
    const summary = { id, game: draw.game, audience, title: w.title };
    if (audience === "owner") {
      if (expiresAt !== undefined) return denied;
      return { ...summary, watchUrl: `${base}sorteo=${id}`, message: w.personal, verification: { tool: "check", arguments: { id } } };
    }

    if (!expiresAt) return denied;
    const expired = { code: "expired", message: w.expired } as const;
    if (!(access.now() < expiresAt)) return expired;
    const question = w.question(id, new Date(expiresAt).toISOString());
    if (await access.confirm(account, id, expiresAt, question) !== true) return denied;
    if (await authorizedAccount() !== account) return denied;
    if (!(access.now() < expiresAt)) return expired;
    const share = await access.resolve(account, id, expiresAt);
    if (!share || !matches(share) || await authorizedAccount() !== account) return denied;
    if (share.status === "revoked") return { code: "revoked", message: w.revoked };
    if (share.status === "expired" || !(access.now() < expiresAt)) return expired;
    if (share.status !== "active" || share.permission !== "read" || share.expiresAt !== expiresAt) return denied;
    if (typeof share.reference !== "string" || !/^[A-Za-z0-9_-]{22,128}$/.test(share.reference)) return denied;
    return { ...summary, watchUrl: `${base}espectador=${share.reference}`, message: w.guest, expiresAt };
  } catch {
    return retry;
  }
}

/** Después del sello, sin esperar el resultado ni copiar campos del comprobante. */
export function formatSealWatch(access: WatchAccess, id: string) {
  return link(access, { id });
}

export function registerWatchLink(server: McpServer, access: WatchAccess): void {
  const { title, description } = words[access.language];
  server.registerTool("get_watch_link", { title, description, inputSchema }, async (args): Promise<CallToolResult> => {
    const result = await link(access, args);
    return { content: [{ type: "text", text: JSON.stringify(result) }], isError: "code" in result };
  });
}
