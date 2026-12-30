import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { SITE } from "../../sdk/src/receipt";
import { gameName } from "./games";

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
  /** La zona horaria de la persona, por ejemplo America/La_Paz: en esa se le dice hasta cuándo dura el enlace. */
  timeZone: string;
  now(): number;
  authorize(): Promise<{ account: string; scopes: readonly string[] } | null>;
  lookup(account: string, id: string): Promise<(Identity & { game: string }) | null>;
  isCatalogGame(game: string): boolean;
  confirm(account: string, id: string, expiresAt: number, question: string): Promise<boolean>;
  resolve(account: string, id: string, expiresAt: number): Promise<Share | null>;
  /** Corta todos los enlaces para mirar de ese sorteo. Los que se pidan después llevan otra clave. */
  revoke(account: string, id: string): Promise<void>;
}

/** Lo más que dura un enlace para mirar. */
export const MOST_WATCH_MS = 24 * 60 * 60 * 1000;

/** Una fecha como la diría una persona, en su hora y con el nombre de su zona. Los espacios raros que pone el formato salen comunes. */
export function sayWhen(at: number, language: "es" | "en", timeZone: string): string {
  const format = new Intl.DateTimeFormat(language, { timeZone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZoneName: "long" });
  return format.format(at).replace(/\s/g, " ");
}

