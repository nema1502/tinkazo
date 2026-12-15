import { describe, expect, it } from "vitest";
import { adornosDelAro, estrella } from "./navidad";

describe("corona de la ruleta", () => {
  it("deja libres los gajos, incluso con el ganador adelantado", () => {
    const piezas = adornosDelAro();
    expect(piezas.filter(p => p.tipo === "estrella")).toHaveLength(5);
    expect(piezas.filter(p => p.tipo === "rama")).toHaveLength(20);
    for (const p of piezas) {
      const radio = Math.hypot(p.x, p.y);
      expect(radio - p.radio).toBeGreaterThan(0.86 * 1.025);
      expect(radio + p.radio).toBeLessThanOrEqual(1);
    }
  });

  it("la estrella central tiene cinco puntas y cabe en el cubo", () => {
    const puntos = estrella(0.16);
    expect(puntos).toHaveLength(10);
    expect(puntos.filter(([x, y]) => Math.hypot(x, y) > 0.15)).toHaveLength(5);
    expect(puntos.every(([x, y]) => Math.hypot(x, y) < 0.2)).toBe(true);
  });
});
