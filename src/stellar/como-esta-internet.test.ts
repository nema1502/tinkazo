import { afterEach, describe, expect, it, vi } from "vitest";
import { LENTO_DESDE_MS, TOPE_DE_LA_PRUEBA_MS, comoEstaInternet, sinSalida } from "./como-esta-internet";

const conectado = (si: boolean): void => void vi.stubGlobal("navigator", { onLine: si });
/** Un sitio que contesta a los `ms`, si no lo cortan antes. */
const contesta = (ms: number) =>
  vi.fn((_: string, o: { signal: AbortSignal }) => new Promise((si, no) => {
    setTimeout(() => si(new Response(null)), ms);
    o.signal.addEventListener("abort", () => no(o.signal.reason));
  }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("si la que falla es la conexión de este aparato", () => {
  it("apagada: no pide nada", async () => {
    conectado(false);
    const pedir = contesta(1);
    vi.stubGlobal("fetch", pedir);
    expect(await comoEstaInternet()).toBe("sin");
    expect(pedir).not.toHaveBeenCalled();
  });

  it("un wifi sin internet figura conectado, y el pedido lo descubre", async () => {
    conectado(true);
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    expect(await comoEstaInternet()).toBe("sin");
  });

  it.each([[50, "bien"], [1_000, "bien"], [LENTO_DESDE_MS, "lento"], [TOPE_DE_LA_PRUEBA_MS - 1, "lento"], [TOPE_DE_LA_PRUEBA_MS * 3, "mudo"]] as const)("si el sitio contesta a los %s ms: %s", async (ms, como) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
    conectado(true);
    vi.stubGlobal("fetch", contesta(ms));
    const dice = comoEstaInternet();
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_PRUEBA_MS + 10);
    expect(await dice).toBe(como);
  });

  it("un wifi que no contesta es lo mismo que no tener internet. Uno que contesta tarde, no", () => {
    expect((["bien", "lento", "mudo", "sin"] as const).map(sinSalida)).toEqual([false, false, true, true]);
  });
});
