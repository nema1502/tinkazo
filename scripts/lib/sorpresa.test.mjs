import { describe, expect, it } from "vitest";
import { ANTES, acierto, cumple, juntar, laDelMedio, losMasGrandes, tabla, ultimaHoraCorriendo } from "./sorpresa.mjs";

const nombres = new Map([[1, { x: 600, y: 300, h: 20 }], [2, { x: 100, y: 300, h: 20.5 }], [3, { x: 640, y: 350, h: 40 }]]);
const ronda = (gana, elige, siguen = [1, 2, 3, 4]) => ({ gana, sabido: 0.5, miradas: ANTES.map(() => ({ siguen, reglas: { primera: elige } })) });

describe("la medida de la sorpresa", () => {
  it("una apuesta vale uno si acierta, y repartida si duda entre varias", () => {
    expect(acierto([2], [1, 2, 3], 2)).toBe(1);
    expect(acierto([1], [1, 2, 3], 2)).toBe(0);
    expect(acierto([1, 2], [1, 2, 3], 2)).toBe(0.5);
    // Quien ya salió no cuenta, y sin nada que mirar se apuesta a cualquiera.
    expect(acierto([9, 2], [1, 2, 3], 2)).toBe(1);
    expect(acierto([], [1, 2, 3, 4], 2)).toBe(0.25);
    expect(acierto([], [2], 2)).toBe(1);
  });

  it("ve el nombre más grande y el del medio, solo entre las que siguen", () => {
    expect(losMasGrandes(nombres, [1, 2, 3])).toEqual([3]);
    expect(losMasGrandes(nombres, [1, 2])).toEqual([1, 2]);
    expect(losMasGrandes(nombres, [3])).toEqual([]);
    expect(laDelMedio(nombres, [1, 2, 3], 1280, 720)).toEqual([3]);
    expect(laDelMedio(nombres, [1, 2], 1280, 720)).toEqual([1]);
  });

  it("un juego donde la primera gana siempre no cumple, y uno donde gana cualquiera sí", () => {
    const delata = juntar([1, 2, 3, 4].map((g) => ronda(g, [g])));
    const sorpresa = juntar([1, 2, 3, 4].map((g) => ronda(g, [1])));
    expect(delata.filas[0].mejor.tasa).toBe(1);
    expect(cumple(delata)).toBe(false);
    expect(sorpresa.filas[0].mejor.tasa).toBe(0.25);
    expect(cumple(sorpresa)).toBe(true);
    expect(tabla({ uno: delata, dos: sorpresa }).split("\n")).toHaveLength(3);
  });

  it("si a la hora de la meta ninguna regla dice nada, no se midió y no aprueba", () => {
    // Es la foto a oscuras de la carrera: el azar entre cuatro cumplía siempre, también con una carrera que delata.
    const aOscuras = (g) => ({ gana: g, sabido: 0.9, miradas: ANTES.map((antes) => ({ siguen: [1, 2, 3, 4], reglas: { primera: antes < 1.7 ? [] : [g] } })) });
    const rondas = [1, 2, 3, 4].map(aOscuras);
    expect(cumple(juntar(rondas))).toBe(false);
    expect(ultimaHoraCorriendo(1.7)).toBe(2);
    // Y pedida mientras todavía corren, la delata.
    expect(juntar(rondas, 2).filas.find((f) => f.antes === 2).mejor.tasa).toBe(1);
    expect(cumple(juntar(rondas, 2))).toBe(false);
    expect(cumple(juntar([1, 2, 3, 4].map((g) => ({ ...aOscuras(g), miradas: aOscuras(1).miradas })), 2))).toBe(true);
  });

  it("sin rondas no aprueba", () => {
    expect(cumple(juntar([]))).toBe(false);
  });
});
