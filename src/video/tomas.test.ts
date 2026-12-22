import { describe, expect, it } from "vitest";
import { alGrupo, costadoDe, llevar, losDelGrupo, type EnEscena } from "./camara";
import { DURA } from "./compas";
import { entreTomas, planosDe } from "./tomas";
import { SALEN_EN_EL_VIDEO } from "./trato";

describe("cómo se filma cada juego", () => {
  it("los planos llenan su tiempo, corren para adelante y terminan en la foto, antes de que se sepa", () => {
    for (const juego of SALEN_EN_EL_VIDEO) for (const vertical of [true, false]) for (const j of [{ decisivo: 14.8, corona: 19.8 }, { decisivo: 9.7, corona: 17.6 }, { decisivo: 0.4, corona: 5 }, { decisivo: 20, corona: 60 }]) {
      const planos = planosDe(juego, j, vertical), caso = `${juego} ${j.corona}`;
      expect(planos.reduce((a, p) => a + p.dura, 0), caso).toBeCloseTo(DURA.juego, 6);
      let va = 0;
      for (const p of planos) {
        expect(p.desde, caso).toBeGreaterThanOrEqual(va - 1e-9);
        expect(p.velocidad, caso).toBeGreaterThanOrEqual(0);
        va = p.desde + p.velocidad * p.dura;
      }
      expect(va, caso).toBeLessThan(j.corona);
    }
  });

  it("en el último plano no hay ni un nombre", () => {
    for (const juego of SALEN_EN_EL_VIDEO) {
      const planos = planosDe(juego, { decisivo: 14.8, corona: 19.8 }, true), ultimo = planos.at(-1);
      expect(ultimo?.nombres, juego).toBe(false);
    }
  });

  it("la cámara mira lo mismo que la del show, y con otro lente se ve igual de grande", () => {
    const base = { pos: [0, 30, 40] as const, mira: [0, 0, 0] as const, fov: 36 }, seVe = (v: { pos: readonly number[]; mira: readonly number[]; fov: number }): number => 2 * Math.hypot(...v.pos.map((x, i) => x - (v.mira[i] ?? 0))) * Math.tan((v.fov * Math.PI) / 360);
    for (const lente of [12, 40, 60]) {
      const v = llevar(base, { gira: 70, sube: 5, cuadro: 0.5, lente });
      expect(seVe(v)).toBeCloseTo(seVe(base) / 2, 6);
      expect(v.mira).toEqual([0, 0, 0]);
      expect(v.pos[0]).toBeGreaterThan(0);
    }
  });

  it("con el grupo mira al medio de todos, y no cambia si van en otro orden: no elige a nadie", () => {
    const carril = (persona: number, x: number, z: number): EnEscena => ({ persona, en: [x, 0, z], alto: 2 }), toma = { grupo: "piso", gira: 90, sube: 0, cuadro: 3, lente: 20 } as const;
    const van = [carril(4, 100, 0), carril(1, 101, 3), carril(7, 100.4, 6), carril(2, 99, 9)], v = alGrupo(van, toma);
    expect(v.mira).toEqual([100, 1.1, 4.5]);
    expect(alGrupo([...van].reverse(), toma)).toEqual(v);
    // Lo que se ve de alto son tres figuras.
    expect(2 * (v.pos[0] - v.mira[0]) * Math.tan((v.fov * Math.PI) / 360)).toBeCloseTo(6, 6);
    // Los que quedaron lejos no la corren.
    expect(losDelGrupo([...van, carril(9, 20, 3), carril(5, 42, 6)]).sort()).toEqual([1, 2, 4, 7]);
  });

  it("cuando se le pide, se aleja hasta que entran todos, y nunca más de lo dicho", () => {
    const van = [-9, -3, 4, 9].map((x, persona): EnEscena => ({ persona, en: [x, 0, 0], alto: 2 })), toma = { grupo: "piso", gira: 0, sube: 0, cuadro: 2, lente: 40 } as const, aspecto = 720 / 1280;
    const lejos = (t: Parameters<typeof alGrupo>[1]): number => { const v = alGrupo(van, t, aspecto); return v.pos[2] - v.mira[2]; }, ancho = (z: number): number => z * Math.tan((20 * Math.PI) / 180) * aspecto;
    expect(ancho(lejos(toma))).toBeLessThan(9);
    expect(ancho(lejos({ ...toma, entran: 90 }))).toBeCloseTo(9 + 1.1, 6);
    expect(lejos({ ...toma, entran: 3 })).toBeCloseTo(lejos(toma) * 1.5, 6);
    expect(lejos({ ...toma, entran: 1 })).toBeCloseTo(lejos(toma), 6);
  });

  it("de costado queda de frente a la fila que forman, del lado en que ya estaba", () => {
    const fila = [[0, 0], [2, 2], [4, 4]].map(([x = 0, z = 0], persona): EnEscena => ({ persona, en: [x, 0, z], alto: 2 })), a = costadoDe(fila, 0);
    // La cámara mira a lo largo de (sen a, cos a): cruzada con la fila da cero.
    expect(Math.sin(a) + Math.cos(a)).toBeCloseTo(0, 9);
    expect(Math.abs(a)).toBeLessThanOrEqual(Math.PI / 2);
    expect(costadoDe([...fila].reverse(), 0)).toBeCloseTo(a, 9);
    expect(costadoDe(fila, a + Math.PI)).toBeCloseTo(a + Math.PI, 9);
  });

  it("entre dos tomas la cámara va derecho", () => {
    const a = { gira: 0, sube: 10, cuadro: 1, lente: 40 }, b = { gira: 20, sube: 0, cuadro: 0.5, lente: 20, cae: 4 };
    expect(entreTomas(a, b, 0.5)).toMatchObject({ gira: 10, sube: 5, cuadro: 0.75, lente: 30, cae: 2 });
  });
});
