import { afterEach, expect, it, vi } from "vitest";
import { measure, type Sample } from "./tiempos";
import { report } from "./tiempos-informe";

const context = { page: "vivo", device: "celular", mode: "sala", cause: "normal", extra: "#privado" } as const;
const samples: Sample[] = [];
const sink = (s: Sample) => samples.push(s);
afterEach(() => {
  samples.length = 0;
  vi.unstubAllGlobals();
});

function browser() {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible", prerendering: false });
  const win = new EventTarget();
  const nav = { doNotTrack: "0", globalPrivacyControl: false, webdriver: false };
  const pending = new Map<string, unknown[]>();
  class Observer {
    static supportedEntryTypes = ["event", "layout-shift", "largest-contentful-paint"];
    entries: unknown[] = [];
    observe({ type }: PerformanceObserverInit) { pending.set(type!, this.entries); }
    takeRecords() { return this.entries; }
    disconnect() { this.entries.length = 0; }
  }
  vi.stubGlobal("PerformanceObserver", Observer);
  vi.stubGlobal("window", Object.assign(win, { top: win }));
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", nav);
  vi.stubGlobal("location", new URL("https://tinkazo.app/vivo"));
  const close = () => win.dispatchEvent(new Event("pagehide"));
  return { doc, nav, pending, close, win };
}

it("entrega solo categorías y valores, una vez al ocultar, incluyendo entradas pendientes", () => {
  const { pending, close, doc } = browser();
  let now = 90;
  vi.stubGlobal("performance", { now: () => now });
  const marks = measure(context, sink)!;
  marks.ready();
  const visible = marks.touch();
  now = 112;
  visible();
  marks.ready();
  now = 200;
  visible();
  pending.get("largest-contentful-paint")!.push({ startTime: 2 }, { startTime: 80, url: "#privado" });
  pending.get("event")!.push({ interactionId: 0, duration: 500 });
  expect(samples).toEqual([]);
  doc.visibilityState = "hidden";
  doc.dispatchEvent(new Event("visibilitychange"));
  expect(samples).toHaveLength(4);
  close();
  expect(samples).toEqual(expect.arrayContaining(Object.entries({ ready: 90, response: 22, lcp: 80, cls: 0 }).map(
    ([stage, value]) => ({ page: "vivo", device: "celular", mode: "sala", cause: "normal", stage, value }),
  )));
  expect(samples).toHaveLength(4);
});

it("INP agrupa por interacción y descarta una de cada 50, CLS separa ventanas y omite entradas recientes", () => {
  const { pending, close } = browser();
  measure(context, sink);
  const events = pending.get("event")!;
  for (let interactionId = 1; interactionId <= 50; interactionId++) events.push({ interactionId, duration: 24 });
  events.push({ interactionId: 1, duration: 400 }, { interactionId: 1, duration: 300 }, { interactionId: 2, duration: 200 });
  const shifts = pending.get("layout-shift")!;
  for (const startTime of [0, 900, 1800, 2700, 3600, 4500, 5000, 6000]) {
    shifts.push({ startTime, value: 0.125, hadRecentInput: false });
  }
  shifts.push({ startTime: 6010, value: 2, hadRecentInput: true });
  close();
  expect(samples.map(s => s.value).sort((a, b) => a - b)).toEqual([0.75, 200]);
});

it("excluye marcos, precarga, automatización, páginas ocultas y pedidos de privacidad incluso al cerrar", () => {
  const { doc, nav, win, close } = browser();
  for (const [target, key, value] of [
    [nav, "doNotTrack", "1"], [nav, "globalPrivacyControl", true], [nav, "webdriver", true],
    [doc, "prerendering", true], [doc, "visibilityState", "hidden"], [win, "top", null],
  ] as const) {
    const previous = Reflect.get(target, key);
    Reflect.set(target, key, value);
    expect(measure(context, sink)).toBeUndefined();
    Reflect.set(target, key, previous);
  }
  vi.stubGlobal("location", new URL("http://localhost/vivo"));
  expect(measure(context, sink)).toBeUndefined();
  vi.stubGlobal("location", new URL("https://tinkazo.app/vivo"));
  measure(context, sink);
  nav.doNotTrack = "1";
  close();
  expect(samples).toEqual([]);
});

it("no acepta categorías libres ni siquiera al iniciar", () => {
  browser();
  for (const key of ["page", "mode", "cause", "device"]) {
    expect(measure({ ...context, [key]: "#privado" }, sink)).toBeUndefined();
  }
});

it("sin observadores no inventa un cero", () => {
  const { close } = browser();
  vi.stubGlobal("PerformanceObserver", undefined);
  measure(context, sink);
  close();
  expect(samples).toEqual([]);
});

it("combina frecuencias móviles antes del p75 y descarta datos inválidos", () => {
  const row = { ...context, stage: "lcp", value: 100, count: 20 } as const;
  const invalid = ["page", "device", "mode", "cause", "stage", "value", "count"].map(key => ({ ...row, count: 40, [key]: "#privado" }));
  const totals = { visits: 12, errors: 0, extra: "#privado" };
  expect(report("vivo", {}, invalid)).toMatchObject({ visits: null, errors: null, p75: { lcp: null } });
  const result = report("vivo", totals, [
    row, { ...row, value: -1 }, { ...row, value: Infinity }, { ...row, value: NaN },
    { ...row, value: 200, count: 10, mode: "general" }, { ...row, value: 900, count: 10 },
    { ...row, device: "otro", count: 200 }, { ...row, page: "portada", count: 200 }, { ...row, stage: "cls", value: 0, count: 30 },
  ]);
  expect(result).toEqual({ page: "vivo", visits: 12, errors: 0, p75: { lcp: 200, inp: null, cls: 0, ready: null, response: null } });
});

it("con menos de 30 mediciones de celulares no hay número", () => {
  const lcp = (count: number) => report("vivo", {}, [{ ...context, stage: "lcp", value: 100, count }, { ...context, device: "otro", stage: "lcp", value: 100, count: 100 }])?.p75.lcp;
  expect([lcp(29), lcp(30)]).toEqual([null, 100]);
});
