// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cuandoEsteQuieta } from "./vitrina";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cuandoEsteQuieta: esperar a que la página esté quieta", () => {
  it("con la página cargada, corre cuando se aquieta, y cancelado no corre", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    const uno = vi.fn();
    const otro = vi.fn();
    cuandoEsteQuieta(uno);
    cuandoEsteQuieta(otro)();
    vi.advanceTimersByTime(1500);
    expect(uno).toHaveBeenCalledTimes(1);
    expect(otro).not.toHaveBeenCalled();
  });

  it("si la página ya no existe no mira nada ni lanza: un reloj de la vitrina puede llegar después", () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", undefined);
    const f = vi.fn();
    expect(() => cuandoEsteQuieta(f)()).not.toThrow();
    vi.advanceTimersByTime(5000);
    expect(f).not.toHaveBeenCalled();
  });
});
