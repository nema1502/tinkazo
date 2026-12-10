import { afterEach, describe, expect, it, vi } from "vitest";
import { senalConPlazo } from "./senal-con-plazo";

/**
 * La señal de corte que reemplaza a `AbortSignal.timeout` en la herramienta de quien organiza: se corta sola a los `ms`
 * con un `TimeoutError`, sin usar el método que los Safari anteriores al 16 no traen. Sin red de verdad: solo el reloj.
 */

afterEach(() => {
  vi.useRealTimers();
});

describe("senalConPlazo", () => {
  it("devuelve una señal que se corta sola al cumplirse el plazo, con un TimeoutError", () => {
    vi.useFakeTimers();
    const senal = senalConPlazo(5_000);
    expect(senal).toBeInstanceOf(AbortSignal);
    expect(senal.aborted).toBe(false);
    vi.advanceTimersByTime(4_999);
    expect(senal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(senal.aborted).toBe(true);
    expect(senal.reason).toBeInstanceOf(DOMException);
    expect((senal.reason as DOMException).name).toBe("TimeoutError");
    expect((senal.reason as DOMException).message).toBe("The operation timed out.");
    // El temporizador ya corrió: no queda ninguno colgado.
    expect(vi.getTimerCount()).toBe(0);
  });

  it("con el plazo en cero se corta enseguida", () => {
    vi.useFakeTimers();
    const senal = senalConPlazo(0);
    vi.advanceTimersByTime(0);
    expect(senal.aborted).toBe(true);
    expect((senal.reason as DOMException).name).toBe("TimeoutError");
  });

  it("suelta el temporizador con unref cuando existe, para no retener el proceso", () => {
    const unref = vi.fn();
    const falso = vi.spyOn(globalThis, "setTimeout").mockImplementation((() => ({ unref })) as unknown as typeof setTimeout);
    try {
      senalConPlazo(12_000);
      expect(falso).toHaveBeenCalledWith(expect.any(Function), 12_000);
      expect(unref).toHaveBeenCalledTimes(1);
    } finally {
      falso.mockRestore();
    }
  });

  it("no falla si el temporizador no trae unref, como en el navegador", () => {
    const falso = vi.spyOn(globalThis, "setTimeout").mockImplementation((() => 7) as unknown as typeof setTimeout);
    try {
      expect(senalConPlazo(1_000).aborted).toBe(false);
    } finally {
      falso.mockRestore();
    }
  });
});
