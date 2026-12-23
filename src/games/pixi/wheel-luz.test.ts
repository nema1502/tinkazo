import { describe, expect, it } from "vitest";
import { MAX_STRETCH } from "../../estiramiento";
import { sembrar } from "./kit/azar";
import { T_CREEP, T_CROWN, T_LOCK, T_SPIN, T_WIND } from "./wheel-beats";
import { FINAL_DE_UNO, SE_APAGA, T_TINC, apagon, ciudad } from "./wheel-historia";
import { LUZ_PAREJA, cuantoSeJunta, luzDeCadaUna, luzDeFlecha, primeraVisita } from "./wheel-luz";
import { planGiro, ruedaDe, unidadDe, type PlanDeGiro, type Rueda } from "./wheel-lugares";

/**
 * La luz de la ruleta: visita a todos, está siempre con quien tiene la flecha encima, no salta más de lo que un ojo sigue, y no sabe
 * quién gana. Y la historia: dos apagones y un encendido, sin nada que titile.
 */

/** Los tres ritmos del selector: los segundos reales por segundo de juego, con la tarjeta y sin ella. */
const RITMOS = [13.5 / 17.6, 31.5 / 17.6, MAX_STRETCH];
const unidades = (r: Rueda): number => (r.grupos ? r.segs : r.n);
const luces = (r: Rueda, g: PlanDeGiro, t: number, f: number): number[] =>
  luzDeCadaUna({ flechas: [g.startSeg + g.mov.pos(t)], segs: r.segs, unidades: unidades(r), unidadDe: (k) => unidadDe(r, k), real: g.mov.speed(t) / f });
/** 400 semillas, de 2 a 200 personas. */
const casos = (cada: (r: Rueda, g: PlanDeGiro, f: number, caso: string) => void): void => {
  const CUANTAS = [2, 3, 5, 8, 12, 13, 18, 24, 25, 60, 200];
  for (let s = 1; s <= 400; s++) {
    const n = CUANTAS[s % CUANTAS.length] as number, r = ruedaDe(n);
    cada(r, planGiro({ rng: sembrar(s * 7919), rueda: r, ganador: (s * 31) % n }), RITMOS[s % 3] as number, `semilla ${s}, ${n} personas`);
  }
};

describe("la luz que visita a todos", () => {
  it("nadie tiene más luz que quien está bajo la flecha, en todo el giro", () => {
    casos((r, g, f, caso) => {
      for (let t = 0; t <= T_CROWN; t += 0.05) {
        const l = luces(r, g, t, f), debajo = unidadDe(r, Math.floor(g.startSeg + g.mov.pos(t)));
        if (Math.max(...l) > (l[debajo] as number) + 1e-9) throw new Error(`${caso}, a los ${t.toFixed(2)} s`);
      }
    });
  });

  it("cuando está junta pasa a otra persona tres veces por segundo real, como mucho", () => {
    casos((r, g, f, caso) => {
      let ultimo = -Infinity;
      let antes = Math.floor(g.startSeg);
      for (let t = 0; t <= T_CROWN; t += 0.004) {
        const gajo = Math.floor(g.startSeg + g.mov.pos(t));
        if (gajo === antes) continue;
        antes = gajo;
        // De lleno en una sola: lo que se ve saltar.
        if (cuantoSeJunta(g.mov.speed(t) / f) < 0.5) continue;
        if (ultimo > 0) expect((t - ultimo) * f, caso).toBeGreaterThan(1 / 3);
        ultimo = t;
      }
    });
  });

  it("con la rueda trabada la luz está entera en el gajo donde paró, que es el de quien gana", () => {
    casos((r, g, f, caso) => {
      const l = luces(r, g, T_LOCK, f);
      expect(unidadDe(r, g.winSeg), caso).toBe(l.indexOf(Math.max(...l)));
      expect(Math.max(...l), caso).toBeGreaterThan(0.7);
    });
  });

  it("no salta: entre dos cuadros la luz de nadie cambia de golpe", () => {
    let antes = luzDeFlecha(0, 24);
    for (let s = 0.001; s < 3; s += 0.001) {
      const l = luzDeFlecha(s, 24), de = (x: typeof l, g: number): number => (x.gajo === g ? x.en : x.otro === g ? x.alOtro : 0);
      for (const g of [23, 0, 1, 2, 3]) expect(Math.abs(de(l, g) - de(antes, g)), `${s.toFixed(3)}`).toBeLessThan(0.02);
      expect(l.en + l.alOtro).toBeCloseTo(1, 12);
      expect(l.en).toBeGreaterThanOrEqual(l.alOtro);
      antes = l;
    }
  });

  it("a toda velocidad es pareja para todos, y despacio está en una sola", () => {
    const o = { flechas: [4.4], segs: 24, unidades: 24, unidadDe: (k: number) => k };
    expect(new Set(luzDeCadaUna({ ...o, real: 9 }))).toEqual(new Set([LUZ_PAREJA]));
    expect(luzDeCadaUna({ ...o, real: 1 }).filter((x) => x > 0)).toEqual([1]);
    expect(luzDeCadaUna({ ...o, flechas: [4.4, 9.4, 20.4], real: 1 }).filter((x) => x > 0)).toHaveLength(3);
  });

  it("en la primera vuelta visita a todos, antes de frenar", () => {
    casos((r, g, _f, caso) => {
      const v = primeraVisita({ arranque: g.startSeg, segs: r.segs, unidades: unidades(r), unidadDe: (k) => unidadDe(r, k) });
      expect(Math.max(...v), caso).toBeLessThan(g.mov.pos(T_SPIN + 0.6));
      expect(Math.min(...v)).toBeGreaterThan(0);
      expect(g.mov.pos(T_WIND)).toBe(0);
    });
  });

  it("dónde estaba la luz al empezar el último tramo, y quién fue el primero visitado, no dicen quién gana", () => {
    // Con 24 personas y un ganador parejo, cada una acierta una vez de cada veinticuatro.
    const r = ruedaDe(24), N = 6000;
    let bajoLaLuz = 0, primero = 0;
    for (let s = 1; s <= N; s++) {
      const rng = sembrar(s * 104729), ganador = Math.floor(rng() * 24), g = planGiro({ rng, rueda: r, ganador });
      if (unidadDe(r, Math.floor(g.startSeg + g.mov.pos(T_CREEP))) === ganador) bajoLaLuz++;
      if (unidadDe(r, Math.floor(g.startSeg)) === ganador) primero++;
    }
    for (const x of [bajoLaLuz, primero]) expect(Math.abs(x / N - 1 / 24)).toBeLessThan(4 * Math.sqrt((1 / 24) * (23 / 24) / N));
  });
});

