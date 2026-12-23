// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import { AIRE_DEL_LUGAR } from "../../personajes/tonos";
import { TOPE } from "./acomodar";
import type { Persona } from "./lista";
import { aireDeLaFila, montarPublico, type Publico } from "./publico";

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

  it("las filas de atrás se pierden de a poco en el aire, de noche y de día, y nunca del todo", () => {
    for (const noche of [true, false]) {
      const lejos = [0, 1, 2, 3, 4].map((f) => Number(new Map(aireDeLaFila(f, noche)).get("--fig-lejos")));
      expect(lejos[0]).toBe(0);
      expect([...lejos].sort((a, b) => a - b)).toEqual(lejos);
      expect(new Set(lejos).size).toBe(5);
      expect(Number(new Map(aireDeLaFila(40, noche)).get("--fig-lejos"))).toBeLessThan(1);
    }
  });

  it("solo se pierde abajo la gente de atrás: a nadie se le corta el gorro ni las manos que salen de su cuadro", () => {
    const [, difumina = ""] = /\.mu-f svg\.fig \{ mask: ([^}]*);/.exec(readFileSync("src/ui/mundo/mundo.css", "utf8")) ?? [];
    expect(difumina).toMatch(/ no-clip$/);
    expect(difumina).toContain("repeat-x");
    // En la primera fila, que está a cero, todo el cuadro queda lleno. Desde la segunda ya se pierde.
    expect(difumina).toContain("#000 calc(100% - 20% * min(1, var(--fig-lejos, 0) * 9))");
  });

  it("cambia de aire con el tema", async () => {
    publico.pintar(gente(3));
    const antes = figuras()[0]?.style.getPropertyValue("--fig-aire");
    expect(antes).toBe(AIRE_DEL_LUGAR.dia);
    document.body.toggleAttribute("data-mu-noche", true);
    await Promise.resolve();
    expect(figuras()[0]?.style.getPropertyValue("--fig-aire")).toBe(AIRE_DEL_LUGAR.noche);
  });
});
