// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../personajes/piezas", async (de) => {
  const real = await de<typeof import("../../personajes/piezas")>();
  return { ...real, leerOtra: vi.fn(real.leerOtra) };
});

import { leerOtra } from "../../personajes/piezas";
import { montarLaCara } from "./cara";

/**
 * La primera figura grande obliga a leer todas las de antes. En el celular de quien participa eso pasa con la página ya a la vista:
 * se lee de a una, soltando la página entre una y otra, y recién después se dibuja.
 */
const leidas = (): number => vi.mocked(leerOtra).mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main class="cmp"><section id="cmp-saber"><div class="cmp-hero"><p class="cmp-apoyo">10 USDC</p></div></section></main>';
});
afterEach(() => vi.useRealTimers());

describe("los dibujos en el celular de quien participa", () => {
  it("se leen de a uno, soltando la página entre uno y otro, y la gente sale cuando están todos", () => {
    const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
    montarLaCara(raiz);
    expect(leidas()).toBeLessThanOrEqual(1);
    let vueltas = 0;
    while (vi.getTimerCount() > 0 && vueltas < 1_000) {
      expect(raiz.querySelector(".cara")).toBeNull();
      const antes = leidas();
      vi.advanceTimersToNextTimer();
      expect(leidas() - antes).toBeLessThanOrEqual(1);
      vueltas++;
    }
    expect(vueltas).toBeGreaterThan(50);
    expect(raiz.querySelector(".cara .cara-otra, .cara .cara-premio")).not.toBeNull();
    // No quedó nada por leer de golpe.
    expect(leerOtra()).toBe(false);
  });
});
