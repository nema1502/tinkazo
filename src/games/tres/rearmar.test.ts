import { afterEach, describe, expect, it, vi } from "vitest";
import { rearmarUnaVez, type Rearmable } from "./rearmar";

/** Quien dibuja, de mentira: anota lo que le piden, en orden. */
function dibujo(o: Partial<Rearmable> = {}): { pasos: string[]; perdida: ReturnType<typeof rearmarUnaVez> } {
  const pasos: string[] = [];
  const perdida = rearmarUnaVez({
    cerrado: () => false,
    soltar: () => void pasos.push("soltar"),
    armar: (nivel) => pasos.push(`armar ${nivel}`) > 0,
    sinRemedio: () => void pasos.push("mundo"),
    ...o,
  });
  return { pasos, perdida };
}

afterEach(() => vi.restoreAllMocks());

describe("rearmarUnaVez: si el 3D pierde su contexto y no vuelve", () => {
  it("la primera vez arma otra vista, sabiendo en qué calidad iba, y la segunda sigue el mundo sin WebGL", async () => {
    const { pasos, perdida } = dibujo();
    perdida("contexto", "alta");
    // Todavía dentro del cuadro: no se toca nada.
    expect(pasos).toEqual([]);
    await Promise.resolve();
    expect(pasos).toEqual(["soltar", "armar alta"]);
    perdida("contexto", "media");
    await Promise.resolve();
    expect(pasos).toEqual(["soltar", "armar alta", "soltar", "mundo"]);
  });

  it("si no vuelve a arrancar, o falla al armarse o al soltarse, el show sigue en el mundo", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const falla = (): never => {
      throw new Error("sin memoria");
    };
    for (const o of [{ armar: () => false }, { armar: falla }, { armar: falla, soltar: falla }]) {
      const { pasos, perdida } = dibujo(o);
      perdida("contexto");
      await Promise.resolve();
      expect(pasos.filter((p) => p === "mundo")).toHaveLength(1);
    }
  });

  it("con el estadio cerrado, nada", async () => {
    const { pasos, perdida } = dibujo({ cerrado: () => true });
    perdida("contexto", "alta");
    await Promise.resolve();
    expect(pasos).toEqual([]);
  });
});
