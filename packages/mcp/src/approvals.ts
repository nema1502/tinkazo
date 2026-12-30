import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { chancesLine } from "./chances";
import { MOST_LISTED, listedForPerson, plain, type Before } from "./guard";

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
const WEEK = 7 * 24 * HOUR;

export interface Request {
  readonly code: string;
  readonly what: string;
  readonly count: number;
  /** Cuántas de esas personas ya estuvieron en los sorteos de `before`. */
  readonly again: number;
  readonly winners: number;
  readonly alternates: number;
  /** Cuántas personas tienen más de una participación, y cuántas tiene la que más. Cero si todas tienen las mismas chances. */
  readonly heavier: number;
  readonly most: number;
  /** Si la misma persona puede ganar más de una vez. */
  readonly twice: boolean;
  readonly reason: string;
  readonly before: readonly Before[];
  readonly at: number;
  /** El idioma del sorteo que se pidió: en ese se le pregunta a la persona. */
  readonly language: "es" | "en";
}

/** El idioma de la computadora: en ese se le habla a la persona si nadie dijo otro. */
export const systemLanguage = (): "es" | "en" => (Intl.DateTimeFormat().resolvedOptions().locale.startsWith("es") ? "es" : "en");

export const defaultState = (): string => join(homedir(), ".tinkazo");

/** El pedido entero en doce letras: si cambia la lista, el texto, los lugares o el motivo, es otro pedido y necesita otro sí. */
export const requestCode = (listHash: string, what: string, places: unknown, reason: string, before: readonly Before[]): string =>
  createHash("sha256")
    .update(JSON.stringify([listHash, what, places, reason, before.map((b) => b.id).sort()]))
    .digest("hex")
    .slice(0, 12);

/** Lo que se le pregunta. El texto que no es de acá va sin caracteres que no se ven, también si alguien tocó el archivo del pedido. */
export function question(r: Omit<Request, "code" | "at">): string {
  const what = plain(r.what);
  const reason = plain(r.reason);
  const some = r.heavier > 0;
  // Si vuelve uno solo entre gente nueva, decir que esta gente ya estuvo hacía decir que no a otro evento.
  const part = r.again > 0 && r.again < r.count;
  if (r.language === "es") {
    const antes = [
      ...r.before.slice(0, MOST_LISTED).map((d) => `el número ${d.id}, "${plain(d.what)}"${d.stranger ? " (en la carpeta no estaba su comprobante, así que lo puede haber sellado otra persona)" : ""}`),
      ...(r.before.length > MOST_LISTED ? [`${r.before.length - MOST_LISTED} más`] : []),
    ];
    return [
      `${!part ? "Esta gente ya estuvo" : `${r.again} de estas ${r.count} personas ya ${r.again === 1 ? "estuvo" : "estuvieron"}`} en un sorteo: ${antes.join(" y ")}.`,
      `El asistente pide otro: "${what}", ${r.winners} de ${r.count} personas${r.alternates ? ` y ${r.alternates} suplentes` : ""}.`,
      ...(some ? [chancesLine(r, "es")] : []),
      ...(r.twice ? ["La misma persona puede ganar más de una vez."] : []),
      `El motivo que da: "${reason}".`,
      "Decí que sí solo si lo pediste vos. El sorteo anterior sigue a la vista, y este va a decir que no es el primero.",
    ].join("\n");
  }
  return [
    `${!part ? "These people were" : `${r.again} of these ${r.count} people ${r.again === 1 ? "was" : "were"}`} already in a draw: ${listedForPerson(r.before)}.`,
    `The assistant asks for another one: "${what}", ${r.winners} out of ${r.count} people${r.alternates ? ` and ${r.alternates} alternates` : ""}.`,
    ...(some ? [chancesLine(r, "en")] : []),
    ...(r.twice ? ["The same person can win more than once."] : []),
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

  private path(kind: "asked" | "approved" | "refused", code: string): string {
    if (!/^[0-9a-f]{12}$/.test(code)) throw new Error("not a request");
    return join(this.folder, `${kind}-${code}.json`);
  }

  async ask(r: Request): Promise<void> {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    // Un no de otra vez, a este mismo pedido, es de otra sesión: ahora se pregunta de nuevo.
    await rm(this.path("refused", r.code), { force: true });
    await writeFile(this.path("asked", r.code), JSON.stringify(r), { mode: 0o600 });
  }

  /** Un pedido que otro reemplazó ya no se le muestra a la persona. */
  async drop(code: string): Promise<void> {
    await rm(this.path("asked", code), { force: true });
  }

  /** Los pedidos que esperan, del más nuevo al más viejo. Los vencidos se borran. */
  async waiting(): Promise<Request[]> {
    const files = await readdir(this.folder).catch(() => [] as string[]);
    const out: Request[] = [];
    for (const f of files) {
      const m = /^(asked|approved|refused)-([0-9a-f]{12})\.json$/.exec(f);
      if (!m) continue;
      // Un no lo espera el servidor que preguntó, que puede tardar en volver a mirar.
      const r = await this.read(join(this.folder, f), m[1] === "refused" ? WEEK : HOUR);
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

  /**
   * Anota el no, sin nada de la lista: quien preguntó es otro programa, y tiene que enterarse para no volver a preguntar. Lo último que
   * dijo la persona es lo que vale, así que se lleva cada sí de antes de esta pregunta que nadie usó. No se sabe si eran para la misma
   * gente, porque eso no se anota: si uno era para otra, se le vuelve a preguntar.
   */
  async refuse({ code, at }: Pick<Request, "code" | "at">): Promise<void> {
    // También si el pedido venció mientras lo pensaba: es un no igual.
    await writeFile(this.path("refused", code), JSON.stringify({ at: this.now() }), { mode: 0o600 });
    await rm(this.path("asked", code), { force: true });
    for (const f of await readdir(this.folder)) {
      if (!/^approved-[0-9a-f]{12}\.json$/.test(f)) continue;
      const yes = await this.read(join(this.folder, f));
      if (!yes || yes.at <= at) await rm(join(this.folder, f), { force: true });
    }
  }

  /** Si la persona ya dijo que no a ese pedido. Se lee una vez: desde ahí lo recuerda quien pregunta. */
  async wasRefused(code: string): Promise<boolean> {
    const mine = this.path("refused", code);
    if (!(await this.read(mine, WEEK))) return false;
    await rm(mine, { force: true });
    return true;
  }

  /** Usa el sí, si está. Se borra antes de sellar: vale una vez, también si el sello falla. */
  async take(code: string): Promise<boolean> {
    const mine = this.path("approved", code);
    const r = await this.read(mine);
    if (!r) return false;
    await rm(mine, { force: true });
    return true;
  }

  private async read(path: string, lasts = HOUR): Promise<Request | undefined> {
    try {
      const r = JSON.parse(await readFile(path, "utf8")) as Request;
      return typeof r.at === "number" && this.now() - r.at < lasts ? r : undefined;
    } catch {
      return undefined;
    }
  }
}
