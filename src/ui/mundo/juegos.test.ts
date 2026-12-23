// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { Game } from "../../state";
import { SELECTOR } from "../recomendar";
import { pausaDelViaje, recorrido, vecino } from "./juegos";

const todos = (): boolean => true;

describe("pasar de juego", () => {
  it("va al que sigue, da la vuelta y saltea los que no entran", () => {
    const a = SELECTOR[0] as Game, b = SELECTOR[1] as Game, c = SELECTOR[2] as Game, z = SELECTOR.at(-1) as Game;
    expect(vecino(SELECTOR, a, 1, todos)).toBe(b);
    expect(vecino(SELECTOR, a, -1, todos)).toBe(z);
    expect(vecino(SELECTOR, z, 1, todos)).toBe(a);
    expect(vecino(SELECTOR, a, 1, (g) => g !== b)).toBe(c);
    expect(vecino(SELECTOR, a, 1, (g) => g === a)).toBeNull();
  });
});

describe("el viaje de Sorprendeme", () => {
  it("termina justo en el juego elegido, desde cualquiera y hacia cualquiera, en menos de 4 segundos", () => {
    for (const desde of [null, ...SELECTOR]) {
      for (const meta of SELECTOR) {
        const pasan = recorrido(SELECTOR, desde, meta);
        expect(pasan.at(-1)).toBe(meta);
        expect(pasan.length).toBeGreaterThanOrEqual(14);
        // Los que se ven pasar, con sus pausas, y el portal con que se entra al último.
        const ms = pasan.slice(0, -1).reduce((s, _, i) => s + pausaDelViaje(i, pasan.length), 0) + 620;
        expect(ms).toBeLessThan(4000);
        expect(ms).toBeGreaterThan(1500);
      }
    }
  });

  it("arranca rápido y se frena de a poco", () => {
    const pausas = Array.from({ length: 16 }, (_, i) => pausaDelViaje(i, 16));
    expect([...pausas].sort((x, y) => x - y)).toEqual(pausas);
    expect(pausas[0]).toBeLessThan(80);
    expect(pausas.at(-1)).toBeGreaterThan(280);
  });
});
