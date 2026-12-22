import { describe, expect, it, vi } from "vitest";
import { sembrar } from "../pixi/kit/azar";
import { ENTRE_LUGARES, JUNTAS, LLEGADA_PAREJA, MARGENES, ULTIMO, conLlegadaPareja } from "./carrera-llegada-pareja";
import { CUERPO, TOPES } from "./carrera-marcha";
import { ctxDe } from "./carrera-prueba";
import { qDeSegundos, segundosDeQ } from "./carrera-ritmo";
import { capasDeLaRecta, planCarrera } from "./carrera-show";
import type { Plan } from "./plan";

/**
 * La llegada pareja, sobre rondas de verdad: en los últimos tres segundos cualquiera de las cuatro de adelante puede ganar y nada de lo que se mueve lo
 * dice hasta el último medio segundo.
 */
vi.setConfig({ testTimeout: 60_000 });

const RONDAS = 60;
/** El lugar de `k` a `antes` segundos de la meta, en cuerpos respecto del frente común. */
const lugar = (p: Plan, k: number, antes: number): number => {
  const q = qDeSegundos(segundosDeQ(1, p.foto) - antes, p.foto);
  return (p.pos(k, q) - q) / CUERPO;
};
const finales = new Map<number, Plan[]>();
const planes = (n: number): Plan[] => {
  let ps = finales.get(n);
  if (!ps) finales.set(n, (ps = Array.from({ length: RONDAS }, (_, i) => planCarrera(ctxDe(n, i + 1)).datos.final)));
  return ps;
};
const puestoDeLaGanadora = (p: Plan, antes: number): number => p.lanes.filter((_, k) => lugar(p, k, antes) > lugar(p, p.story.winner, antes)).length + 1;

describe("quién gana no se ve antes de la meta", () => {
  it.each([2, 3, 8, 18, 60])("con %i personas, a un segundo y medio y a medio segundo la que va primera no gana más que cualquiera de las que pelean", (n) => {
    for (const antes of [JUNTAS, 1, ULTIMO]) {
      // Con dos o tres, pelean todas.
      const veces = Array<number>(Math.min(4, n)).fill(0);
      for (const p of planes(n)) (veces[puestoDeLaGanadora(p, antes) - 1] as number)++;
      // Con sesenta rondas parejas y cuatro que pelean salen quince de cada una. Más de veintisiete en un puesto pasa menos de una vez en mil, y con menos
      // gente el tope es igual de raro: tres veces y media lo que suele variar.
      const parte = 1 / veces.length, tope = Math.floor(RONDAS * parte + 3.6 * Math.sqrt(RONDAS * parte * (1 - parte)));
      for (const v of veces) expect(v, `${n} personas, ${antes} s: ${veces.join(" ")}`).toBeLessThanOrEqual(tope);
      expect(veces.reduce((a, b) => a + b, 0)).toBe(RONDAS);
    }
  });

  it("las cuatro corren a menos de una cabeza una de otra en el último segundo y medio", () => {
    for (const n of [4, 8, 18]) for (const p of planes(n)) for (let s = 0.75; s >= 0; s -= 0.05) {
      const xs = (p.marcha?.grupoT3 as number[]).map((k) => lugar(p, k, s));
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.36);
    }
  });

  it("hasta el último medio segundo el camino de las cuatro no depende de quién gana: con otra ganadora es el mismo, número por número", () => {
    for (let i = 1; i <= 12; i++) {
      const base = capasDeLaRecta(ctxDe(8, i)).conObs, grupo = base.marcha?.grupoT3 as number[];
      const con = (w: number): Plan => conLlegadaPareja({ ...base, story: { ...base.story, winner: w } }, sembrar(i));
      const uno = con(grupo[0] as number);
      for (const w of grupo.slice(1)) {
        const otro = con(w);
        for (let s = LLEGADA_PAREJA + 1; s > ULTIMO + 1e-6; s -= 0.1) for (const k of grupo) expect(lugar(otro, k, s)).toBe(lugar(uno, k, s));
        expect(lugar(otro, w, 0)).toBeGreaterThan(lugar(uno, w, 0));
      }
    }
  });
});

describe("la carrera sigue siendo de verdad", () => {
  it("cruza primera quien ya ganó, por un hocico, y las que no pelean llegan detrás", () => {
    for (const n of [2, 3, 8, 18]) for (const p of planes(n)) {
      const en = p.lanes.map((_, k) => ({ k, x: lugar(p, k, 0) })).sort((a, b) => b.x - a.x);
      expect(en[0]?.k).toBe(p.story.winner);
      expect(en[0]?.x).toBeCloseTo(0, 3);
      const margen = (en[0] as { x: number }).x - (en[1] as { x: number }).x;
      expect(margen).toBeGreaterThanOrEqual(MARGENES[0][0] - 0.01);
      expect(margen).toBeLessThanOrEqual(MARGENES[0][1] + 0.01);
      const grupo = p.marcha?.grupoT3 as number[];
      expect(new Set(en.slice(0, grupo.length).map((e) => e.k))).toEqual(new Set(grupo));
    }
  });

  it("nadie salta: la velocidad y la aceleración quedan bajo los topes de la marcha, también al empezar", () => {
    const dt = 1 / 60;
    for (const n of [2, 3, 8, 18]) for (const p of planes(n)) p.lanes.forEach((_, k) => {
      for (let s = LLEGADA_PAREJA + 0.3; s >= dt; s -= dt) {
        const a = lugar(p, k, s + dt), b = lugar(p, k, s), c = lugar(p, k, s - dt);
        expect(Math.abs(c - b) / dt).toBeLessThanOrEqual(TOPES.velocidad * TOPES.tolerancia);
        expect(Math.abs(c - 2 * b + a) / (dt * dt)).toBeLessThanOrEqual(TOPES.aceleracion * TOPES.tolerancia);
      }
    });
  });

  it("antes de los tres segundos la recta es la misma", () => {
    for (let i = 1; i <= 12; i++) {
      const { conObs } = capasDeLaRecta(ctxDe(8, i)), p = conLlegadaPareja(conObs, sembrar(i));
      for (let q = 0; q < 0.89; q += 0.01) for (let k = 0; k < p.lanes.length; k++) expect(p.pos(k, q)).toBe(conObs.pos(k, q));
    }
  });

  it("los lugares de la fila entran en media cabeza: con más, desde la platea se vería cuál va adelante", () => {
    expect(3 * ENTRE_LUGARES).toBeLessThan(0.18);
  });
});
