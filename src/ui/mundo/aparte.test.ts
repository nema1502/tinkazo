// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

/** Lo que baja aparte se pide en un rato libre, y nunca con un sorteo en marcha. */
let bajadas = 0;

afterEach(() => vi.useRealTimers());

async function armar(): Promise<{ aparte: typeof import("./aparte"); app: typeof import("../../state")["app"]; marcha: typeof import("../sorteo-en-marcha") }> {
  vi.resetModules();
  vi.useFakeTimers();
  bajadas = 0;
  vi.doMock("./como", () => {
    bajadas++;
    return {};
  });
  const { app } = await import("../../state");
  const marcha = await import("../sorteo-en-marcha");
  return { aparte: await import("./aparte"), app, marcha };
}

describe("lo que baja aparte de la pantalla del mundo", () => {
  it("se pide una sola vez, y no en el mismo toque", async () => {
    const { aparte } = await armar();
    aparte.adelantarComo();
    aparte.adelantarComo();
    expect(bajadas).toBe(0);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.dynamicImportSettled();
    expect(bajadas).toBe(1);
  });

  it("con un sorteo en marcha espera, y se pide cuando terminó", async () => {
    const { aparte, marcha } = await armar();
    const sello = {};
    aparte.adelantarComo();
    marcha.marcarEnMarcha(sello);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.dynamicImportSettled();
    expect(bajadas).toBe(0);
    marcha.soltarLaMarcha(sello);
    aparte.adelantarComo();
    await vi.advanceTimersByTimeAsync(5000);
    await vi.dynamicImportSettled();
    expect(bajadas).toBe(1);
  });
});
