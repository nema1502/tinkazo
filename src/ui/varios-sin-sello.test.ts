import { describe, expect, it } from "vitest";
import { cuantosDiceElPremio, cuantosGanaron, ganadoresDelComprobante } from "./varios-sin-sello";

const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";

describe("cuántas personas ganaron según el texto del premio", () => {
  it("con un premio por lugar son tantas como lugares, en los dos idiomas", () => {
    expect(cuantosDiceElPremio(TRES, 20)).toBe(3);
    expect(cuantosDiceElPremio("1st prize: Bike, 2nd prize: Mug", 20)).toBe(2);
    expect(cuantosDiceElPremio("1.er premio: Bici, 4.º premio: Termo", 20)).toBe(4);
  });

  it("sin lugares es una, y nunca más que las personas de la lista ni que el tope de un sorteo", () => {
    for (const p of ["", "Una mochila", "3 poleras"]) expect(cuantosDiceElPremio(p, 20)).toBe(1);
    expect(cuantosDiceElPremio(TRES, 2)).toBe(1);
    expect(cuantosDiceElPremio(TRES, 3)).toBe(3);
    expect(cuantosDiceElPremio("1.er premio: Bici, 999.º premio: Termo", 2000)).toBe(1);
  });
});

describe("el comprobante sin sello", () => {
  it("manda lo que dice el comprobante y, en uno de antes, lo que cuenta el premio", () => {
    const names = Array.from({ length: 20 }, (_, i) => `Persona ${i}`);
    expect(cuantosGanaron({ names, prize: TRES })).toBe(3);
    expect(cuantosGanaron({ names, prize: TRES, numWinners: 1 })).toBe(1);
    expect(cuantosGanaron({ names, prize: "Polera" })).toBe(1);
    expect(cuantosGanaron({ names, prize: "Polera", numWinners: 4 })).toBe(4);
  });

  it("lleva la cantidad solo cuando hace falta: uno de una sola persona queda como siempre", () => {
    expect(ganadoresDelComprobante(20, 1, "Polera")).toEqual({});
    expect(ganadoresDelComprobante(20, 1, "")).toEqual({});
    expect(ganadoresDelComprobante(20, 3, "Polera")).toEqual({ numWinners: 3 });
    expect(ganadoresDelComprobante(20, 3, TRES)).toEqual({ numWinners: 3 });
    expect(ganadoresDelComprobante(20, 1, TRES)).toEqual({ numWinners: 1 });
  });
});
