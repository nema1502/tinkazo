// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { load, track } = vi.hoisted(() => ({ load: vi.fn(), track: vi.fn() }));
vi.mock("../sonidos/pistas-enganche", () => ({ precargarPista: track }));
vi.mock("../state", () => ({ motorNuevo: () => true, elMotor: () => "3d", juegoQueSeJuega: (game: string) => game, params: new URLSearchParams() }));
vi.mock("../lista-cerrada", () => ({ laListaCerrada: () => null }));
vi.mock("./webgl", () => ({ hasWebGL: () => true }));
vi.mock("./pixi", () => ({ preloadPixi: load }));
vi.mock("./mundo", () => ({ precargarMundo: vi.fn() }));

const { warm, download } = vi.hoisted(() => ({ warm: vi.fn(), download: vi.fn() }));
vi.mock("./pixi/stage", () => ({ warmPixi: warm }));
vi.mock("./pixi/kit/catalogo", () => ({ JUEGOS: [] }));
vi.mock("./pixi/sapo", () => ({ sapoPixi: vi.fn() }));
vi.mock("./pixi/wheel", () => ({ wheelPixi: vi.fn() }));
vi.mock("../sound", () => ({ sonidoDelJuego: vi.fn() }));
vi.mock("./tres/registro", () => ({ tiene3D: () => true, precargar3D: download }));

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
    expect(load.mock.calls).toEqual([["wheel", undefined, expect.any(Function)]]);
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
    expect(load.mock.calls).toEqual([["sapo", undefined, expect.any(Function)]]);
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
    expect(load.mock.calls).toEqual([["sapo", undefined, expect.any(Function)]]);
  });

  it("si piden el mismo juego mientras baja Pixi, el pedido deja de ser especulativo", async () => {
    const { precargarConLista, preloadGame } = await import("./engine");
    precargarConLista("sapo", 8, 1);
    idle();
    document.body.toggleAttribute("data-show", true);
    preloadGame("sapo", 8, 1);
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["sapo", undefined]]);
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("al terminar no retoma el juego que esperaba a Pixi si ya hay otro en reposo", async () => {
    const { precargarConLista } = await import("./engine");
    precargarConLista("sapo", 8, 1);
    idle();
    document.body.toggleAttribute("data-show", true);
    await vi.dynamicImportSettled();
    precargarConLista("wheel", 8, 1);
    idle();
    expect(load).not.toHaveBeenCalled();
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(load.mock.calls).toEqual([["wheel", undefined, expect.any(Function)]]);
  });

  it.each(["retomar", "reemplazar", "pedir ahora"])("si el registro llega durante el show: %s", async (action) => {
    const { precargarConLista, preloadGame } = await import("./engine");
    const pixi = await vi.importActual<typeof import("./pixi")>("./pixi");
    load.mockImplementation(pixi.preloadPixi);
    download.mockClear();
    // Pixi se prepara en paralelo a la importación del registro, antes de recibirlo.
    warm.mockImplementationOnce(() => {
      document.body.toggleAttribute("data-show", true);
      if (action === "pedir ahora") preloadGame("sapo", 8, 1);
      if (action === "reemplazar") {
        precargarConLista("wheel", 8, 1);
        idle();
      }
    });
    precargarConLista("sapo", 8, 1);
    idle();
    await vi.dynamicImportSettled();
    expect(document.body.hasAttribute("data-show")).toBe(true);
    expect(download.mock.calls.map(([game]) => game)).toEqual(action === "pedir ahora" ? ["sapo"] : []);
    document.body.removeAttribute("data-show");
    await vi.dynamicImportSettled();
    expect(download.mock.calls.map(([game]) => game)).toEqual([action === "reemplazar" ? "wheel" : "sapo"]);
    expect(vi.getTimerCount()).toBe(0);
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
