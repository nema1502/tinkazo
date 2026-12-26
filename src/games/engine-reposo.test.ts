// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { load, track } = vi.hoisted(() => ({ load: vi.fn(), track: vi.fn() }));
vi.mock("../sonidos/pistas-enganche", () => ({ precargarPista: track }));
vi.mock("../state", () => ({ motorNuevo: () => true, juegoQueSeJuega: (game: string) => game, params: new URLSearchParams() }));
vi.mock("../lista-cerrada", () => ({ laListaCerrada: () => null }));
vi.mock("./webgl", () => ({ hasWebGL: () => true }));
vi.mock("./pixi", () => ({ preloadPixi: load }));
vi.mock("./mundo", () => ({ precargarMundo: vi.fn() }));

let idle: () => void;
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  load.mockReset().mockResolvedValue(undefined);
  track.mockClear();
  vi.stubGlobal("requestIdleCallback", (cb: () => void) => { idle = cb; });
});
afterEach(() => {
  document.body.removeAttribute("data-show");
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("la precarga en reposo no compite con el show", () => {
  it("si empezó antes del turno libre, guarda solo el último juego para después", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("sapo", 8, 1);
    document.body.toggleAttribute("data-show", true);
    idle();
    await vi.dynamicImportSettled();
    expect(load).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    precargarConLista("wheel", 8, 1);
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["wheel", undefined]]);
  });

  it("sin turno libre, espera al cierre del estadio también en el celular que mira", async () => {
    vi.stubGlobal("requestIdleCallback", undefined);
    const { precargarConLista } = await import("./engine");
    const stadium = document.createElement("div");
    stadium.id = "stadium";
    document.body.append(stadium);
    stadium.style.display = "block";
    precargarConLista("sapo", 8, 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(load).not.toHaveBeenCalled();
    stadium.style.display = "none";
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["sapo", undefined]]);
  });

  it("un pedido explícito del próximo juego se atiende al momento y reemplaza al pendiente", async () => {
    const { precargarConLista, preloadGame } = await import("./engine");
    precargarConLista("sapo", 8, 1);
    document.body.toggleAttribute("data-show", true);
    idle();
    await vi.dynamicImportSettled();
    preloadGame("wheel", 8, 1);
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["wheel", undefined]]);
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("si el motor llegó tarde, no arranca la bajada del juego en medio del show", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("sapo", 8, 1);
    idle();
    document.body.toggleAttribute("data-show", true);
    await vi.dynamicImportSettled();
    expect(load).not.toHaveBeenCalled();
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["sapo", undefined]]);
  });

  it.each(["plazo", "online"])("aplaza el reintento por %s sin perderlo ni repetirlo", async (event) => {
    const { preloadGame } = await import("./engine");
    load.mockRejectedValueOnce(new Error("sin conexión"));
    preloadGame("sapo", 8, 1);
    await vi.dynamicImportSettled();
    document.body.toggleAttribute("data-show", true);
    if (event === "online") window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(1);
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30000);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
