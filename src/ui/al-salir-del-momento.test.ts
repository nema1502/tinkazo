import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alSalirDelMomento } from "./al-salir-del-momento";

describe("lo que quedó para después del momento del sorteo", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("se hace una sola vez, recién cuando el momento terminó, y nunca dentro", () => {
    let enElMomento = true;
    const hechas: boolean[] = [];
    alSalirDelMomento(() => enElMomento, () => hechas.push(enElMomento), 5000);
    vi.advanceTimersByTime(15_000);
    expect(hechas).toEqual([]);
    enElMomento = false;
    vi.advanceTimersByTime(5000);
    expect(hechas).toEqual([false]);
    vi.advanceTimersByTime(60_000);
    expect(hechas).toEqual([false]);
  });

  it("si el momento no termina, deja de mirar al llegar al tope de vueltas", () => {
    const hacer = vi.fn();
    const enElMomento = vi.fn(() => true);
    alSalirDelMomento(enElMomento, hacer, 1000, 3);
    vi.advanceTimersByTime(10_000);
    expect(enElMomento).toHaveBeenCalledTimes(3);
    expect(hacer).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancelado, no hace nada ni deja relojes", () => {
    const hacer = vi.fn();
    const cancelar = alSalirDelMomento(() => false, hacer, 1000);
    cancelar();
    vi.advanceTimersByTime(5000);
    expect(hacer).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
