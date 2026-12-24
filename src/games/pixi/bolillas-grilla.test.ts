import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "./kit/azar";
import { anchoDeCasilla, cuantasEntran, hojasDe, repartoDe } from "./bolillas-grilla";
import { planBolillas, type Datos } from "./bolillas-plan";
import { TEXTOS } from "./bolillas-textos";

const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
const datosDe = (n: number, ganadores: number[] = [3], semilla = 1): Datos => {
  const rng = sembrar(semilla);
  return planBolillas({
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i}`),
    ganadores,
    ronda: RONDA,
    rng,
    idioma: "es",
    txt: (clave) => (TEXTOS.es as unknown as Record<string, string>)[clave] ?? clave,
    azar: (etiqueta) => azarDe(RONDA, etiqueta),
    historia: (actores, ganador) => writeStory(rng, actores, ganador),
  }).datos;
};

describe("las hojas de la grilla", () => {
  it("con doce o menos no hay grilla, y si entran todos es una sola hoja con la lista en orden", () => {
    expect(hojasDe(datosDe(12), 50)).toEqual([]);
    const [h, ...mas] = hojasDe(datosDe(40), 50);
    expect(mas).toEqual([]);
    expect(h?.gente).toEqual(Array.from({ length: 40 }, (_, i) => i));
    expect(h?.desde).toBe(0);
  });

  it.each([[60, 34], [200, 34], [200, 51], [200, 91], [13, 5]])("con %i personas y lugar para %i, cada una sale en una sola hoja y ninguna hoja se pasa", (n, caben) => {
    for (const ganadores of [[3], [n - 1, 0, 5]]) {
      const d = datosDe(n, ganadores);
      const hojas = hojasDe(d, caben);
      expect(hojas.flatMap((h) => h.gente).sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
      for (const h of hojas) expect(h.gente.length).toBeLessThanOrEqual(caben);
      // Una atrás de otra, sin huecos, hasta que entran las canicas.
      expect(hojas[0]?.desde).toBe(0);
      expect(hojas.at(-1)?.hasta).toBeCloseTo(d.tGrilla, 6);
      hojas.slice(1).forEach((h, i) => expect(h.desde).toBeCloseTo((hojas[i] as { hasta: number }).hasta, 6));
      for (const h of hojas) {
        expect(h.tacha).toBeGreaterThan(h.desde);
        expect(h.tacha).toBeLessThan(h.hasta);
        expect(h.gente).toEqual([...h.gente].sort((a, b) => a - b));
      }
    }
  });

  it("los que siguen no quedan todos en la misma hoja: ninguna está hecha solo de gente que sale", () => {
    const d = datosDe(200);
    const salen = new Set(d.oleadas.flatMap((o) => o.gente));
    const porOleada = hojasDe(d, 200 - 1);
    expect(porOleada).toHaveLength(d.oleadas.length);
    for (const h of porOleada) expect(h.gente.some((i) => !salen.has(i))).toBe(true);
  });
});

describe("las casillas de la grilla", () => {
  it("entran las que dice la cuenta, y el reparto nunca achica por debajo de la escala con que se contó", () => {
    const caben = cuantasEntran(1203, 520, 170, 41, 0.97);
    expect(caben).toBeGreaterThan(60);
    for (let m = 1; m <= caben; m++) {
      const r = repartoDe(m, 1203, 520, 170, 41, 1.15);
      expect(r.cols * r.filas).toBeGreaterThanOrEqual(m);
      expect(r.s, `con ${m}`).toBeGreaterThanOrEqual(0.97 - 1e-9);
      expect(r.cols * 170 * r.s).toBeLessThanOrEqual(1203 + 1e-6);
      expect(r.filas * 41 * r.s).toBeLessThanOrEqual(520 + 1e-6);
    }
  });

  it("un solo nombre larguísimo no agranda la casilla de todos", () => {
    expect(anchoDeCasilla([...Array.from({ length: 19 }, () => 100), 400])).toBeLessThanOrEqual(400);
    expect(anchoDeCasilla([...Array.from({ length: 30 }, () => 100), 400])).toBe(100);
    expect(anchoDeCasilla([])).toBe(1);
  });
});
