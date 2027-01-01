import { describe, expect, it } from "vitest";
import { sembrar } from "../pixi/kit/azar";
import { aireMasChico, repartir, TIEMPOS, vinetaEn, type Paso, type Pedido, type Ritmo, type Vineta } from "./reglas";

/** Quién lleva viñeta y cuándo, con listas armadas. Todo en segundos de reloj. */
const CANTIDADES = [2, 3, 8, 12, 30, 60, 200], RITMOS: readonly Ritmo[] = ["rapido", "normal", "epico"];
const LARGO: Readonly<Record<Ritmo, number>> = { rapido: 14, normal: 26, epico: 40 };

/** Una ronda de mentira: de a una las últimas ocho y las de antes en grupos, con dos que aguantan. */
function ronda(n: number, ritmo: Ritmo, semilla: number): Pedido {
  const r = sembrar(semilla), largo = LARGO[ritmo], gente = Array.from({ length: n }, (_, i) => i).sort(() => r() - 0.5), solas = Math.min(ritmo === "rapido" ? 4 : 8, n - 1), pasos: Paso[] = [];
  let t = 2 + r();
  const antes = gente.slice(0, Math.max(0, n - 1 - solas)), grupos = Math.min(3, Math.ceil(antes.length / 4));
  for (let k = 0; k < grupos; k++) {
    for (const quien of antes.filter((_, i) => i % grupos === k)) pasos.push({ t: t + 0.1 * r(), quien, clase: "sale", motivo: "x" });
    t += 1.1 + r();
  }
  for (const quien of gente.slice(antes.length, n - 1)) {
    pasos.push({ t, quien, clase: "sale", motivo: "x" });
    t += ((largo - t) / Math.max(1, solas)) * (0.5 + 0.5 * r());
  }
  for (let k = 0; k < (n >= 8 ? 2 : 1); k++) pasos.push({ t: 3 + (largo - 5) * r(), quien: gente[Math.floor(r() * n)]!, clase: "aguanta", motivo: "x" });
  return { pasos, ritmo, estira: 1, desde: 0, final: largo };
}
const dura = (v: Vineta): number => v.cierra - v.abre;

