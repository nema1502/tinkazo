// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VENTANA_DE_LLEGADA_MS } from "./recien-llegada";

/** El momento de recién llegada (issue 850): cuándo empieza, cuándo termina, y que cuenta desde que se ve la página. */
describe("recién llegada", () => {
  const cargar = async () => {
    vi.resetModules();
    const m = await import("./recien-llegada");
    m.mirarLaLlegada();
    return m;
  };
  const seVeDesde = (ms: number | null): void => {
    vi.spyOn(performance, "getEntriesByName").mockReturnValue(ms === null ? [] : [{ startTime: performance.now() - ms } as PerformanceEntry]);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: 1_000_000 });
    seVeDesde(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete document.body.dataset.vista;
  });

  it("empieza al abrir la herramienta y dura poco", async () => {
    document.body.dataset.vista = "portada";
    const m = await cargar();
    expect(m.recienLlego()).toBe(false);
    vi.setSystemTime(1_100_000);
    document.body.dataset.vista = "app";
    expect(m.recienLlego()).toBe(true);
    vi.setSystemTime(1_100_000 + VENTANA_DE_LLEGADA_MS + 1);
    expect(m.recienLlego()).toBe(false);
  });

  it("si la página se vio hace rato y esto bajó tarde, ya pasó", async () => {
    document.body.dataset.vista = "app";
    seVeDesde(VENTANA_DE_LLEGADA_MS + 1_000);
    expect((await cargar()).recienLlego()).toBe(false);
    seVeDesde(1_000);
    expect((await cargar()).recienLlego()).toBe(true);
  });

  it("termina con el primer toque, y vuelve a empezar cuando alguien entra", async () => {
    document.body.dataset.vista = "app";
    const m = await cargar();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(m.recienLlego()).toBe(false);
    m.llego();
    expect(m.recienLlego()).toBe(true);
  });
});
