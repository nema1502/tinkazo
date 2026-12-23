import { afterEach, describe, expect, it, vi } from "vitest";
import { traer } from "./sonido";

const ctx = { decodeAudioData: async () => "el sonido" as unknown as AudioBuffer };
afterEach(() => vi.unstubAllGlobals());
/** Un servidor que no contesta nunca, salvo que se lo corte. */
const callado = (_: string, o?: RequestInit): Promise<Response> => new Promise((_ok, mal) => o?.signal?.addEventListener("abort", () => mal(o.signal?.reason)));
const contesta = (ok: boolean): Response => ({ ok, arrayBuffer: async () => new ArrayBuffer(1) }) as Response;

describe("los sonidos que se bajan", () => {
  it("si uno no llega, el video sale sin él en vez de esperarlo para siempre", async () => {
    vi.stubGlobal("fetch", vi.fn(callado));
    expect(await traer(ctx, "comun/impacto", undefined, 20)).toBeNull();
    // Venció: no se vuelve a pedir.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("si falla una vez se pide de nuevo, y dos veces alcanzan", async () => {
    const pide = vi.fn().mockRejectedValueOnce(new TypeError("sin red")).mockResolvedValue(contesta(true));
    vi.stubGlobal("fetch", pide);
    expect(await traer(ctx, "comun/impacto")).toBe("el sonido");
    expect(pide).toHaveBeenCalledTimes(2);
    pide.mockReset().mockResolvedValue(contesta(false));
    expect(await traer(ctx, "comun/impacto")).toBeNull();
    expect(pide).toHaveBeenCalledTimes(2);
  });

  it("si se deja el video, se corta ahí", async () => {
    vi.stubGlobal("fetch", vi.fn(callado));
    const quien = new AbortController(), espera = traer(ctx, "comun/impacto", quien.signal, 60_000);
    quien.abort();
    expect(await espera).toBeNull();
    vi.stubGlobal("fetch", vi.fn(callado));
    expect(await traer(ctx, "comun/impacto", quien.signal, 60_000)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
