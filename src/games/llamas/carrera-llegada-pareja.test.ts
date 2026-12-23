import { describe, expect, it, vi } from "vitest";
import { sembrar } from "../pixi/kit/azar";
import { ENTRE_LUGARES, JUNTAS, LLEGADA_PAREJA, MARGENES, TRAS_LOS_PREMIOS, ULTIMO, ULTIMO_VARIOS, conLlegadaPareja, pasoDePremio } from "./carrera-llegada-pareja";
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
describe("con varios premios la foto dice el orden", () => {
  /** Cómo cruzan: los carriles de la primera a la última, y dónde está cada uno. */
  const cruce = (p: Plan) => p.lanes.map((persona, k) => ({ persona, k, x: lugar(p, k, 0) })).sort((a, b) => b.x - a.x);

  it("de dos a ocho premios, en 1.500 rondas cruzan en el orden de los premios y las demás detrás", () => {
    const bases = [4, 8, 18].flatMap((n) => [1, 2, 3].map((i) => capasDeLaRecta(ctxDe(n, i, "es", 2)).conObs));
    for (let i = 0; i < 1500; i++) {
      const base = bases[i % bases.length] as Plan, L = base.lanes.length, premios = 2 + (i % (Math.min(8, L) - 1)), rng = sembrar(i + 1);
      const mezcla = base.lanes.map((_, k) => ({ k, r: rng() })).sort((a, b) => a.r - b.r).map((o) => o.k), premiados = mezcla.slice(0, premios);
      const orden = cruce(conLlegadaPareja({ ...base, story: { ...base.story, winner: premiados[0] as number } }, sembrar(i + 7), premiados));
      expect(orden.slice(0, premios).map((o) => o.k), `ronda ${i}`).toEqual(premiados);
      expect(orden[0]?.x).toBeCloseTo(0, 5);
      for (let j = 1; j < premios; j++) expect((orden[j - 1]?.x as number) - (orden[j]?.x as number)).toBeCloseTo(pasoDePremio(premios), 5);
      if (premios < L) expect((orden[premios - 1]?.x as number) - (orden[premios]?.x as number)).toBeCloseTo(TRAS_LOS_PREMIOS, 5);
    }
  });

  it("el plan entero lo cumple, a la misma hora que con un premio y sin pasar el tope de aceleración", () => {
    for (const [n, premios] of [[2, 2], [5, 4], [8, 3], [12, 8], [18, 2], [60, 5]] as const) for (let i = 1; i <= 3; i++) {
      const ctx = ctxDe(n, i, "es", premios), d = planCarrera(ctx).datos, p = d.final, D = 1 / 60;
      expect(cruce(p).slice(0, premios).map((o) => o.persona), `${n} personas, ronda ${i}`).toEqual(ctx.ganadores);
      expect(d.tCrown).toBe(planCarrera(ctxDe(n, i)).datos.tCrown);
      for (let k = 0; k < p.lanes.length; k++) for (let s = 3.5; s > 2 * D; s -= D) expect(Math.abs(lugar(p, k, s + D) - 2 * lugar(p, k, s) + lugar(p, k, s - D)) / (D * D)).toBeLessThan(TOPES.aceleracion * TOPES.tolerancia);
    }
  });

  it("hasta el último segundo el camino no depende de quién gana ni de cuáles son las premiadas", () => {
    for (let i = 1; i <= 6; i++) {
      const base = capasDeLaRecta(ctxDe(12, i, "es", 3)).conObs;
      const con = (premiados: number[]): Plan => conLlegadaPareja({ ...base, story: { ...base.story, winner: premiados[0] as number } }, sembrar(i), premiados);
      const uno = con([0, 1, 2]), otro = con([5, 7, 3]);
      for (let s = LLEGADA_PAREJA + 1; s > ULTIMO_VARIOS + 1e-6; s -= 0.1) for (let k = 0; k < 8; k++) expect(lugar(otro, k, s)).toBe(lugar(uno, k, s));
    }
  });
});
