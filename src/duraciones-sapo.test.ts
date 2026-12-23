import { expect, it } from "vitest";
import { planQualifier } from "./games/pixi/qualifier";
import { SAPO_MAX, optsForArc, planThrows, type ArcName } from "./games/pixi/sapo-plan";
import { Q_FLY, Q_SHOW, Q_WAVE, tiemposDeTiros } from "./games/pixi/sapo-tiempos";
import { assignSlots } from "./games/pixi/slots";

/** Un azar sembrado (mulberry32). */
const azar = (semilla: number) => (): number => {
  semilla = (semilla + 0x6d2b79f5) >>> 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ARCOS: ArcName[] = ["remontada", "susto", "duelo", "tapada"];

/** Cuándo corona el sapo, en segundos de juego, armado como lo arma `sapo.ts`. */
function corona(n: number, premios: number, semilla: number, arco: ArcName): number {
  const rng = azar(semilla), ganan = Array.from({ length: premios }, (_, k) => Math.floor(((k * 2 + 1) * n) / (premios * 2)) % n).reverse();
  const Q = planQualifier(n, ganan, SAPO_MAX, rng), asig = assignSlots(Q.finalists.length, Q.finalWinners, rng);
  const tiros = planThrows(Q.finalists.length, asig.winnerSlots, rng, optsForArc(arco), true);
  return tiemposDeTiros(tiros, Q.finalWinners.length - 1, Q_SHOW + Q.waves.length * Q_WAVE + Q_FLY).corona;
}

it("el sapo con varios premios dura lo mismo que con uno, y eso es lo que se promete", () => {
  for (const n of [12, 18, 60]) for (const premios of [2, 3, 5, 8, 11]) {
    const medio = (k: number): number => {
      const todas = Array.from({ length: 40 }, (_, s) => ARCOS.map((a) => corona(n, k, s + 1, a))).flat().sort((a, b) => a - b);
      return todas[todas.length >> 1] ?? 0;
    };
    expect(Math.abs(medio(premios) - medio(1)), `${n} personas, ${premios} premios`).toBeLessThan(2);
  }
});
