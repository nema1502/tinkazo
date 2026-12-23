import { describe, expect, it, vi } from "vitest";
import { NOMBRES } from "../../personajes/dibujos";

vi.mock("../../personajes/piezas", async (de) => {
  const real = await de<typeof import("../../personajes/piezas")>();
  return { ...real, leerOtra: vi.fn(real.leerOtra) };
});

import { leerOtra } from "../../personajes/piezas";
import { adelantarLosDibujos } from "./adelanto";

describe("los dibujos de la gente, antes del show", () => {
  it("se leen de a uno, soltando la página entre uno y otro, hasta el último", () => {
    const cola: (() => void)[] = [], TODAS = 2 * Object.values(NOMBRES).join(" ").split(" ").length;
    let vueltas = 0;
    adelantarLosDibujos((f) => cola.push(f));
    // Al llamarla no lee nada: quien arma la pantalla no espera.
    expect(leerOtra).not.toHaveBeenCalled();
    for (let f = cola.shift(); f; f = cola.shift()) {
      const antes = vi.mocked(leerOtra).mock.calls.length;
      f();
      vueltas++;
      expect(vi.mocked(leerOtra).mock.calls.length - antes).toBe(1);
      expect(cola.length).toBeLessThanOrEqual(1);
    }
    expect(vueltas).toBe(TODAS + 1);
    expect(leerOtra()).toBe(false);
  });
});