describe("las reglas de la viñeta", () => {
  it("en mil rondas de cada cantidad y cada ritmo: nunca dos a la vez, nunca muy corta, nunca más del 40 % y nunca en el final", () => {
    for (const n of CANTIDADES) for (const ritmo of RITMOS) for (let s = 1; s <= 1000; s++) {
      const p = ronda(n, ritmo, s * 7919 + n), v = repartir(p), que = `${n} ${ritmo} ${s}`;
      const malas = v.filter((x) => dura(x) < 1.2 - 1e-6 || x.abre < -1e-9 || x.cierra > p.final + 1e-9 || x.hecho <= x.abre || x.hecho >= x.cierra);
      if (malas.length || v.length > (ritmo === "rapido" ? 3 : 5) || aireMasChico(v) < TIEMPOS.aire - 1e-6 || v.reduce((a, x) => a + dura(x), 0) > 0.4 * p.final + 1e-6) expect.fail(que);
      // Ninguna hora se mueve: los hechos son los de la lista.
      for (const x of v) for (const y of x.pasos) if (!p.pasos.some((z) => z.quien === y.quien && Math.abs(z.t - y.t) < 1e-9)) expect.fail(que);
    }
  });
  it("da lo mismo con otra gente en los mismos lugares: elige por el orden y nunca por la persona", () => {
    for (let s = 1; s <= 200; s++) {
      const p = ronda(12, "normal", s), otra: Pedido = { ...p, pasos: p.pasos.map((x) => ({ ...x, quien: 11 - x.quien })) };
      expect(repartir(otra).map((x) => [x.abre, x.hecho, x.cierra])).toEqual(repartir(p).map((x) => [x.abre, x.hecho, x.cierra]));
    }
  });
  it("cuando no entran todas elige la primera, las sorpresas, quienes aguantan y la última, en ese orden", () => {
    const sale = (t: number, quien: number): Paso => ({ t, quien, clase: "sale", motivo: "x" });
    const pasos: Paso[] = [...[4, 7, 10, 13, 16, 19, 22].map((t, i) => sale(t, i)), { t: 14.5, quien: 20, clase: "aguanta", motivo: "x" }, { t: 11.5, quien: 21, clase: "sorpresa", motivo: "x" }];
    const base: Pedido = { pasos, ritmo: "normal", estira: 1, desde: 0, final: 26 }, quienes = (p: Pedido): number[] => repartir(p).map((x) => x.pasos[0]!.quien);
    expect(quienes(base)).toHaveLength(5);
    expect(quienes(base)).toEqual(expect.arrayContaining([0, 21, 20, 6]));
    // En Rápido van tres, todas cortas.
    const rapido = repartir({ ...base, ritmo: "rapido" });
    expect(rapido.map((x) => x.pasos[0]!.quien)).toEqual([0, 21, 20]);
    for (const x of rapido) expect(dura(x)).toBeCloseTo(1.2);
  });
  it("la primera enseña: 2,2 s. Las demás, 0,8 antes del hecho y 0,8 después", () => {
    const v = repartir({ pasos: [4, 9, 14].map((t, quien) => ({ t, quien, clase: "sale", motivo: "x" })), ritmo: "normal", estira: 1, desde: 0, final: 20 });
    expect(v.map((x) => [x.hecho - x.abre, x.cierra - x.hecho].map((y) => +y.toFixed(6)))).toEqual([[1.4, 0.8], [0.8, 0.8], [0.8, 0.8]]);
    expect(vinetaEn(v, 3)?.hecho).toBe(4);
    expect(vinetaEn(v, 5)).toBeNull();
  });
  it("hasta el hecho no se sabe cómo termina: abre a la misma hora y con el mismo tamaño para quien se va y para quien aguanta", () => {
    for (const ritmo of RITMOS) for (const [t, demora] of [[4, 0], [4, 0.1], [4, 0.7], [1.2, 0.3], [0.9, 0.1], [11.3, 0.5]] as const) {
      const con = (clase: "sale" | "aguanta"): Vineta[] => repartir({ pasos: [{ t: clase === "sale" ? t + demora : t, quien: 1, clase, motivo: "x", causa: t }], ritmo, estira: 1.2, desde: 0, final: 12 });
      const [sale, aguanta] = [con("sale"), con("aguanta")];
      expect(sale.map((x) => x.abre), `${ritmo} a los ${t}`).toEqual(aguanta.map((x) => x.abre));
      for (const x of sale) {
        expect(x.hecho).toBeCloseTo((t + demora) * 1.2);
        expect(x.cierra).toBeLessThanOrEqual(12 * 1.2 + 1e-9);
      }
    }
    // Con otros hechos alrededor la que enseña es la que pasa primero, se vaya o se quede.
    for (const primera of ["sale", "aguanta"] as const) {
      const v = repartir({ pasos: [{ t: 4, quien: 0, clase: primera, motivo: "x" }, { t: 9, quien: 1, clase: primera === "sale" ? "aguanta" : "sale", motivo: "x" }], ritmo: "normal", estira: 1, desde: 0, final: 20 });
      expect(v.map((x) => +(x.hecho - x.abre).toFixed(6))).toEqual([1.4, 0.8]);
    }
  });
  it("los tiempos son de reloj: con el juego estirado, la hora del hecho se estira y lo que dura la viñeta no", () => {
    const v = repartir({ pasos: [{ t: 4, quien: 1, clase: "aguanta", motivo: "x" }], ritmo: "epico", estira: 1.5, desde: 0, final: 20 });
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ hecho: 6 });
    expect(dura(v[0]!)).toBeCloseTo(2.2);
  });
  it("cuatro o más que se van juntos van en un solo cuadro de dos segundos", () => {
    const v = repartir({ pasos: [0, 1, 2, 3, 4].map((quien) => ({ t: 6 + 0.02 * quien, quien, clase: "sale", motivo: "x" })), ritmo: "normal", estira: 1, desde: 0, final: 20 });
    expect(v).toHaveLength(1);
    expect(v[0]!.grupo).toBe(true);
    expect(v[0]!.pasos).toHaveLength(5);
    expect(dura(v[0]!)).toBeCloseTo(2.08);
  });
});

describe("cuando nadie se queda sin la suya", () => {
  const deTodas = (horas: number[]): Vineta[] => repartir({ pasos: horas.map((t, quien) => ({ t, quien, clase: "sale", motivo: "x" })), ritmo: "normal", estira: 1, desde: 0, final: 99, todas: true });
  it("con lugar va cada una sola, y la primera es más larga", () => {
    const v = deTodas([5, 7.6, 10.1, 12.6]);
    expect(v.map((x) => x.pasos.length)).toEqual([1, 1, 1, 1]);
    expect(v.map((x) => +dura(x).toFixed(6))).toEqual([2.2, 1.6, 1.6, 1.6]);
    expect(aireMasChico(v)).toBeGreaterThanOrEqual(0.8 - 1e-9);
  });
  it("entre 2 y 2,4 s van cortas y con el aire entero", () => {
    const v = deTodas([5, 7.1, 9.2, 11.3]);
    expect(v.map((x) => x.pasos.length)).toEqual([1, 1, 1, 1]);
    expect(aireMasChico(v)).toBeGreaterThanOrEqual(0.8 - 1e-9);
  });
  it("muy seguidas van de a dos, con la primera y la última solas y todas adentro", () => {
    const horas = Array.from({ length: 12 }, (_, i) => 5 + 1.2 * i), v = deTodas(horas);
    expect(v[0]!.pasos).toHaveLength(1);
    expect(v.at(-1)!.pasos).toHaveLength(1);
    expect(v.some((x) => x.pasos.length === 2)).toBe(true);
    expect(v.flatMap((x) => x.pasos.map((y) => y.quien))).toEqual(horas.map((_, i) => i));
    expect(aireMasChico(v)).toBeGreaterThan(0.18);
  });
});
