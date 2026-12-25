import { QUICKNET, readRound, roundEndpoint } from "../../../src/protocol/quicknet";

/** Se acabó el plazo, o se cortó antes. */
export class Late extends Error {}

/**
 * Los pedidos que no pueden quedar abiertos para siempre.
 *
 * Un servidor puede tomar la conexión y no contestar nunca, o mandar el principio y quedarse callado. Y un `fetch` ajeno puede no
 * hacerle caso a la señal: por eso, además de cortarlo, se corre contra el plazo.
 */
export async function inTime<T>(ms: number, signal: AbortSignal | null | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const limit = new AbortController();
  const stop = (): void => limit.abort();
  const late = new Promise<never>((_, reject) => limit.signal.addEventListener("abort", () => reject(new Late("no answer in time")), { once: true }));
  const timer = setTimeout(stop, ms);
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) stop();
  try {
    return await Promise.race([work(limit.signal), late]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

/** Cuánto se espera a un relay del número público antes de pasar al que sigue. Uno sano contesta en menos de un segundo. */
export const RELAY_MS = 5_000;

/** Un `fetch` con plazo hasta la última letra de la respuesta, para el código del protocolo, que recibe uno y no pone el suyo. */
export const withDeadline =
  (fetchFn: typeof fetch, ms: number): typeof fetch =>
  (url, init) =>
    inTime(ms, init?.signal, async (signal) => {
      const res = await fetchFn(url, { ...init, signal });
      return new Response((await res.text()) || null, { status: res.status });
    });

/**
 * Le pide el número a un relay, uno distinto en cada vuelta: así uno que no contesta, o que contesta cualquier cosa, no deja un sorteo
 * sin terminar. Cada vez que se los recorrió a todos hay un poco más de paciencia, por si la lenta es la red de quien pide.
 */
export async function askRelay(turn: number, round: number, fetchFn: typeof fetch, signal: AbortSignal | undefined): Promise<string> {
  const { relays } = QUICKNET;
  const relay = relays[turn % relays.length] as (typeof relays)[number];
  const ask = withDeadline(fetchFn, RELAY_MS * Math.min(3, 1 + Math.floor(turn / relays.length)));
  let status = 0;
  // La dirección que ese relay sirve y, si no la tiene, la otra.
  for (const url of new Set([roundEndpoint(relay, round), roundEndpoint(relay, round, "v2"), roundEndpoint(relay, round, "v1")])) {
    const res = await ask(url, { cache: "no-store", ...(signal ? { signal } : {}) });
    status = res.status;
    if (status === 404) continue;
    const signature = res.ok ? readRound(await res.json(), round) : null;
    if (signature) return signature;
    break;
  }
  throw new Error(`the relay gave no number (${status})`);
}
