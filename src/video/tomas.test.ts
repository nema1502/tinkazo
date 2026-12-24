import { describe, expect, it } from "vitest";
import { alGrupo, llevar, losDelGrupo, losParados, losQueEntran, type EnEscena } from "./camara";
import { DURA } from "./compas";
import { entreTomas, planosDe } from "./tomas";
import { SALEN_EN_EL_VIDEO } from "./trato";

describe("cómo se filma cada juego", () => {
  it("los planos llenan su tiempo, corren para adelante y terminan en la foto, antes de que se sepa", () => {
    for (const juego of SALEN_EN_EL_VIDEO) for (const vertical of [true, false]) for (const varios of [false, true]) for (const j of [{ decisivo: 14.8, corona: 19.8 }, { decisivo: 9.7, corona: 17.6 }, { decisivo: 0.4, corona: 5 }, { decisivo: 20, corona: 60 }]) {
      const planos = planosDe(juego, j, vertical, varios), caso = `${juego} ${j.corona}`;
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

  it("si se separaron tanto que no entran, mira a los que siguen juntos y no al pedazo vacío del medio", () => {
    const en = (persona: number, x: number): EnEscena => ({ persona, en: [x, 0, 0], alto: 2 }), toma = { grupo: "piso", gira: 0, sube: 0, cuadro: 2, lente: 40, entran: 6 } as const, aspecto = 720 / 1280;
    const quienes = (van: EnEscena[]): number[] => losQueEntran(van, toma, aspecto).map((f) => f.persona).sort();
    expect(quienes([en(3, 0), en(1, 2), en(2, -1)])).toEqual([1, 2, 3]);
    expect(quienes([en(3, 0), en(1, 2), en(8, 40), en(2, -1), en(9, -25)])).toEqual([1, 2, 3]);
    // De los que quedaron, ninguno sale cortado: todos caben en lo más que se aleja.
    const van = losQueEntran([en(1, -30), en(2, 0), en(3, 4), en(4, 31)], toma, aspecto), v = alGrupo(van, toma, aspecto), mitad = (v.pos[2] - v.mira[2]) * Math.tan((20 * Math.PI) / 180) * aspecto;
    expect(van.length).toBeGreaterThan(1);
    for (const f of van) expect(Math.abs(f.en[0] - v.mira[0]) + f.alto / 2).toBeLessThanOrEqual(mitad);
    // Con dos no hay medio que mirar: se queda siempre con el mismo.
    expect(quienes([en(5, 0), en(6, 40)])).toEqual([5]);
    expect(quienes([en(5, 0.1), en(6, 40.2)])).toEqual([5]);
    // Sin pedirlo no se saca a nadie.
    expect(losQueEntran([en(5, 0), en(6, 40)], { grupo: "piso", gira: 0, sube: 0, cuadro: 2, lente: 40 }, aspecto)).toHaveLength(2);
  });

  it("no sigue a quien se cayó o se está apagando", () => {
    const de = (persona: number, alto: number): EnEscena => ({ persona, en: [persona, 0, 0], alto });
    expect(losParados([de(1, 2), de(2, 0.3), de(3, 1.4), de(4, 0.01)]).map((f) => f.persona)).toEqual([1, 3]);
    expect(losParados([])).toEqual([]);
  });

  it("los planos se mueven: ninguno se queda mirando quieto", () => {
    for (const juego of SALEN_EN_EL_VIDEO) for (const vertical of [true, false]) for (const varios of [false, true]) for (const [i, { de, a }] of planosDe(juego, { decisivo: 30, corona: 38 }, vertical, varios).entries()) {
      const caso = `${juego} ${varios ? "varios " : ""}${vertical ? "parado" : "acostado"}, plano ${i + 1}`;
      expect(de && a, caso).toBeTruthy();
      if (!de || !a) continue;
      // Un acercamiento de 15 % vale lo mismo que un giro de 10 grados.
      const gira = Math.hypot(a.gira - de.gira, a.sube - de.sube) / 10, acerca = Math.abs(Math.log(a.cuadro / de.cuadro)) / Math.log(1.15), corre = Math.hypot((a.corre?.[0] ?? 0) - (de.corre?.[0] ?? 0), (a.corre?.[1] ?? 0) - (de.corre?.[1] ?? 0)) / 0.1;
      expect(gira + acerca + corre, caso).toBeGreaterThan(1.2);
    }
  });

  it("entre dos tomas la cámara va derecho", () => {
    const a = { gira: 0, sube: 10, cuadro: 1, lente: 40 }, b = { gira: 20, sube: 0, cuadro: 0.5, lente: 20, cae: 4 };
    expect(entreTomas(a, b, 0.5)).toMatchObject({ gira: 10, sube: 5, cuadro: 0.75, lente: 30, cae: 2 });
  });
});
