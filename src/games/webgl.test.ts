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
});
