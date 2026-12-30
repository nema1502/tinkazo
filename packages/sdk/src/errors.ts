import type { Ticket } from "./types";

/**
 * Los errores del paquete. Uno solo, con un código que no cambia y qué hacer con él.
 *
 * Los mensajes nunca traen el nombre de una persona de la lista: dicen el lugar que ocupa. Así se pueden anotar en un
 * registro, o mostrárselos a un asistente que no tiene que ver la lista.
 */

export type ErrorCode =
  | "list-empty"
  | "list-too-small"
  | "list-too-big"
  | "name-too-short"
  | "name-too-long"
  | "name-repeated"
  | "name-reserved"
  | "entries-invalid"
  | "winners-invalid"
  | "too-many-places"
  | "what-invalid"
  | "option-unknown"
  | "option-invalid"
  | "network-not-ready"
  | "network-down"
  | "account-not-ready"
  | "signer-failed"
  | "seal-rejected"
  | "seal-unconfirmed"
  | "draw-rejected"
  | "draw-not-found"
  | "list-mismatch"
  | "number-late"
  | "result-mismatch"
  | "receipt-unreadable"
  | "cancelled";

/** What went wrong (`code`, stable), a sentence to read (`message`) and what to do about it (`fix`). */
export class TinkazoError extends Error {
  readonly code: ErrorCode;
  readonly fix: string;
  /** Safe facts about the failure: positions, limits, ids. Never a name from the list, never a key. */
  readonly details: Readonly<Record<string, unknown>>;
  /** Only when a seal with codes may have gone in: what `resume(transaction, { tickets })` needs. It is not printed with the error. */
  declare readonly tickets?: readonly Ticket[];

  constructor(code: ErrorCode, message: string, fix: string, details: Record<string, unknown> = {}, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "TinkazoError";
    this.code = code;
    this.fix = fix;
    this.details = details;
  }
}

/** Si es un error de este paquete, también si viene de otra copia del módulo. */
export const isTinkazoError = (e: unknown): e is TinkazoError =>
  e instanceof TinkazoError || (e instanceof Error && e.name === "TinkazoError" && typeof (e as { code?: unknown }).code === "string");

/** El mismo error, con otro consejo: el que sirve donde se lo llamó. */
export const withFix = (e: TinkazoError, fix: string, details: Record<string, unknown> = {}): TinkazoError => new TinkazoError(e.code, e.message, fix, { ...e.details, ...details }, e.cause);

/** Los papeles llevan nombres y sales: viajan con lo que se devuelve, y no salen en la consola, en un registro ni en un JSON. */
export const withTickets = <T extends object>(on: T, tickets: readonly Ticket[] | undefined): T => (tickets ? Object.defineProperty(on, "tickets", { value: tickets, enumerable: false }) : on);

export const cancelled = (): TinkazoError =>
  new TinkazoError("cancelled", "The operation was cancelled.", "Nothing to fix. If a list was already sealed, call resume(receipt), or resume(id or transaction, { people }).");

export const throwIfCancelled = (signal: AbortSignal | undefined): void => {
  if (signal?.aborted) throw cancelled();
};

/** Espera algo, y si se cancela se va en el momento, aunque eso no conteste nunca. */
export async function orCancelled<T>(signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  throwIfCancelled(signal);
  if (!signal) return work();
  let onAbort!: () => void;
  const stop = new Promise<never>((_, reject) => signal.addEventListener("abort", (onAbort = () => reject(cancelled())), { once: true }));
  try {
    return await Promise.race([work(), stop]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

/** Una opción que no existe es casi siempre un error de tipeo, o alguien que quiere elegir la ronda: se dice, no se ignora. */
export function onlyKnownOptions(given: object, known: readonly string[], where: string): void {
  const odd = Object.keys(given).filter((k) => !known.includes(k));
  if (odd.length) {
    throw new TinkazoError("option-unknown", `${where} does not take: ${odd.join(", ")}.`, `Use only: ${known.join(", ")}.`, { unknown: odd });
  }
}

/** Un sí o un no escrito de otra forma ("true", 1) valía como no, y la lista se sellaba con otra regla sin que nadie se enterara. */
export function onlyTrueOrFalse(given: object, options: readonly string[]): void {
  for (const option of options) {
    const value = (given as Record<string, unknown>)[option];
    if (value !== undefined && typeof value !== "boolean") throw new TinkazoError("option-invalid", `${option} is true or false.`, "Write it without quotes, or leave it out.");
  }
}
