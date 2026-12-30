import { PAGINAS } from "../workers/enlaces/src/conteo";
import { puedeContar } from "./no-contar";

const devices = ["celular", "otro"] as const;
const modes = ["general", "sala", "prueba", "oficial"] as const;
const causes = ["normal", "red", "interfaz", "otra"] as const;
const stages = ["lcp", "inp", "cls", "ready", "response"] as const;
type Context = {
  page: typeof PAGINAS[number];
  device: typeof devices[number];
  mode: typeof modes[number];
  cause: typeof causes[number];
};
export type Sample = Context & { stage: typeof stages[number]; value: number };

export function validPage(page: unknown): page is Context["page"] {
  return (PAGINAS as readonly unknown[]).includes(page);
}
function validContext({ page, device, mode, cause }: Context) {
  return validPage(page) && devices.includes(device) && modes.includes(mode) && causes.includes(cause);
}
const valid = (value: number) => Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;

export function clean(input: unknown): Sample | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const { page, device, mode, cause, stage, value } = input as Sample;
  const sample = { page, device, mode, cause, stage, value };
  if (validContext(sample) && stages.includes(stage) && valid(value)) return sample;
}

type Entry = PerformanceEntry & { interactionId?: number; hadRecentInput?: boolean; value?: number };

/** Una llamada explícita por navegación, con las mismas reglas que las visitas (`puedeContar`). */
export function measure({ page, device, mode, cause }: Context, local: (s: Sample) => void) {
  function eligible() {
    return puedeContar({ hostname: location.hostname }, navigator, window.top !== window) && !(document as Document & { prerendering?: boolean }).prerendering;
  }
  if (!validContext({ page, device, mode, cause }) || document.visibilityState !== "visible" || !eligible()) return;

  let done = false;
  let lcp: number | undefined, cls: number | undefined, ready: number | undefined, response: number | undefined;
  let start = 0, last = 0, sum = 0;
  const interactions = new Map<number, number>();
  const drain: Array<(keep: boolean) => void> = [];
  function observe(type: string, accept: (entry: Entry) => void) {
    if (typeof PerformanceObserver !== "function" || !PerformanceObserver.supportedEntryTypes?.includes(type)) return false;
    try {
      const observer = new PerformanceObserver(list => list.getEntries().forEach(accept));
      const options = { type, buffered: true, durationThreshold: 16 };
      observer.observe(type === "event" ? options : { type, buffered: true });
      drain.push(keep => {
        if (keep) observer.takeRecords().forEach(accept);
        observer.disconnect();
      });
      return true;
    } catch { return false; }
  }
  observe("largest-contentful-paint", ({ startTime }) => {
    if (valid(startTime)) lcp = startTime;
  });
  observe("event", ({ interactionId: id, duration }) => {
    if (id && Number.isSafeInteger(id) && id > 0 && valid(duration)) {
      interactions.set(id, Math.max(interactions.get(id) ?? 0, duration));
    }
  });
  const tracksShifts = observe("layout-shift", ({ startTime: time, hadRecentInput, value }) => {
    if (hadRecentInput !== false || value === undefined || !valid(value) || !valid(time)) return;
    if (!sum || time - last >= 1000 || time - start >= 5000) {
      start = time;
      sum = 0;
    }
    last = time;
    sum += value;
    cls = Math.max(cls ?? 0, sum);
  });
  if (tracksShifts) cls = 0;

  function finish() {
    if (done) return;
    done = true;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", finish);
    const keep = eligible();
    drain.forEach(stop => stop(keep));
    drain.length = 0;
    const durations = Array.from(interactions.values()).sort((a, b) => b - a);
    interactions.clear();
    if (!keep) return;
    // El contador nativo también incluye interacciones por debajo del umbral de Event Timing.
    const native = (performance as Performance & { interactionCount?: number }).interactionCount;
    const count = native && Number.isSafeInteger(native) ? Math.max(native, durations.length) : durations.length;
    const inp = durations[Math.floor(count / 50)];
    for (const stage of stages) {
      const value = { lcp, inp, cls, ready, response }[stage];
      const sample = clean({ page, device, mode, cause, stage, value });
      if (sample) local(sample);
    }
  }
  function onVisibility() {
    if (document.visibilityState === "hidden") finish();
  }
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", finish);
  return {
    ready() {
      if (!done) ready ??= performance.now();
    },
    touch() {
      const from = performance.now();
      return () => {
        if (!done) response ??= performance.now() - from;
      };
    },
  };
}
