import { describe, expect, it } from "vitest";
import type { Game } from "../../state";
import { lugarDeVineta, rinconDeLasFotos, type Caja, type LugarDeVineta } from "./lugar";

/** Dónde va la viñeta y cuánto mide, en los ocho juegos: en pantallas anchas, en celulares y en tabletas y proyectores parados. */
const PANTALLAS = [[1920, 1080], [1366, 768], [844, 390], [390, 844], [360, 640], [768, 1024], [1080, 1920]] as const;
const JUEGOS: readonly Game[] = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"];
const medidas = (w: number, h: number) => ({ w, h, retrato: w < h, top: w <= 520 ? 100 : 0.075 * h + 20, piso: h - (w <= 520 ? 118 : w < h ? 106 : 0.13 * h), letra: w < h ? 16 : Math.max(14, 0.026 * h) });
const choca = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && a.x1 > b.x0 + 0.5 && a.y0 < b.y1 - 0.5 && a.y1 > b.y0 + 0.5;

/** Lo que ocupa cada juego: su gente con los nombres, y dónde pasa el hecho. En fracciones de la pantalla, medido en sus escenas. */
function ocupa(juego: Game, n: number, m: ReturnType<typeof medidas>): { gente: Caja[]; hecho: Caja | null } {
  const { w, h, retrato, top, piso } = m, en = (x0: number, x1: number, y0: number, y1: number): Caja => ({ x0: x0 * w, x1: x1 * w, y0: top + y0 * (piso - top), y1: top + y1 * (piso - top) });
  if (retrato) return { gente: [en(0.02, 0.98, 0.3, 0.98)], hecho: null };
  const ancho = n > 12 ? 0.04 : 0;
  switch (juego) {
    case "race": return { gente: [en(0, 0.66, 0.25, 1)], hecho: null };
    case "sapo": return { gente: [en(0.3, 0.62, 0.45, 1)], hecho: en(0.64, 0.97, 0.35, 1) };
    case "toborochi": return { gente: [en(0.3 - ancho, 0.7 + ancho, 0.1, 1)], hecho: null };
    case "pinata": return { gente: [en(0, 1, 0.62, 1)], hecho: en(0.4, 0.62, 0.05, 0.6) };
    case "trompo": return { gente: [en(0.29, 0.71, 0.2, 1)], hecho: null };
    case "guajojo": return { gente: [en(0.32, 1, 0.45, 1)], hecho: null };
    case "bolillas": return { gente: [en(0.33, 0.95, 0.2, 1)], hecho: en(0.5, 0.7, 0.4, 0.8) };
    default: return { gente: [en(0.3, 0.7, 0.1, 1)], hecho: null };
  }
}
function pedir(juego: Game, n: number, w: number, h: number, mas: { gente?: Caja[] } = {}): { l: LugarDeVineta | null; duras: Caja[]; m: ReturnType<typeof medidas> } {
  const m = medidas(w, h), { gente, hecho } = { ...ocupa(juego, n, m), ...mas }, alto = m.retrato ? 40 : 0.05 * h;
  const contador: Caja = { x0: 0.02 * w, x1: m.retrato ? 0.98 * w : 0.3 * w, y0: m.top, y1: m.top + alto }, fila: Caja = m.retrato ? { x0: 0.02 * w, x1: 0.98 * w, y0: m.top + alto, y1: m.top + 2 * alto } : { x0: 0.34 * w, x1: 0.6 * w, y0: m.top, y1: m.top + alto };
  return { l: lugarDeVineta({ juego, ...m, gente, hecho, contador: [contador], fila }), duras: [...gente, ...(hecho ? [hecho] : []), contador, fila, rinconDeLasFotos(w, h, m.retrato, m.top)], m };
}

