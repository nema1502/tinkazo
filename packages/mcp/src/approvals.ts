import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { listed, plain, type Before } from "./guard";

/**
 * El sí de la persona para sortear otra vez entre la misma gente.
 *
 * Hay dos caminos, y ninguno pasa por lo que escribe el asistente. Si su programa sabe preguntarle a la persona, se le pregunta ahí
 * mismo (server.ts). Si no, el pedido queda anotado en la carpeta de Tinkazo de su usuario y ella lo aprueba con un comando en su
 * terminal (cli.ts), que solo contesta a un teclado.
 *
 * Un sí vale para ese pedido exacto, una sola vez y por una hora. Lo anotado no lleva ningún nombre de la lista.
 */

const HOUR = 3_600_000;

export interface Request {
  readonly code: string;
  readonly listHash: string;
  readonly what: string;
  readonly count: number;
  readonly winners: number;
  readonly alternates: number;
  readonly reason: string;
  readonly before: readonly Before[];
  readonly at: number;
  /** El idioma del sorteo que se pidió: en ese se le pregunta a la persona. */
  readonly language: "es" | "en";
}

export const defaultState = (): string => join(homedir(), ".tinkazo");

/** El pedido entero en doce letras: si cambia la lista, el texto, los lugares o el motivo, es otro pedido y necesita otro sí. */
export const requestCode = (listHash: string, what: string, places: unknown, reason: string, before: readonly Before[]): string =>
  createHash("sha256")
    .update(JSON.stringify([listHash, what, places, reason, before.map((b) => b.id).sort()]))
    .digest("hex")
    .slice(0, 12);

/** Lo que se le pregunta. El texto que no es de acá va sin caracteres que no se ven, también si alguien tocó el archivo del pedido. */
export function question(r: Request): string {
  const what = plain(r.what);
  const reason = plain(r.reason);
  if (r.language === "es") {
    return [
      `Esta gente ya estuvo en un sorteo: ${r.before.map((d) => `el número ${d.id}, "${plain(d.what)}"`).join(" y ")}.`,
      `El asistente pide otro: "${what}", ${r.winners} de ${r.count} personas${r.alternates ? ` y ${r.alternates} suplentes` : ""}.`,
      `El motivo que da: "${reason}".`,
      "Decí que sí solo si lo pediste vos. El sorteo anterior sigue a la vista, y este va a decir que no es el primero.",
    ].join("\n");
  }
  return [
    `These people were already in a draw: ${listed(r.before)}.`,
    `The assistant asks for another one: "${what}", ${r.winners} out of ${r.count} people${r.alternates ? ` and ${r.alternates} alternates` : ""}.`,
    `The reason it gives: "${reason}".`,
    "Say yes only if you asked for it. The earlier draw stays public, and this one will say it is not the first.",
  ].join("\n");
}

/** Lo que dice la casilla cuando el programa del asistente pregunta en su propia ventana. */
export const yesLabel = (r: Request): string => (r.language === "es" ? "Sí, sortear otra vez" : "Yes, draw again");

export class Approvals {
  constructor(
    private readonly folder: string = defaultState(),
    private readonly now: () => number = Date.now,
  ) {}

  private path(kind: "asked" | "approved", code: string): string {
    if (!/^[0-9a-f]{12}$/.test(code)) throw new Error("not a request");
    return join(this.folder, `${kind}-${code}.json`);
  }

  async ask(r: Request): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    await writeFile(this.path("asked", r.code), JSON.stringify(r), { mode: 0o600 });
  }

  /** Los pedidos que esperan, del más nuevo al más viejo. Los vencidos se borran. */
  async waiting(): Promise<Request[]> {
    const files = await readdir(this.folder).catch(() => [] as string[]);
    const out: Request[] = [];
    for (const f of files) {
      const m = /^(asked|approved)-([0-9a-f]{12})\.json$/.exec(f);
      if (!m) continue;
      const r = await this.read(join(this.folder, f));
      if (!r) await rm(join(this.folder, f), { force: true });
      else if (m[1] === "asked") out.push(r);
    }
    return out.sort((a, b) => b.at - a.at);
  }

  /** Anota el sí. La hora corre desde acá y no desde el pedido. Falso si el pedido ya no estaba o había vencido. */
  async approve(code: string): Promise<boolean> {
    const asked = this.path("asked", code);
    const r = await this.read(asked);
    if (r) await writeFile(this.path("approved", code), JSON.stringify({ ...r, at: this.now() }), { mode: 0o600 });
    await rm(asked, { force: true });
    return !!r;
  }

  async refuse(code: string): Promise<void> {
    await rm(this.path("asked", code), { force: true });
  }

  /** Usa el sí, si está. Se borra antes de sellar: vale una vez, también si el sello falla. */
  async take(code: string): Promise<boolean> {
    const mine = this.path("approved", code);
    const r = await this.read(mine);
    if (!r) return false;
    await rm(mine, { force: true });
    return true;
  }

  private async read(path: string): Promise<Request | undefined> {
    try {
      const r = JSON.parse(await readFile(path, "utf8")) as Request;
      return typeof r.at === "number" && this.now() - r.at < HOUR ? r : undefined;
    } catch {
      return undefined;
    }
  }
}
