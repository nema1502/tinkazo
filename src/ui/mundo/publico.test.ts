// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import { TOPE } from "./acomodar";
import type { Persona } from "./lista";
import { montarPublico, tonosDeLaFila, type Publico } from "./publico";

const gente = (n: number): Persona[] => Array.from({ length: n }, (_, i) => ({ nombre: `Persona ${i}`, dice: `Persona ${i}`, veces: 1, clave: clave(`Persona ${i}`) }));

let caja: HTMLElement;
let publico: Publico;
const tocarSinNadie = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined }));
  caja = document.createElement("div");
  Object.defineProperties(caja, { clientWidth: { value: 672 }, clientHeight: { value: 176 } });
  document.body.replaceChildren(caja);
  publico = montarPublico(caja, { seVe: () => true, alTocarSinNadie: tocarSinNadie });
});
afterEach(() => {
  publico.soltar();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.removeAttribute("data-mu-noche");
});
const figuras = (): HTMLElement[] => [...caja.querySelectorAll<HTMLElement>(".mu-f")];
const dicho = (): string | undefined => caja.querySelector(".mu-globo")?.textContent ?? undefined;

describe("la gente sobre la tecla", () => {
  it("con veinticinco están todas, y con 2.000 la página no tiene más dibujos que con sesenta", () => {
    publico.pintar(gente(25));
    expect(figuras()).toHaveLength(25);
    const cara = parseFloat(figuras().at(-1)?.style.width ?? "0");
    publico.pintar(gente(2000));
    expect(figuras().length).toBeGreaterThan(30);
    expect(figuras().length).toBeLessThanOrEqual(TOPE);
    // Las caras apenas se achican: se reconocen igual.
    expect(parseFloat(figuras().at(-1)?.style.width ?? "0")).toBeGreaterThan(cara * 0.7);
  });

  it("a quien se toca en la lista dice su nombre, aunque no se viera: pasa adelante", () => {
    publico.pintar(gente(2000));
    const cuantas = figuras().length;
    publico.nombrar("Persona 3");
    expect(dicho()).toBe("Persona 3");
    expect(figuras()).toHaveLength(cuantas);
    vi.advanceTimersByTime(2000);
    expect(dicho()).toBeUndefined();
    publico.nombrar("Nadie");
    expect(dicho()).toBeUndefined();
  });

  it("sin nadie se asoman unas pocas, y tocarlas trae a la gente", () => {
    publico.pintar([]);
    expect(caja.classList.contains("mu-asoma")).toBe(true);
    expect(figuras()).toHaveLength(5);
    caja.click();
    expect(tocarSinNadie).toHaveBeenCalledOnce();
    publico.pintar(gente(2));
    expect(caja.classList.contains("mu-asoma")).toBe(false);
    expect(figuras()).toHaveLength(2);
  });

  it("las filas de atrás se pierden de a poco en el aire, de noche y de día", () => {
    const luz = (fila: number, noche: boolean): number => {
      const color = tonosDeLaFila(fila, noche)[0]?.[1] ?? "";
      return [1, 3, 5].reduce((s, i) => s + parseInt(color.slice(i, i + 2), 16), 0);
    };
    for (const noche of [true, false]) {
      const luces = [0, 1, 2, 3, 4].map((f) => luz(f, noche));
      expect([...luces].sort((a, b) => b - a)).toEqual(luces);
      expect(new Set(luces).size).toBe(5);
    }
    expect(tonosDeLaFila(0, true)[0]).toEqual(["--fig", "#f6efe2"]);
  });

  it("cambia de tonos con el tema", async () => {
    publico.pintar(gente(3));
    const antes = figuras()[0]?.style.getPropertyValue("--fig-medio");
    document.body.toggleAttribute("data-mu-noche", true);
    await Promise.resolve();
    expect(figuras()[0]?.style.getPropertyValue("--fig-medio")).not.toBe(antes);
  });
});
