import { describe, expect, it } from "vitest";
import { renglonDeLaFicha, type FichaPuesta } from "./sapo-fichas";

const ALTO = 60;
const en = (x: number, y: number, ancho = 200): FichaPuesta => ({ x0: x, x1: x + ancho, y });

describe("la ficha de cada coronada va arriba de su ranita", () => {
  it("con lugar queda donde está, y si la de al lado la pisa sube un renglón justo", () => {
    expect(renglonDeLaFicha(en(0, 300), [], ALTO)).toBe(300);
    expect(renglonDeLaFicha(en(0, 300), [en(250, 300)], ALTO)).toBe(300);
    expect(renglonDeLaFicha(en(0, 300), [en(100, 300)], ALTO)).toBe(240);
    expect(renglonDeLaFicha(en(0, 300), [en(100, 290)], ALTO)).toBe(230);
  });

  it("nunca se va a dos renglones de la suya: antes que nombrar a alguien del público, no va", () => {
    expect(renglonDeLaFicha(en(0, 300), [en(100, 300), en(100, 240)], ALTO)).toBeNull();
    expect(renglonDeLaFicha(en(0, 300), [en(100, 270)], ALTO)).toBeNull();
  });

  it("doce coronadas en ronda: la del primer lugar no se mueve, ninguna pisa a otra y todas quedan al lado de su ranita", () => {
    // Las cabezas de las doce, como se ven en una compu, y las tres primeras con su nombre.
    const cabezas = Array.from({ length: 12 }, (_, s) => ({ x: 683 + 260 * Math.cos((s / 12) * 6.283), y: 420 + 150 * Math.sin((s / 12) * 6.283) }));
    for (let primera = 0; primera < 12; primera++) {
      const puestas: FichaPuesta[] = [];
      for (let lugar = 0; lugar < 12; lugar++) {
        const c = cabezas[(primera + lugar * 5) % 12] as { x: number; y: number }, ancho = lugar < 3 ? 290 : 64;
        const f = en(c.x - ancho / 2, c.y, ancho), y = renglonDeLaFicha(f, puestas, ALTO);
        if (lugar === 0) expect(y).toBe(c.y);
        if (y === null) continue;
        expect(c.y - y).toBeLessThanOrEqual(ALTO * 1.2);
        for (const p of puestas) expect(f.x0 < p.x1 && f.x1 > p.x0 && Math.abs(p.y - y) < ALTO - 1e-6).toBe(false);
        puestas.push({ ...f, y });
      }
      expect(puestas.length).toBeGreaterThan(6);
    }
  });
});
