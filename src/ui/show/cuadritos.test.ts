// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuantoTapa, pasarEnCuadritos } from "./cuadritos";

afterEach(() => vi.restoreAllMocks());

describe("los cuadritos", () => {
  it("cerrado tapa todo y abierto no tapa nada, sin volver atrás", () => {
    for (const lejos of [0, 0.3, 0.7, 1]) {
      expect(cuantoTapa(0, lejos, false)).toBeLessThan(0.001);
      expect(cuantoTapa(1, lejos, false)).toBe(1);
      expect(cuantoTapa(0, lejos, true)).toBe(1);
      expect(cuantoTapa(1, lejos, true)).toBeLessThan(0.001);
      for (let p = 0.05; p <= 1; p += 0.05) {
        expect(cuantoTapa(p, lejos, false)).toBeGreaterThanOrEqual(cuantoTapa(p - 0.05, lejos, false));
        expect(cuantoTapa(p, lejos, true)).toBeLessThanOrEqual(cuantoTapa(p - 0.05, lejos, true));
      }
    }
  });

  it("lo que cambia, cambia una sola vez, también si la pantalla no puede dibujar o llega otro encima", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const solo = vi.fn();
    await pasarEnCuadritos(solo);
    expect(solo).toHaveBeenCalledTimes(1);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({ clearRect: () => undefined, fillRect: () => undefined } as never);
    const uno = vi.fn(), dos = vi.fn(), primero = pasarEnCuadritos(uno), segundo = pasarEnCuadritos(dos);
    await primero;
    expect(uno).toHaveBeenCalledTimes(1);
    await segundo;
    expect(dos).toHaveBeenCalledTimes(1);
    expect(uno).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".sg-cuadritos")).toBeNull();
  });
});
