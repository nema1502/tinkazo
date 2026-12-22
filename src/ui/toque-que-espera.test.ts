import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Un toque de Sellar que espera para seguir solo (#626): se anota con su tope, se suelta solo si nadie lo cierra, y quien lo mira
 * se entera de cada cambio.
 */

let T: typeof import("./toque-que-espera");
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  T = await import("./toque-que-espera");
});
afterEach(() => vi.useRealTimers());

describe("el toque de Sellar que espera", () => {
  it("avisa cuando empieza y cuando termina, una vez cada uno", () => {
    const vistos: boolean[] = [];
    const dejar = T.alCambiarLaEsperaDelToque(() => vistos.push(T.hayToqueQueEspera()));
    expect(T.hayToqueQueEspera()).toBe(false);
    T.marcarToqueQueEspera(Date.now() + 5_000);
    expect(T.hayToqueQueEspera()).toBe(true);
    // Otra espera del mismo toque lo alarga, sin avisar de nuevo.
    T.marcarToqueQueEspera(Date.now() + 9_000);
    T.marcarToqueQueEspera(null);
    T.marcarToqueQueEspera(null);
    expect(vistos).toEqual([true, false]);
    dejar();
    T.marcarToqueQueEspera(Date.now() + 5_000);
    expect(vistos).toHaveLength(2);
    T.marcarToqueQueEspera(null);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pasado su último tope se suelta solo y lo avisa", () => {
    const vistos: boolean[] = [];
    T.alCambiarLaEsperaDelToque(() => vistos.push(T.hayToqueQueEspera()));
    T.marcarToqueQueEspera(Date.now() + 5_000);
    vi.advanceTimersByTime(3_000);
    T.marcarToqueQueEspera(Date.now() + 5_000);
    vi.advanceTimersByTime(4_000);
    expect(T.hayToqueQueEspera()).toBe(true);
    vi.advanceTimersByTime(1_010);
    expect(T.hayToqueQueEspera()).toBe(false);
    expect(vistos).toEqual([true, false]);
  });
});
