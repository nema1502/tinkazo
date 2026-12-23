import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El navegador que da estos contextos, y los que se le pidieron. */
function navegador(da: readonly string[]): string[] {
  const pedidos: string[] = [];
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: (cual: string) => {
        pedidos.push(cual);
        return da.includes(cual) ? { getExtension: () => null } : null;
      },
    }),
  });
  return pedidos;
}

describe("hasWebGL: lo que three.js necesita", () => {
  beforeEach(() => void vi.resetModules());
  afterEach(() => void vi.unstubAllGlobals());

  it("con WebGL 2, sí; con solo el primero, no: three.js no arranca ahí y no hay que bajarlo", async () => {
    navegador(["webgl2", "webgl"]);
    expect((await import("./webgl")).hasWebGL()).toBe(true);
    vi.resetModules();
    navegador(["webgl"]);
    expect((await import("./webgl")).hasWebGL()).toBe(false);
  });

  it("se pregunta una sola vez, y un navegador que falla cuenta como que no", async () => {
    const pedidos = navegador(["webgl2"]);
    const m = await import("./webgl");
    expect([m.hasWebGL(), m.hasWebGL()]).toEqual([true, true]);
    expect(pedidos).toHaveLength(1);
    vi.resetModules();
    vi.stubGlobal("document", undefined);
    expect((await import("./webgl")).hasWebGL()).toBe(false);
  });

  it("un no de un momento no deja la noche sin 3D: se vuelve a probar, una vez por segundo como mucho, y el sí queda", async () => {
    vi.useFakeTimers();
    try {
      const da: string[] = [], pedidos = navegador(da), { hasWebGL } = await import("./webgl");
      expect([hasWebGL(), hasWebGL(), hasWebGL()]).toEqual([false, false, false]);
      expect(pedidos).toHaveLength(1);
      vi.advanceTimersByTime(1_000);
      expect(hasWebGL()).toBe(false);
      expect(pedidos).toHaveLength(2);
      da.push("webgl2");
      expect(hasWebGL()).toBe(false);
      vi.advanceTimersByTime(1_000);
      expect([hasWebGL(), hasWebGL()]).toEqual([true, true]);
      expect(pedidos).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("donde no hay, deja de probar solo, y justo antes del show se pregunta igual", async () => {
    vi.useFakeTimers();
    try {
      const da: string[] = [], pedidos = navegador(da), { hasWebGL } = await import("./webgl");
      for (let k = 0; k < 100; k++) {
        hasWebGL();
        vi.advanceTimersByTime(1_000);
      }
      expect(pedidos).toHaveLength(30);
      expect(hasWebGL(true)).toBe(false);
      da.push("webgl2");
      expect(hasWebGL(true)).toBe(true);
      expect([hasWebGL(), hasWebGL(true)]).toEqual([true, true]);
      expect(pedidos).toHaveLength(32);
    } finally {
      vi.useRealTimers();
    }
  });
});
