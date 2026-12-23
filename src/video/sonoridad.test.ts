import { describe, expect, it } from "vitest";
import { limitar, nivelar, PICO, sonoridad, SONORIDAD } from "./sonoridad";

const F = 48_000;
const tono = (hz: number, fuerza: (t: number) => number, segundos = 3): Float32Array => Float32Array.from({ length: segundos * F }, (_, i) => fuerza(i / F) * Math.sin((2 * Math.PI * hz * i) / F));

describe("la sonoridad del video", () => {
  it("mide lo que dice la norma: un tono de 997 Hz a tope en un canal son -3 LUFS, y en los dos, 0", () => {
    expect(sonoridad([tono(997, () => 1)], F)).toBeCloseTo(-3.01, 1);
    const x = tono(997, () => 0.1);
    expect(sonoridad([x, x], F)).toBeCloseTo(-20, 1);
  });

  it("no cuenta el silencio, y sin nada que oír no inventa un número", () => {
    const x = tono(997, (t) => (t < 1.5 ? 0.1 : 0));
    expect(sonoridad([x, x], F)).toBeGreaterThan(-20.7);
    expect(sonoridad([new Float32Array(F)], F)).toBe(-Infinity);
  });

  it("lleva a la sonoridad de las redes algo flojo con golpes sueltos, sin pasarse del pico", () => {
    const x = tono(440, (t) => (t % 0.5 < 0.05 ? 0.8 : 0.06)), y = Float32Array.from(x);
    nivelar([x, y], F);
    expect(Math.abs(sonoridad([x, y], F) - SONORIDAD)).toBeLessThan(1);
    expect(x.reduce((a, v) => Math.max(a, Math.abs(v)), 0)).toBeLessThanOrEqual(PICO + 1e-6);
  });

  it("al limitar, lo que no se pasa queda como estaba", () => {
    const x = tono(440, () => 0.3), antes = Float32Array.from(x);
    limitar([x], F, 0.8);
    expect(x).toEqual(antes);
  });
});