describe("el lugar de la viñeta", () => {
  for (const [w, h] of PANTALLAS) for (const juego of JUEGOS) it(`${juego} en ${w} por ${h}: entra entera y no pisa a quien sigue, el hecho, el contador, la fila ni las fotos`, () => {
    for (const n of [8, 12, 18]) {
      const { l, duras, m } = pedir(juego, n, w, h);
      // En un celular parado va siempre en el lugar del relator.
      if (!l) expect.fail(`${n} personas: no entra en ningún lado`);
      expect(l.caja.x0).toBeGreaterThanOrEqual(-0.5);
      expect(l.caja.x1).toBeLessThanOrEqual(w + 0.5);
      expect(l.caja.y0).toBeGreaterThanOrEqual(m.top - 0.5);
      expect(l.caja.y1).toBeLessThanOrEqual(h + 0.5);
      expect(duras.filter((c) => choca(l.caja, c))).toEqual([]);
      // Los tamaños de la regla: la cara nunca chica, y todo junto nunca más de lo que le toca.
      expect(l.cara).toBeGreaterThanOrEqual(m.retrato ? 64 : 0.12 * h - 1e-6);
      expect(l.nombre.letra).toBeGreaterThanOrEqual(m.letra);
      if (m.retrato && w <= 520) expect(l.forma).toBe("acostada");
      else if (m.retrato) expect(l.cara).toBeGreaterThanOrEqual(0.6 * Math.min(0.18 * w, 0.1 * h));
      else {
        expect(l.caja.x1 - l.caja.x0).toBeLessThanOrEqual(0.26 * w + 1);
        expect(l.caja.y1 - l.caja.y0).toBeLessThanOrEqual(0.37 * h);
      }
      // El marco, el globo y la placa, todos adentro de su caja.
      for (const [x, y] of [[l.x - l.w / 2, l.y - l.h / 2], [l.x + l.w / 2, l.y + l.h / 2], [l.globo.x + l.globo.r, l.globo.y + l.globo.r], [l.nombre.x - l.nombre.ancho / 2, l.nombre.y], [l.nombre.x + l.nombre.ancho / 2, l.nombre.y]] as const) {
        expect(x).toBeGreaterThanOrEqual(l.caja.x0 - 1);
        expect(x).toBeLessThanOrEqual(l.caja.x1 + 1);
        expect(y).toBeGreaterThanOrEqual(l.caja.y0 - 1);
        expect(y).toBeLessThanOrEqual(l.caja.y1 + 1);
      }
    }
  });
  it("cada juego en su lugar preferido si está libre, y siempre el mismo", () => {
    const lado = (juego: Game): string => { const l = pedir(juego, 12, 1920, 1080, { gente: [] }).l as LugarDeVineta; return `${l.x < 960 ? "izquierda" : "derecha"} ${l.y > 600 ? "abajo" : l.y < 380 ? "arriba" : "medio"}`; };
    expect(["race", "guajojo", "toborochi", "trompo", "bolillas"].map((j) => lado(j as Game))).toEqual(["derecha medio", "izquierda medio", "derecha abajo", "izquierda abajo", "izquierda medio"]);
    expect(pedir("sapo", 12, 1366, 768).l).toEqual(pedir("sapo", 12, 1366, 768).l);
  });
  it("si el preferido está ocupado va a otro, y si no hay ninguno, en esa pantalla no hay viñeta", () => {
    const w = 1920, h = 1080, derecha: Caja = { x0: 0.6 * w, x1: w, y0: 0, y1: h };
    expect((pedir("race", 12, w, h, { gente: [derecha] }).l as LugarDeVineta).x).toBeLessThan(w / 2);
    expect(pedir("race", 12, w, h, { gente: [{ x0: 0, x1: w, y0: 0, y1: h }] }).l).toBeNull();
  });
  it("si no entra en ninguno de sus lugares, va contra un costado a la altura que quede libre", () => {
    const w = 1920, h = 1080, medio: Caja = { x0: 0.2 * w, x1: 0.78 * w, y0: 0, y1: h }, abajo: Caja = { x0: 0, x1: w, y0: 0.62 * h, y1: h }, l = pedir("toborochi", 12, w, h, { gente: [medio, abajo] }).l;
    expect(l?.x).toBeGreaterThan(w / 2);
    expect(l?.caja.y1).toBeLessThanOrEqual(0.62 * h + 1);
  });
  it("en un celular parado, si el lugar del relator está ocupado va arriba a la izquierda", () => {
    const l = pedir("race", 12, 390, 844, { gente: [{ x0: 0, x1: 390, y0: 500, y1: 844 }] }).l;
    expect(l?.forma).toBe("apilada");
    expect(l?.x).toBeLessThan(195);
  });
});
