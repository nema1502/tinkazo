import { describe, expect, it } from "vitest";
import { corrido, FOTO, hastaQueToque, inicioDeLaFrase, ritmoDe, turnoEnPulso, vanDe, type Compas, type Ritmo } from "./pulso";
import { PRIMERO_S, TRAMO_S, turnoDe } from "./ruta";

const ritmo = (c: Partial<Compas> = {}): Ritmo => ritmoDe({ desde: 1_000, pulsoMs: 500, pulsosPorFrase: 8, ...c }) as Ritmo;

describe("lo que suena, en números", () => {
  it("sin música, o con algo que no es un compás, no hay ritmo", () => {
    for (const c of [null, undefined]) expect(ritmoDe(c)).toBeNull();
    for (const malo of [{ pulsoMs: 0 }, { pulsoMs: NaN }, { pulsoMs: Infinity }, { pulsosPorFrase: 0 }, { pulsosPorFrase: NaN }, { desde: NaN }, { desde: Infinity }]) {
      expect(ritmoDe({ desde: 0, pulsoMs: 500, pulsosPorFrase: 8, ...malo }), JSON.stringify(malo)).toBeNull();
    }
  });

  it("con cualquier velocidad el micro se hamaca tranquilo, y siempre junto con la música", () => {
    for (let pulsoMs = 60; pulsoMs < 4_000; pulsoMs += 37) for (const pulsosPorFrase of [1, 3, 4, 8, 16, 32]) {
      const r = ritmo({ pulsoMs, pulsosPorFrase }), veces = Math.log2(r.pulso / pulsoMs), frases = Math.log2(r.paso / r.frase);
      expect(r.pulso).toBeGreaterThanOrEqual(340);
      expect(r.pulso).toBeLessThanOrEqual(760);
      expect(r.paso).toBeGreaterThanOrEqual(2_100);
      expect(r.paso).toBeLessThanOrEqual(4_400);
      // Siempre el doble o la mitad, nunca otra cosa.
      expect(veces).toBeCloseTo(Math.round(veces));
      expect(frases).toBeCloseTo(Math.round(frases));
    }
  });

  it("dos horas en el mismo pulso no están corridas, venga de donde venga", () => {
    expect([corrido(4_000, 500), corrido(4_009, 500), corrido(3_990, 500), corrido(-1_250, 500)]).toEqual([0, 9, 10, 250]);
  });

  it("sabe cuándo empezó la frase y cuánto falta para el pulso, también antes de su principio", () => {
    const r = ritmo();
    expect(inicioDeLaFrase(r, 6_200)).toBe(5_000);
    expect(inicioDeLaFrase(r, 5_000)).toBe(5_000);
    expect(inicioDeLaFrase(r, 400)).toBe(-3_000);
    expect(hastaQueToque(r, 6_200)).toBe(300);
    expect(hastaQueToque(r, 700)).toBe(300);
    // Una frase que no trae una cantidad pareja de saludos empieza igual a su hora.
    const impar = ritmo({ pulsoMs: 300, pulsosPorFrase: 5 });
    expect(impar.pulso).toBe(600);
    expect(hastaQueToque(impar, 1_000 + 1_300)).toBe(200);
  });
});

describe("el turno de saludar, en un pulso", () => {
  it.each([[340, 0], [430, 170], [500, 0], [500, 260], [612, 99], [760, 700]])("cada %i ms, corrida %i: se asoman los cinco, en orden, y cada uno con la música", (pulsoMs, corrida) => {
    const r = ritmo({ pulsoMs, desde: corrida }), empieza = 40_000, cambios: number[] = [];
    let antes = -1;
    for (let ms = 0; ms < TRAMO_S * 1_000; ms += 5) {
      const turno = turnoEnPulso(r, empieza + ms, ms / 1_000);
      if (turno === antes) continue;
      expect(turno).toBe(antes + 1);
      antes = turno;
      cambios.push(ms);
      const lejos = (empieza + ms - r.desde) % r.saludo;
      expect(Math.min(lejos, r.saludo - lejos)).toBeLessThanOrEqual(5);
    }
    expect(antes).toBe(FOTO);
    // Nadie sale antes de la hora, y a nadie le cortan la palabra.
    expect((cambios[0] ?? 0) / 1_000).toBeGreaterThanOrEqual(PRIMERO_S - 0.006);
    cambios.slice(1).forEach((ms, i) => expect(ms - (cambios[i] ?? 0)).toBeGreaterThanOrEqual(690));
    // Y queda tiempo para el micro entero, sin nada encima.
    expect(TRAMO_S * 1_000 - (cambios.at(-1) ?? 0)).toBeGreaterThan(400);
  });

  it("un turno y su momento del tramo son lo mismo", () => {
    for (let turno = 0; turno < FOTO; turno++) expect(turnoDe(vanDe(turno))).toBe(turno);
    expect(turnoDe(vanDe(-1))).toBe(-1);
    expect(turnoDe(vanDe(FOTO))).toBe(-1);
  });
});
