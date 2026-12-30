// @vitest-environment node
import { describe, expect, it } from "vitest";
import { anchoDeCasilla, cuantasEntran, hojasDe, repartoDe } from "./bolillas-grilla";
import { planDePrueba } from "./bolillas-de-prueba";

/** Los nombres que van en el cielo: los del grupo que tira, y en una pantalla parada, los doce al empezar. */
describe("las hojas", () => {
  it("con doce o menos en una pantalla ancha no hay: el nombre va con cada quien. En una parada, los doce al empezar", () => {
    for (const n of [2, 8, 12]) expect(hojasDe(planDePrueba(n).datos, 99, false)).toEqual([]);
    const d = planDePrueba(12).datos, [hoja, ...mas] = hojasDe(d, 99, true);
    expect(mas).toEqual([]);
    expect(hoja?.gente).toEqual(Array.from({ length: 12 }, (_, i) => i));
    // Se leen dos segundos y medio de verdad, y nunca se sabe de ahí quién sigue.
    expect((hoja?.hasta ?? 0) / d.E).toBeGreaterThan(2.5);
    expect(hoja?.sabe).toBe(Infinity);
  });

  it("con más de doce, cada grupo tiene los suyos desde antes de tirar hasta después de saberse quiénes siguen, y nadie falta. Si no entran en una hoja, al saberse queda una con quienes siguen", () => {
    for (const n of [13, 30, 60, 200]) for (const caben of [6, 24, 99]) for (const apurado of [false, true]) {
      const d = planDePrueba(n, 1, 2, apurado).datos, hojas = hojasDe(d, caben, false), caso = `${n} personas, ${caben} lugares`;
      const antes = hojas.filter((h) => !d.tandas.some((y) => h.desde === y.t)), despues = hojas.filter((h) => !antes.includes(h));
      expect(antes.flatMap((h) => h.gente).sort((a, b) => a - b), caso).toEqual(Array.from({ length: n }, (_, i) => i));
      for (const h of antes) if (h.sabe === Infinity) expect(d.tandas.some((y) => h.hasta <= y.t + 1e-6), caso).toBe(true);
      for (const h of despues) for (const i of h.gente) expect(d.finalistas, caso).toContain(i);
      hojas.forEach((h, i) => {
        expect(h.gente.length, caso).toBeLessThanOrEqual(caben);
        expect(h.gente, caso).toEqual([...h.gente].sort((a, b) => a - b));
        expect(h.hasta, caso).toBeGreaterThan(h.desde);
        if (i) expect(h.desde, caso).toBeCloseTo(hojas[i - 1]?.hasta ?? 0, 6);
      });
      if (caben === 99) d.tandas.forEach((y, k) => {
        expect(hojas[k]?.gente, caso).toEqual([...y.gente].sort((a, b) => a - b));
        expect(hojas[k]?.sabe, caso).toBe(y.t);
        expect(hojas[k]?.desde, caso).toBeLessThan(y.tTira);
        expect(hojas[k]?.hasta, caso).toBeGreaterThan(y.t);
      });
    }
  });
});

describe("las casillas", () => {
  it("el reparto deja los nombres lo más grandes que entran, y en una pantalla ancha, en pocas filas", () => {
    const r = repartoDe(20, 1000, 150, 120, 36, 1.2);
    expect(r.cols * r.filas).toBeGreaterThanOrEqual(20);
    expect(r.cols).toBeGreaterThan(r.filas);
    expect(cuantasEntran(1000, 150, 120, 36, 1)).toBe(32);
    expect(r.s * 120 * r.cols).toBeLessThanOrEqual(1000 + 1e-6);
  });

  it("un solo nombre larguísimo no achica a los demás", () => {
    expect(anchoDeCasilla([...Array.from({ length: 19 }, () => 80), 400])).toBe(80);
    expect(anchoDeCasilla([])).toBe(1);
  });
});
