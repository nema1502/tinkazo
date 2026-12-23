import type { Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import type { CoroSapo, RanitaDeLaFuente, RanitaDeLaMesa } from "../tres/sapo-3d";
import { GOTAS_2D, lugarDeLaFuente, pintarCoro, pintarLluvia, type EscenaDelCoro } from "./sapo-coro-2d";
import { holeLayout } from "./sapo-plan";

/** Un lienzo que anota lo que le pintan: cada forma con su lugar y, cuando se rellena, su color. */
interface Forma { que: string; x: number; y: number; color?: number }
function cuaderno(): { g: Graphics; formas: Forma[]; lineas: () => number } {
  const formas: Forma[] = [];
  let lineas = 0;
  const g: Record<string, (...a: never[]) => unknown> = {
    fill: (c: number | { color: number }) => { const u = formas[formas.length - 1]; if (u) u.color = typeof c === "number" ? c : c.color; return g; },
    stroke: () => g, quadraticCurveTo: () => g, moveTo: () => g, lineTo: () => { lineas++; return g; },
  };
  for (const que of ["ellipse", "circle", "rect"]) g[que] = (x: number, y: number) => { formas.push({ que, x, y }); return g; };
  return { g: g as unknown as Graphics, formas, lineas: () => lineas };
}

const L = holeLayout(12), FUENTE = { x: 150, y: 600, r: 80 };
const escena = (t: number): EscenaDelCoro => ({
  P: (p) => ({ x: 683 + p.x * 180, y: 380 + p.y * 112 }), sc: 180, tilt: 0.62, k: 1, trazo: L, parado: false, fuente: FUENTE, ancho: 1366, alto: 768, noche: true, aEscena: (p) => p, t,
});
const ranita = (color: number, o: Partial<RanitaDeLaMesa> = {}): RanitaDeLaMesa => ({ color, esta: true, sube: 1, baja: 0, garganta: 0, ojos: 1, boca: 0, mira: null, menea: 0, luz: 0, ...o });
const enFuente = (color: number, sale: number, desde: RanitaDeLaFuente["desde"] = { pantalla: { x: 900, y: 200 } }): RanitaDeLaFuente => ({ color, sale, desde, canta: 0, salta: 0 });
const coro = (mesa: RanitaDeLaMesa[], fuente: RanitaDeLaFuente[] = [], llueve = 0): CoroSapo => ({
  mesa, fuente, total: fuente.length, publico: null, croares: [], cielo: { nublado: 0, llueve, mojado: llueve, arcoiris: 0 }, llueveDesde: -1,
});
const color = (i: number): number => 0x100000 + i;

describe("sin 3D, la historia de las ranitas también se ve", () => {
  it("cada persona de la mesa tiene su ranita, del color de su aro y en su agujero, y la que ya saltó no está", () => {
    const { g, formas } = cuaderno(), e = escena(5);
    pintarCoro(g, coro(L.holes.map((_, s) => ranita(color(s), { esta: s !== 4 }))), e);
    L.holes.forEach((h, s) => {
      const suyas = formas.filter((f) => f.color === color(s));
      expect(suyas).toHaveLength(s === 4 ? 0 : 1);
      if (s !== 4) {
        expect(Math.abs((suyas[0] as Forma).x - e.P(h).x)).toBeLessThan(2);
        expect((suyas[0] as Forma).y).toBeLessThan(e.P(h).y + 8);
      }
    });
  });

  it("agachada quedan solo los ojos, y cantando se le ve la boca", () => {
    const pinta = (o: Partial<RanitaDeLaMesa>): Forma[] => { const c = cuaderno(); pintarCoro(c.g, coro([ranita(color(0), o)]), escena(5)); return c.formas; };
    expect(pinta({ baja: 1 }).some((f) => f.color === color(0))).toBe(false);
    expect(pinta({ baja: 1 }).filter((f) => f.que === "circle")).toHaveLength(4);
    expect(pinta({ garganta: 1, boca: 0.7 }).length).toBe(pinta({}).length + 1);
  });

  it("las que salen van a la fuente: salen de donde estaba su nombre o de su agujero, y todas llegan al agua o a su borde", () => {
    const fuente = Array.from({ length: 40 }, (_, i) => enFuente(color(i), 1, i % 2 ? { agujero: i % 12 } : undefined));
    const en = (t: number): Forma[] => { const c = cuaderno(); pintarCoro(c.g, coro([], fuente), escena(t)); return c.formas.filter((f) => f.color !== undefined && f.color >= color(0) && f.color < color(40)); };
    const alSalir = en(1), alLlegar = en(3);
    expect(alSalir).toHaveLength(40);
    expect(alLlegar).toHaveLength(40);
    const suya = (l: Forma[], i: number): Forma => l.find((f) => f.color === color(i)) as Forma;
    expect(Math.abs(suya(alSalir, 0).x - 900)).toBeLessThan(1);
    expect(Math.abs(suya(alSalir, 1).x - escena(1).P(L.holes[1]!).x)).toBeLessThan(1);
    for (const f of alLlegar) expect(Math.hypot((f.x - FUENTE.x) / 1.05, (f.y - FUENTE.y) / 0.9)).toBeLessThan(FUENTE.r);
    expect(new Set(alLlegar.map((f) => `${f.x.toFixed(1)} ${f.y.toFixed(1)}`)).size).toBe(40);
  });

  it("llueve solo cuando llueve, con las gotas de siempre para la misma hora", () => {
    const gotas = (llueve: number): number => { const c = cuaderno(); pintarLluvia(c.g, llueve, escena(9)); return c.lineas(); };
    expect([gotas(0), gotas(0.5), gotas(1), gotas(4)]).toEqual([0, GOTAS_2D / 2, GOTAS_2D, GOTAS_2D]);
  });

  it("la fuente entra entera en la pantalla y no tapa la mesa, en compu, tele y celular", () => {
    for (const [ancho, bajo, parado, mesa] of [
      [1366, 690, false, { x: 390, y: 150, w: 586, h: 440 }], [1920, 970, false, { x: 540, y: 200, w: 840, h: 640 }],
      [390, 760, true, { x: 60, y: 250, w: 270, h: 280 }], [360, 560, true, { x: 60, y: 200, w: 240, h: 240 }], [844, 330, false, { x: 280, y: 40, w: 290, h: 250 }],
    ] as const) {
      const f = lugarDeLaFuente(mesa, ancho, bajo, parado), quien = `${ancho}: ${JSON.stringify(f)}`;
      expect(f.r, quien).toBeGreaterThanOrEqual(16);
      expect(f.x - f.r * 1.12, quien).toBeGreaterThanOrEqual(-f.r * 0.15);
      expect(f.x + f.r * 1.12 < ancho && f.y + f.r * 0.9 <= bajo + f.r * 0.2, quien).toBe(true);
      if (parado) expect(f.y - f.r * 0.5, quien).toBeGreaterThan(mesa.y + mesa.h * 0.8);
      else expect(f.x + f.r * 1.12, quien).toBeLessThanOrEqual(mesa.x);
    }
  });
});
