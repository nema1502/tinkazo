import type { CallToolResult, McpServer, ServerContext } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Checked } from "./check";
import { gameName } from "./games";

/** Lo que se guarda de un sorteo: su huella, cuántos eran y cómo va. Nunca la lista, ni el comprobante, que la lleva. */
interface Seal {
  readonly account: string;
  readonly network: "testnet";
  readonly id: string;
  readonly game: string;
  readonly round: number;
  readonly listHash: string;
  /** Cuántas participaciones hay en la lista sellada. */
  readonly count: number;
}

export interface Draw extends Seal {
  readonly state: "waiting-round" | "confirming" | "confirmed" | "failed";
  readonly retryAt: number | null;
  /** Desde acá ya no se muestra, y se borra solo. */
  readonly expiresAt: number;
  readonly version: number;
}

/** Cuánto se guarda un sorteo. */
export const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Almacenamiento compartido y persistente. Garantías de atomicidad en follow.md. */
export interface Repository {
  insert(draw: Draw): Promise<void>;
  get(account: string, id: string): Promise<Draw | undefined>;
  recent(account: string, limit: number): Promise<readonly Draw[]>;
  due(now: number): Promise<readonly Draw[]>;
  replace(before: Draw, after: Draw): Promise<boolean>;
  remove(account: string, id: string): Promise<void>;
  removeExpired(now: number): Promise<void>;
}

const number = z.string().regex(/^\d{1,20}$/);

export function followSeal(store: Repository, seal: Seal, now: number) {
  const { account, network, id, game, round, listHash, count } = seal;
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 1;
  if (network !== "testnet" || !account || !game || !number.safeParse(id).success || !whole(round) || !whole(count) || !/^[0-9a-f]{64}$/.test(listHash)) {
    throw new Error("invalid-seal");
  }
  // Campo por campo: si quien llama trae de más, como los nombres o el comprobante, no se guarda.
  return store.insert({ account, network, id, game, round, listHash, count, state: "waiting-round", retryAt: now, expiresAt: now + KEEP_MS, version: 0 });
}

export interface NetworkReader {
  observe(draw: Draw): Promise<Draw["state"] | "ready">;
}

interface Worker extends NetworkReader {
  /** Solo completar este sello, de forma idempotente. Nunca sellar. */
  complete(draw: Draw): Promise<void>;
}

/** Un turno del servicio programado. El chat no tiene acceso a complete. Lo que falla con un sorteo se reintenta en otro turno y no frena a los demás. */
export async function reconcile(store: Repository, worker: Worker, now: number) {
  await store.removeExpired(now).catch(() => undefined);
  for (const draw of await store.due(now)) {
    if (draw.network !== "testnet" || draw.expiresAt <= now || draw.retryAt === null || draw.retryAt > now) continue;
    if (draw.state === "confirmed" || draw.state === "failed") continue;
    try {
      const observed = await worker.observe(draw).catch(() => "confirming" as const);
      const state = observed === "ready" ? "confirming" : observed;
      const retryAt = state === "confirmed" || state === "failed" ? null : now + 5000;
      const updated = { ...draw, version: draw.version + 1, state, retryAt };
      if ((await store.replace(draw, updated)) && observed === "ready") await worker.complete(updated);
    } catch {
      // Si falló el guardado, la fila sigue vencida. Si falló el envío, pudo llegar: queda en confirming hasta volver a leer la red.
    }
  }
}

export function drawStatus({ id, network, game, round, count, listHash, state, retryAt, expiresAt }: Draw, language: "es" | "en") {
  const next = state === "confirmed" ? "result" : state === "failed" ? "check" : "draw_status";
  return { id, network, game, gameName: gameName(game, language), round, count, listHash, state, next, retryAt, keptUntil: new Date(expiresAt).toISOString() };
}

interface Reads {
  store: Pick<Repository, "get" | "recent" | "remove">;
  account(ctx: ServerContext): Promise<string>;
  language: "es" | "en";
  now(): number;
  /** Los lugares de la lista sellada que salieron, desde el 1 y en orden. Se leen en la red: acá no hay nombres. */
  result(draw: Draw): Promise<{ winners: readonly number[]; alternates: readonly number[] }>;
  check(draw: Draw): Promise<Checked>;
}

const descriptions = {
  draw_status: { es: "Consulta el estado y cuándo volver a preguntar, sin mostrar quién salió.", en: "Get status and when to ask again, without saying who came out." },
  list_draws: { es: "Consulta tus sorteos de los últimos 30 días, hasta diez.", en: "List your draws from the last 30 days, up to ten." },
  result: { es: "Muestra los lugares de la lista que salieron, solo si la persona pide el resultado. Los nombres no se guardan: están en el comprobante de quien organiza.", en: "Show which places of the list came out, only when the person asks for the result. Names are not kept: they are in the organizer's receipt." },
  check: { es: "Comprueba tu sorteo. Contá también lo que no prueba y si la misma lista se selló más de una vez.", en: "Check your draw. Also tell the person what it does not prove, and if the same list was sealed more than once." },
  forget_draw: { es: "Borra lo guardado de un sorteo, solo si la persona lo pide. El sorteo sigue en la red y su comprobante vale igual.", en: "Delete what is kept about a draw, only when the person asks. The draw stays on the network and its receipt still holds." },
};

const names = {
  es: "Son lugares de la lista sellada, desde el 1. Los nombres están en el comprobante de quien organiza.",
  en: "These are places in the sealed list, starting at 1. The names are in the organizer's receipt.",
};

const text = (value: unknown, isError = false): CallToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }], isError });

/** Solo en el servidor por cuenta, no en el servidor local que ya tiene su propio check. */
export function registerFollow(server: McpServer, reads: Reads) {
  for (const name of ["draw_status", "list_draws", "result", "check", "forget_draw"] as const) {
    const inputSchema = name === "list_draws" ? z.strictObject({}) : z.strictObject({ id: number });
    server.registerTool(name, {
      description: descriptions[name][reads.language], inputSchema,
      annotations: name === "forget_draw" ? { readOnlyHint: false, destructiveHint: true, idempotentHint: true } : { readOnlyHint: true },
    }, async (args, ctx) => {
      try {
        const account = await reads.account(ctx);
        if (!account) return text({ error: "unauthorized" }, true);
        const own = (draw: Draw) => draw.account === account && draw.network === "testnet" && draw.expiresAt > reads.now();
        if (name === "list_draws") {
          const recent = await reads.store.recent(account, 10);
          return text(recent.filter(own).slice(0, 10).map((draw) => drawStatus(draw, reads.language)));
        }
        const id = number.parse(args.id);
        const draw = await reads.store.get(account, id);
        if (!draw || !own(draw) || draw.id !== id) return text({ error: "not-found" }, true);
        if (name === "check") {
          const { holds, status, summary, sameListSealed, doesNotProve } = await reads.check(draw);
          return text({ holds, status, summary, sameListSealed, doesNotProve });
        }
        if (name === "forget_draw") {
          await reads.store.remove(account, id);
          return text({ id, forgotten: true });
        }
        if (name === "result" && draw.state === "confirmed") {
          const place = z.array(z.int().min(1).max(draw.count));
          const { winners, alternates } = z.object({ winners: place, alternates: place }).parse(await reads.result(draw));
          return text({ winners, alternates, note: names[reads.language] });
        }
        return text(drawStatus(draw, reads.language));
      } catch {
        return text({ error: "unavailable" }, true);
      }
    });
  }
}
