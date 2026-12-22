import { afterEach, describe, expect, it, vi } from "vitest";

describe("cuánto aguanta una espera de las pruebas (esperas-de-las-pruebas.ts)", () => {
  afterEach(() => void vi.useRealTimers());

  it("sin tiempo propio pasa del segundo de Vitest: con la máquina ocupada, lo que se espera llega tarde", async () => {
    let llego = false;
    setTimeout(() => (llego = true), 1_300);
    await vi.waitFor(() => expect(llego).toBe(true), { interval: 20 });
  });

  it("con su tiempo, se rinde cuando dice", async () => {
    const desde = performance.now();
    await expect(vi.waitFor(() => expect(1).toBe(2), 50)).rejects.toThrow();
    await expect(vi.waitFor(() => expect(1).toBe(2), { timeout: 50 })).rejects.toThrow();
    expect(performance.now() - desde).toBeLessThan(4_000);
  });

  it("con el reloj de mentira no da por bueno lo que llega varios segundos después", async () => {
    vi.useFakeTimers();
    let llego = false;
    setTimeout(() => (llego = true), 3_000);
    await expect(vi.waitFor(() => expect(llego).toBe(true))).rejects.toThrow();
  });
});