describe("la historia, hora por hora", () => {
  it("la ciudad: encendida un instante, a oscuras hasta el tinkazo y entera justo con el golpe, sin volver atrás", () => {
    expect(ciudad(0)).toBe(1);
    expect(ciudad(SE_APAGA[1])).toBe(0);
    for (let t = SE_APAGA[1]; t <= T_TINC; t += 0.1) expect(ciudad(t)).toBe(0);
    let antes = 0;
    for (let t = T_TINC; t < T_CROWN + 4; t += 0.02) {
      expect(ciudad(t)).toBeGreaterThanOrEqual(antes);
      antes = ciudad(t);
    }
    expect(ciudad(T_CROWN)).toBeCloseTo(1, 9);
    expect(ciudad(T_CROWN - 0.05)).toBeLessThan(1);
  });

  it("con tres premios cada tinkazo prende un pedazo, y el del primero la completa", () => {
    const h = { tinkazos: [17.1, 18.1, 19.1], corona: 19.6 };
    expect(ciudad(17.9, h)).toBeCloseTo(1 / 3, 9);
    expect(ciudad(18.9, h)).toBeCloseTo(2 / 3, 9);
    expect(ciudad(19.6, h)).toBeCloseTo(1, 9);
  });

  it("si alguien salta, la ciudad se prende con un fundido desde el cartel", () => {
    const h = { ...FINAL_DE_UNO, salto: true };
    expect(ciudad(T_CROWN, h)).toBe(0);
    expect(ciudad(T_CROWN + 0.17, h)).toBeGreaterThan(0.3);
    expect(ciudad(T_CROWN + 0.4, h)).toBe(1);
  });

  it("dos apagones y un encendido en todo el show: nada titila", () => {
    // Cuánta luz hay: la de la ciudad, y la de la rueda y los foquitos, que solo se va en la traba.
    let cambios = 0, sentido = 0, antes = 2;
    for (let t = 0; t < T_CROWN + 4; t += 0.01) {
      const hay = ciudad(t) + (1 - apagon(t)), d = Math.sign(Math.round((hay - antes) * 1e6));
      if (d && d !== sentido) {
        cambios++;
        sentido = d;
      }
      antes = hay;
    }
    // Baja, vuelve a bajar en la traba (el mismo sentido) y sube con la ola.
    expect(cambios).toBe(2);
    expect(apagon(T_LOCK - 0.01)).toBe(0);
    expect(apagon(T_TINC)).toBeCloseTo(1, 9);
    expect(apagon(T_CROWN, FINAL_DE_UNO)).toBe(0);
  });
});
