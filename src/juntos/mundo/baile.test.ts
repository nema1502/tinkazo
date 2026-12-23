import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAILA_MS, bailar } from "./baile";

/** El resultado queda a la vista hasta el sorteo que sigue: no se puede dibujar sin parar todo ese rato. */
let ahora = 0, pedidos: ((t: number) => void)[] = [];
/** Pasan los cuadros de `ms`, a sesenta por segundo. Devuelve cuántos se pidieron. */
const correr = (ms: number): number => {
  let n = 0;
  for (const fin = ahora + ms; ahora < fin; ) {
    ahora += 1000 / 60;
    const van = pedidos;
    pedidos = [];
    n += van.length;
    for (const f of van) f(ahora);
  }
  return n;
};
beforeEach(() => {
  ahora = 1_000;
  pedidos = [];
  vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => pedidos.push(f));
  vi.spyOn(performance, "now").mockImplementation(() => ahora);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la fiesta de quien ganó en el celular", () => {
  it("baila un rato, se queda quieta sin pedir ni un cuadro más, y un toque la sigue desde donde quedó", () => {
    const pintar = vi.fn();
    const b = bailar({ pintar, nace: ahora, esta: () => true, tapada: () => false });
    correr(BAILA_MS + 100);
    const quedo = pintar.mock.calls.at(-1)?.[0] as number;
    pintar.mockClear();
    expect(correr(60_000)).toBeLessThanOrEqual(1);
    expect(pintar).not.toHaveBeenCalled();
    expect(b.ahora()).toBeCloseTo(quedo, 0);
    b.volver();
    correr(200);
    expect(pintar.mock.calls[0]?.[0]).toBeCloseTo(quedo, 0);
  });

  it("después de la entrada va a la mitad de los cuadros", () => {
    const pintar = vi.fn();
    bailar({ pintar, nace: ahora, esta: () => true, tapada: () => false });
    correr(5_000);
    const entrada = pintar.mock.calls.length;
    pintar.mockClear();
    correr(5_000);
    expect(pintar.mock.calls.length).toBeLessThan(entrada * 0.6);
  });

  it("tapada por el juego no se dibuja, y al destaparse baila entera", () => {
    const pintar = vi.fn();
    let tapada = true;
    bailar({ pintar, nace: ahora, esta: () => true, tapada: () => tapada });
    correr(BAILA_MS * 2);
    expect(pintar).not.toHaveBeenCalled();
    tapada = false;
    correr(1_000);
    expect(pintar).toHaveBeenCalled();
  });

  it("si ya no está en la página, termina", () => {
    const pintar = vi.fn();
    let esta = true;
    const b = bailar({ pintar, nace: ahora, esta: () => esta, tapada: () => false });
    correr(100);
    esta = false;
    correr(100);
    pintar.mockClear();
    b.volver();
    expect(correr(1_000)).toBe(0);
    expect(pintar).not.toHaveBeenCalled();
  });
});
