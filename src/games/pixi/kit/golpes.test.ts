import { describe, expect, it } from "vitest";
import { SUMA_MAX, golpesDePremios } from "./golpes";

describe("varios ganadores: la hora de cada golpe", () => {
  it("con uno, nada cambia: no pide otra hora para el golpe", () => {
    expect(golpesDePremios(1, 12)).toEqual({ orden: [{ lugar: 0, modo: "solo", en: 0 }], en: [0] });
  });

  it("dos o tres, del último lugar al primero, a menos de un segundo", () => {
    for (const n of [2, 3]) {
      const { orden } = golpesDePremios(n, 40);
      expect(orden.map((g) => g.lugar)).toEqual(n === 2 ? [1, 0] : [2, 1, 0]);
      for (let i = 1; i < n; i++) {
        const paso = (orden[i]?.en ?? 0) - (orden[i - 1]?.en ?? 0);
        expect(paso).toBeGreaterThan(0.5);
        expect(paso).toBeLessThan(1);
      }
    }
  });

  it("de cuatro a diez, una ola y el primero al final. Si es más de la mitad de la gente, los demás juntos", () => {
    for (let n = 4; n <= 10; n++) {
      const ola = golpesDePremios(n, n * 2).orden;
      expect(ola.map((g) => g.modo)).toEqual([...Array.from({ length: n - 1 }, () => "ola"), "solo"]);
      for (let i = 1; i < n; i++) expect(ola[i]?.en ?? 0).toBeGreaterThan(ola[i - 1]?.en ?? 0);
      expect(golpesDePremios(n, n * 2 - 1).orden.filter((g) => g.modo === "juntos")).toHaveLength(n - 3);
    }
  });

  it("con más de diez, los demás juntos y después tercero, segundo y primero", () => {
    const { orden, en } = golpesDePremios(12, 200);
    expect(orden.slice(0, 9).every((g) => g.modo === "juntos" && g.en === 0)).toBe(true);
    expect(orden.slice(9)).toEqual([{ lugar: 2, modo: "solo", en: 0.5 }, { lugar: 1, modo: "solo", en: 1 }, { lugar: 0, modo: "solo", en: 1.7 }]);
    expect(en).toHaveLength(12);
  });

  it("de 1 a 60 premios y de 2 a 200 personas: nadie sin su golpe, el primero al final y solo, y nunca más de dos segundos", () => {
    const mal: string[] = [];
    for (let premios = 1; premios <= 60; premios++) for (let personas = Math.max(2, premios); personas <= 200; personas++) {
      const { orden, en, golpeEn } = golpesDePremios(premios, personas), ultimo = orden[orden.length - 1];
      const todos = new Set(orden.map((g) => g.lugar)).size === premios && en.length === premios && orden.every((g) => en[g.lugar] === g.en);
      const enOrden = orden.every((g, i) => i === 0 || g.en >= (orden[i - 1]?.en ?? 0));
      const alFinal = ultimo?.lugar === 0 && ultimo.modo === "solo" && orden.slice(0, -1).every((g) => g.en < ultimo.en);
      const corto = en.every((t) => t >= 0 && t <= SUMA_MAX) && golpeEn === (premios === 1 ? undefined : en[0]);
      if (!todos || !enOrden || !alFinal || !corto) mal.push(`${premios} de ${personas}`);
    }
    expect(mal).toEqual([]);
  });
});