const words = {
  es: {
    title: "Ver sorteo",
    description: "Entregá watchUrl sin adelantar el resultado. Usá guest solo si te piden compartir, con expiresAt en milisegundos desde la época Unix, hasta 24 horas desde ahora.",
    personal: "Enlace personal. Entrá con tu cuenta para ver el sorteo de prueba.",
    guest: (date: string) => `Enlace para mirar. Cualquiera que lo tenga ve el juego, el premio y los lugares que salieron, sin nombres, hasta el ${date}. Lo podés quitar antes con remove_watch_link.`,
    question: (id: string, date: string) => `¿Compartís el sorteo de prueba ${id}? Cualquiera con el enlace va a ver el juego, el premio y los lugares que salieron, sin nombres y sin poder cambiar nada, hasta el ${date}.`,
    denied: "No se pudo autorizar el acceso. Revisá la cuenta y los permisos.",
    retry: "Volvé a pedir el enlace con get_watch_link y el mismo número. No vuelvas a sellar.",
    tooLong: "El enlace para mirar dura 24 horas como mucho. Pedilo otra vez con una fecha más cercana.",
    removeTitle: "Quitar el enlace para mirar",
    remove: "Corta los enlaces para mirar de un sorteo, solo si la persona lo pide. Para cambiar la clave, quitalo y pedí otro con get_watch_link.",
    removed: "El enlace para mirar ya no abre. Si pedís otro, lleva una clave nueva.",
    removeRetry: "No se pudo confirmar que el enlace dejó de abrir. Volvé a quitarlo.",
    expired: "El acceso compartido venció. Tu cuenta conserva el sorteo y el comprobante.",
    revoked: "El acceso compartido terminó. Tu cuenta conserva el sorteo y el comprobante.",
  },
  en: {
    title: "Watch draw",
    description: "Give watchUrl without revealing the result. Use guest only when asked to share, with expiresAt in milliseconds since the Unix epoch, up to 24 hours from now.",
    personal: "Personal link. Sign in to your account to watch the test draw.",
    guest: (date: string) => `Link to watch. Anyone with it sees the game, the prize and the places that came out, without names, until ${date}. You can remove it earlier with remove_watch_link.`,
    question: (id: string, date: string) => `Share test draw ${id}? Anyone with the link will see the game, the prize and the places that came out, without names and without changing anything, until ${date}.`,
    denied: "Access was not authorized. Check your account and permissions.",
    retry: "Request the link again with get_watch_link and the same number. Do not seal again.",
    tooLong: "A link to watch lasts 24 hours at most. Ask again with an earlier date.",
    removeTitle: "Remove the link to watch",
    remove: "Cut off the links to watch a draw, only when the person asks. To change the key, remove it and request another one with get_watch_link.",
    removed: "The link to watch no longer opens. If you ask for another one, it has a new key.",
    removeRetry: "We could not confirm that the link stopped opening. Remove it again.",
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
/** La página de comprobar. Todavía no abre un sorteo por su número ni por una referencia: watch.md dice qué falta. */
const base = `${SITE}/verificar.html#`;

/** La cuenta de la sesión, si hoy tiene esos permisos. */
async function accountWith(access: WatchAccess, scopes: readonly string[]): Promise<string | null> {
  const auth = await access.authorize();
  return auth?.account && Array.isArray(auth.scopes) && scopes.every((s) => auth.scopes.includes(s)) ? auth.account : null;
}
const isOwn = (record: Identity, account: string, id: string): boolean => record.network === "testnet" && record.id === id && record.owner === account;

async function link(access: WatchAccess, { id, audience = "owner", expiresAt }: z.infer<typeof inputSchema>) {
  const w = words[access.language];
  const denied = { code: "denied", message: w.denied } as const;
  if (!number.safeParse(id).success) return denied;
  const retry = { id, code: "retry", message: w.retry } as const;
  try {
    const authorizedAccount = () => accountWith(access, audience === "guest" ? ["read", "share"] : ["read"]);
    const account = await authorizedAccount();
    if (!account) return denied;
    const draw = await access.lookup(account, id);
    if (!draw || !isOwn(draw, account, id) || !access.isCatalogGame(draw.game) || await authorizedAccount() !== account) return denied;
    const summary = { id, game: draw.game, gameName: gameName(draw.game, access.language), audience, title: w.title };
    if (audience === "owner") {
      if (expiresAt !== undefined) return denied;
      return { ...summary, watchUrl: `${base}sorteo=${id}`, message: w.personal, verification: { tool: "check", arguments: { id } } };
    }

    if (!expiresAt) return denied;
    const expired = { code: "expired", message: w.expired } as const;
    if (!(access.now() < expiresAt)) return expired;
    if (expiresAt - access.now() > MOST_WATCH_MS) return { code: "too-long", message: w.tooLong };
    const until = sayWhen(expiresAt, access.language, access.timeZone);
    const question = w.question(id, until);
    if (await access.confirm(account, id, expiresAt, question) !== true) return denied;
    if (await authorizedAccount() !== account) return denied;
    if (!(access.now() < expiresAt)) return expired;
    const share = await access.resolve(account, id, expiresAt);
    if (!share || !isOwn(share, account, id) || await authorizedAccount() !== account) return denied;
    if (share.status === "revoked") return { code: "revoked", message: w.revoked };
    if (share.status === "expired" || !(access.now() < expiresAt)) return expired;
    if (share.status !== "active" || share.permission !== "read" || share.expiresAt !== expiresAt) return denied;
    if (typeof share.reference !== "string" || !/^[A-Za-z0-9_-]{22,128}$/.test(share.reference)) return denied;
    return { ...summary, watchUrl: `${base}espectador=${share.reference}`, message: w.guest(until), expiresAt };
  } catch {
    return retry;
  }
}

/** Después del sello, sin esperar el resultado ni copiar campos del comprobante. */
export function formatSealWatch(access: WatchAccess, id: string) {
  return link(access, { id });
}

export function registerWatchLink(server: McpServer, access: WatchAccess): void {
  const w = words[access.language];
  const reply = (result: object): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(result) }], isError: "code" in result });
  server.registerTool("get_watch_link", { title: w.title, description: w.description, inputSchema }, async (args) => reply(await link(access, args)));
  server.registerTool("remove_watch_link", {
    title: w.removeTitle, description: w.remove, inputSchema: z.strictObject({ id: number }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  }, async ({ id }) => {
    const denied = { code: "denied", message: w.denied };
    try {
      const account = await accountWith(access, ["share"]);
      const draw = account && (await access.lookup(account, id));
      if (!account || !draw || !isOwn(draw, account, id)) return reply(denied);
      await access.revoke(account, id);
      return reply({ id, removed: true, message: w.removed });
    } catch {
      return reply({ id, code: "retry", message: w.removeRetry });
    }
  });
}
