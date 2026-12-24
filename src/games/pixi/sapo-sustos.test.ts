import { describe, expect, it } from "vitest";
import { azarDelCamino, caminoDeLaUltima, holeLayout, optsForArc, planThrows, type ArcName } from "./sapo-plan";
import { CADA_VEZ, esperan, sustosDelSapo } from "./sapo-sustos";
import { assignSlots } from "./slots";

const ARCOS: ArcName[] = ["remontada", "susto", "duelo", "tapada"];
const azar = (semilla: number): (() => number) => azarDelCamino(`00000000${(semilla * 2654435761 >>> 0).toString(16).padStart(8, "0")}`);

/** Un sapo armado como lo arma `sapo.ts`, con `n` personas en la mesa y los `premios` primeros lugares de la lista premiados. */
function sapo(n: number, premios: number, semilla: number, arco: ArcName) {
  const rng = azar(semilla), { winnerSlots } = assignSlots(n, Array.from({ length: premios }, (_, i) => i), rng), throws = planThrows(n, winnerSlots, rng, optsForArc(arco), true);
  const camino = premios === 1 ? caminoDeLaUltima(n, winnerSlots[0] as number, arco, azar(semilla + 7)) : [], cabezas = camino.flatMap((p) => (p.slot === undefined ? [] : [p.slot]));
  return { throws, winnerSlots, cabezas, sustos: sustosDelSapo(throws, holeLayout(n).holes, winnerSlots, cabezas) };
}
const todos = (mira: (n: number, premios: number, s: ReturnType<typeof sapo>, como: string) => void): void => {
  for (const n of [2, 3, 4, 6, 8, 12]) for (const premios of [1, 2, 3].filter((p) => p < n)) for (const arco of ARCOS) for (let k = 1; k <= 25; k++) mira(n, premios, sapo(n, premios, k, arco), `n=${n} premios=${premios} ${arco} ${k}`);
};

describe("las ranitas que se asustan", () => {
  it("nunca salta una que gana, ni una cabeza por donde pasa la última argolla, ni una con un casi por delante, y ninguna dos veces", () => {
    todos((_n, _p, { throws, winnerSlots, cabezas, sustos }, como) => {
      const van = sustos.flatMap((x) => x.saltan);
      expect(new Set(van).size, como).toBe(van.length);
      for (const s of [...winnerSlots, ...cabezas]) expect(van, como).not.toContain(s);
      for (const x of sustos) {
        expect(throws[x.tiro]?.kind, como).toBe("miss");
        for (const casi of throws.slice(x.tiro).filter((th) => th.kind === "near")) expect(x.saltan, como).not.toContain(casi.rimSlot);
      }
    });
  });

  it("cuando sale la última argolla quedan varias en la mesa: ganar no se adivina por descarte", () => {
    todos((n, premios, { sustos }, como) => expect(n - sustos.flatMap((x) => x.saltan).length, como).toBeGreaterThanOrEqual(Math.min(n, premios + esperan(n))));
  });

  it("con doce, cada tiro a la madera saca a alguien, y salen repartidas", () => {
    for (const arco of ARCOS) for (let k = 1; k <= 25; k++) {
      const { throws, sustos } = sapo(12, 1, k, arco), maderas = throws.filter((th) => th.kind === "miss").length;
      expect(sustos.length, `${arco} ${k}`).toBe(maderas);
      for (const x of sustos) expect(x.saltan.length).toBeLessThanOrEqual(CADA_VEZ);
      if (maderas > 1) expect(sustos.flatMap((x) => x.saltan).length).toBeGreaterThanOrEqual(4);
    }
  });

  it("con la misma ronda saltan siempre las mismas, y con dos personas no salta ninguna antes del final", () => {
    expect(sapo(12, 1, 5, "duelo").sustos).toEqual(sapo(12, 1, 5, "duelo").sustos);
    for (const arco of ARCOS) expect(sapo(2, 1, 3, arco).sustos).toEqual([]);
  });
});
