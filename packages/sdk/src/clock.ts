import { cancelled, throwIfCancelled } from "./errors";

/** El reloj, aparte: las pruebas ponen el suyo y un sorteo entero pasa en un instante. */
export interface Clock {
  /** Milisegundos. */
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      try {
        throwIfCancelled(signal);
      } catch (e) {
        reject(e as Error);
        return;
      }
      const onAbort = (): void => {
        clearTimeout(timer);
        reject(cancelled());
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal?.addEventListener("abort", onAbort, { once: true });
    }),
};
