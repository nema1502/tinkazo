import { describe, expect, it } from "vitest";
import { guionDe } from "./guion";

describe("el guion del video", () => {
  const g = guionDe([2.1, 6.7, 5]);

  it("los cuadros van uno detrás de otro, sin saltear ni repetir", () => {
    expect([g.cuadros, g.segundos]).toEqual([414, 13.8]);
    const vistos = Array.from({ length: g.cuadros }, (_, i) => g.en(i));
    vistos.forEach((v, i) => expect(Math.round(((g.empieza[v.escena] ?? 0) + v.t) * 30)).toBe(i));
    expect([...new Set(vistos.map((v) => v.escena))]).toEqual([0, 1, 2]);
  });

  it("la pantalla queda cerrada justo entre una escena y la otra", () => {
    const corte = Math.round((g.empieza[1] ?? 0) * 30);
    expect(g.en(corte - 1).cierra).toBe(1);
    expect(g.en(corte - 8).cierra).toBe(0);
    expect(g.en(corte).abre).toBeGreaterThan(0.7);
    expect(g.en(corte + 6).abre).toBe(0);
  });

  it("quien ganó se ve desde su primer cuadro", () => {
    const golpe = Math.round((g.empieza[2] ?? 0) * 30);
    expect(g.en(golpe)).toEqual({ escena: 2, t: 0, cierra: 0, abre: 0 });
    expect(g.en(g.cuadros - 1).cierra).toBe(0);
  });
});
