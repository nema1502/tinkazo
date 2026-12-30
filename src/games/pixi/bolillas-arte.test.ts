import { describe, expect, it } from "vitest";
import { coloresCanica, dibujarCanica, pintaDe, vidrioDePersona, type Pincel } from "./bolillas-arte";
import { planDePrueba } from "./bolillas-de-prueba";

/** Los colores de cada bolilla: la de alguien es siempre la misma, y ninguna es dorada. */
describe("los doce vidrios", () => {
  const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

  it("son todos distintos y ninguno es dorado, que es de quien gana", () => {
    const bases = Array.from({ length: 12 }, (_, i) => coloresCanica(i).base);
    expect(new Set(bases).size).toBe(12);
    for (const c of bases) {
      const [r, g, b] = rgb(c), [x, y, z] = rgb(0xffc629);
      expect(Math.hypot(r - x, g - y, b - z), c.toString(16)).toBeGreaterThan(60);
    }
  });

  it("quienes tiran de a uno llevan cada uno el suyo, con cualquier cantidad, y todos tienen color", () => {
    for (const n of [2, 8, 12, 30, 200]) {
      const d = planDePrueba(n).datos, pinta = pintaDe(d);
      expect(new Set(d.finalistas.map((i) => vidrioDePersona(d, i))).size).toBe(d.finalistas.length);
      for (let i = 0; i < n; i++) expect(pinta(i)).toBe(`#${coloresCanica(vidrioDePersona(d, i)).base.toString(16).padStart(6, "0")}`);
    }
  });

  it("el dibujo plano está centrado y no se sale de su radio: dos que se tocan no se enciman", () => {
    const hechos: { x: number; y: number; r: number; w?: number }[] = [], pincel: Pincel = {
      circle: (x, y, r) => void hechos.push({ x, y, r }), fill: () => undefined, stroke: (o) => void Object.assign(hechos.at(-1) as object, { w: (o as { width: number }).width }),
    };
    dibujarCanica(pincel, 40, coloresCanica(3), 0);
    expect(hechos[0]).toMatchObject({ x: 0, y: 0, r: 40 });
    for (const c of hechos) expect(Math.hypot(c.x, c.y) + c.r + (c.w ?? 0) / 2).toBeLessThanOrEqual(40 + 1e-6);
  });
});
