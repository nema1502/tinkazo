// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { Compas } from "../ui/espera-viva/compas";
import { llevarAlCompas, VIAJE } from "./al-compas";

interface Animada {
  animationName: string;
  playbackRate: number;
  startTime: number;
  effect: { getComputedTiming: () => { duration: number } };
}
const animada = (animationName: string, duration: number): Animada => ({ animationName, playbackRate: 1, startTime: 1234, effect: { getComputedTiming: () => ({ duration }) } });
const caja = (...a: Animada[]): Element => Object.assign(document.createElement("div"), { getAnimations: () => a as unknown as Animation[] });
const compas = (desde: number): Compas => ({ desde, pulsoMs: 545.5, pulsosPorFrase: 8 });
/** A cuántos ms de un comienzo de vuelta cae la hora `t`. */
const corrido = (a: Animada, t: number, vuelta: number): number => {
  const f = (((t - a.startTime) % vuelta) + vuelta) % vuelta;
  return Math.min(f, vuelta - f);
};

describe("lo que rebota en la espera va con la música", () => {
  it("cada vuelta dura pulsos enteros y empieza en el bombo, y lo demás no se toca", () => {
    const brinca = animada("mi-brinco", 460), respira = animada("mi-respira", 1500), camino = animada("mi-anda", 28_000);
    llevarAlCompas(caja(brinca, respira, camino), compas(10_000));
    expect(460 / brinca.playbackRate).toBeCloseTo(545.5);
    expect(1500 / respira.playbackRate).toBeCloseTo(1091);
    expect(corrido(brinca, 10_000, 545.5)).toBeLessThan(0.01);
    expect(corrido(respira, 10_000, 1091)).toBeLessThan(0.01);
    // Ya venía andando: no espera quieta a que llegue el pulso.
    expect(brinca.startTime).toBeLessThan(0);
    expect([camino.playbackRate, camino.startTime]).toEqual([1, 1234]);
  });

  it("no se reacomoda por unos milésimos, y sí cuando la música cambia de lugar. Sin música no hace nada", () => {
    const a = animada("mi-brinco", 460), c = caja(a);
    llevarAlCompas(c, null);
    expect(a.playbackRate).toBe(1);
    llevarAlCompas(c, compas(10_000));
    const antes = a.startTime;
    llevarAlCompas(c, compas(10_000 + 545.5 * 4 + 9));
    expect(a.startTime).toBe(antes);
    llevarAlCompas(c, compas(10_200));
    expect(corrido(a, 10_200, 545.5)).toBeLessThan(0.01);
  });

  it("las animaciones que sigue existen en la espera, y el viaje se busca donde de verdad se dibuja", () => {
    expect(readFileSync("src/ui/espera-viva/micro/index.ts", "utf8")).toContain(`class="${VIAJE.slice(1)}"`);
    const css = readFileSync("src/ui/espera-viva/micro/micro.css", "utf8");
    for (const n of ["mi-brinco", "mi-carga", "mi-respira"]) expect(css).toContain(`@keyframes ${n} `);
  });
});
