import { describe, expect, it } from "vitest";
import { casillasDeLista, type Casilla } from "./lista-de-nombres";

const dentro = (c: Casilla, z: Casilla): boolean => c.x >= z.x - 1e-6 && c.y >= z.y - 1e-6 && c.x + c.w <= z.x + z.w + 1e-6 && c.y + c.h <= z.y + z.h + 1e-6;
const pisan = (a: Casilla, b: Casilla): boolean => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;

/** Las zonas de la ruleta en un celular parado (debajo de la rueda) y girado (a un costado, o a los dos). */
const CASOS: { zonas: Casilla[]; n: number }[] = [
  ...[2, 8, 12, 14, 24].map((n) => ({ n, zonas: [{ x: 12, y: 490, w: 366, h: 226 }] })),
  ...[2, 8, 12, 14].map((n) => ({ n, zonas: [{ x: 16, y: 86, w: 420, h: 190 }] })),
  ...[15, 18, 24].map((n) => ({ n, zonas: [{ x: 12, y: 86, w: 300, h: 190 }, { x: 532, y: 86, w: 300, h: 190 }] })),
];

describe("la lista de nombres al lado de la figura", () => {
  for (const { zonas, n } of CASOS) {
    it(`${n} nombres en ${zonas.length} ${zonas.length > 1 ? "zonas" : "zona"} de ${zonas[0]!.w} por ${zonas[0]!.h}: todos adentro, ninguno encima de otro`, () => {
      const c = casillasDeLista(n, zonas, 24, 4, 88)!;
      expect(c).toHaveLength(n);
      for (const [i, a] of c.entries()) {
        expect(zonas.some((z) => dentro(a, z)), `casilla ${i}`).toBe(true);
        for (const b of c.slice(i + 1)) expect(pisan(a, b)).toBe(false);
      }
    });
  }
  it("con menos gente hay menos columnas y cada nombre tiene más lugar", () => {
    const z = CASOS[0]!.zonas;
    expect(casillasDeLista(4, z, 24, 4, 88)![0]!.w).toBeGreaterThan(casillasDeLista(14, z, 24, 4, 88)![0]!.w);
  });
  it("si no entran todos no va la lista: nunca falta alguien", () => {
    expect(casillasDeLista(24, [{ x: 0, y: 0, w: 200, h: 100 }], 24, 4, 88)).toBeNull();
    expect(casillasDeLista(3, [{ x: 0, y: 0, w: 60, h: 400 }], 24, 4, 88)).toBeNull();
  });
});
