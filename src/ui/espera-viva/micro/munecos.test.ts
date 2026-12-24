// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../../personajes/lista";

/** Los muñecos en las ventanillas: hasta que llega el de cada quien se ve su sombra. Si demora demasiado va su figura en color, y así nadie cambia dos veces sin motivo. */
const hechos = vi.hoisted(() => new Map<string, HTMLCanvasElement>());
const pide = vi.hoisted(() => vi.fn());
const aparato = vi.hoisted(() => ({ puede: true, webgl: true, lento: false }));
vi.mock("../../../games/webgl", () => ({ hasWebGL: () => aparato.webgl }));
vi.mock("../../../personajes/retrato", () => ({ copiaDelRetrato: (k: string | null) => (k !== null && hechos.has(k) ? retrato() : null), hayRetratos: () => aparato.puede, seDejaron: () => aparato.lento, pedirRetratos: pide }));
const { SIN_MUNECO_MS, montarViaje } = await import("./index");

const NOMBRES = Array.from({ length: 12 }, (_, i) => `Persona${i} Apellido${i}`), claves = clavesDeLista(NOMBRES);
const retrato = (): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: 128, height: 128, className: "fig" });
let viaje: ReturnType<typeof montarViaje>;

beforeEach(() => {
  vi.useFakeTimers();
  hechos.clear();
  pide.mockClear();
  Object.assign(aparato, { puede: true, webgl: true, lento: false });
  window.matchMedia = (() => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
  document.body.innerHTML = `<div class="espera"></div>`;
});
afterEach(() => {
  viaje.soltar();
  vi.useRealTimers();
});
const montar = (): void => {
  viaje = montarViaje(document.querySelector(".espera") as HTMLElement, { ronda: 25_000_000, nombres: NOMBRES });
  viaje.faltan(20);
};
const quieto = (): void => void (window.matchMedia = ((q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined })) as never);
const enLasVentanillas = (que: string): number => document.querySelectorAll(`.mi-gente > ${que}`).length;
/** Las sombras son un solo trazo. Una figura tiene muchos. */
const sombras = (): number => [...document.querySelectorAll(".mi-gente[data-de] > svg.fig")].filter((f) => f.children.length === 1).length;
const figuras = (): number => enLasVentanillas("svg.fig") - sombras();

describe("los muñecos en el micro", () => {
  it("mientras no llegan se ve la sombra de cada quien, y se piden los primeros que van a pasar", () => {
    montar();
    expect(sombras()).toBeGreaterThan(4);
    expect(figuras()).toBe(0);
    expect(enLasVentanillas("canvas")).toBe(0);
    expect(pide).toHaveBeenCalledTimes(1);
    expect(pide).toHaveBeenCalledWith(claves.slice(0, 5));
  });

  it("con todos hechos, cada quien va con el suyo, y la llama sigue al volante", () => {
    for (const k of claves) if (k) hechos.set(k, retrato());
    montar();
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
    expect(enLasVentanillas(".mi-llama")).toBeGreaterThan(0);
  });

  it("si a alguien le falta el suyo, los demás van con su muñeco y de ese se ve la sombra", () => {
    for (const k of claves.slice(1)) if (k) hechos.set(k, retrato());
    montar();
    expect(enLasVentanillas("canvas")).toBeGreaterThan(3);
    expect(sombras()).toBeGreaterThan(0);
    expect(figuras()).toBe(0);
    expect([...document.querySelectorAll(".mi-gente > svg.fig")].every((f) => f.parentElement?.dataset.de === "0")).toBe(true);
  });

  it("los que llegan después entran cuando el viaje sigue", async () => {
    montar();
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("si demoran demasiado, nadie se queda en sombra: cada quien va en color, y su muñeco igual entra cuando llega", async () => {
    const suya = claves[0] as string;
    hechos.set(suya, retrato());
    montar();
    await vi.advanceTimersByTimeAsync(SIN_MUNECO_MS + 1_000);
    expect(sombras()).toBe(0);
    expect(figuras()).toBeGreaterThan(3);
    // Quien ya tenía su muñeco sigue con él.
    expect(document.querySelector(".mi-gente[data-de=\"0\"] > canvas")).not.toBeNull();
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("si llegan a los pocos segundos, cada quien cambia una sola vez: de la sombra a su muñeco, sin pasar por la figura", async () => {
    montar();
    for (let t = 0; t < 5_000; t += 250) {
      await vi.advanceTimersByTimeAsync(250);
      expect(figuras()).toBe(0);
    }
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("quien se está asomando también cambia cuando llega su muñeco", async () => {
    montar();
    const asoma = (): Element | null | undefined => document.querySelector(".mi-asoma")?.firstElementChild;
    expect(asoma()?.children).toHaveLength(1);
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(asoma()).toBeInstanceOf(HTMLCanvasElement);
  });

  it("con menos movimiento también entran cuando llegan, aunque ahí nada se mueva", async () => {
    quieto();
    montar();
    await vi.advanceTimersByTimeAsync(500);
    expect(sombras()).toBeGreaterThan(4);
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("donde los muñecos no van, todos con su figura en color, y no se pide ninguno", async () => {
    Object.assign(aparato, { puede: false, webgl: false });
    montar();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(figuras()).toBeGreaterThan(4);
    expect(sombras()).toBe(0);
    expect(pide).not.toHaveBeenCalled();
  });

  it("si en el medio el aparato no puede, vuelven todos a su figura: nadie queda en sombra ni se mezclan", async () => {
    for (const k of claves.slice(0, 3)) if (k) hechos.set(k, retrato());
    montar();
    expect(enLasVentanillas("canvas")).toBeGreaterThan(0);
    Object.assign(aparato, { puede: false, lento: true });
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas")).toBe(0);
    expect(sombras()).toBe(0);
    expect(figuras()).toBeGreaterThan(4);
  });

  it("si el 3D baja con el viaje andando, primero hay sombras y se piden todos los que van: nadie viaja con su figura", async () => {
    aparato.puede = false;
    montar();
    expect(sombras()).toBeGreaterThan(4);
    expect(figuras()).toBe(0);
    expect(pide).not.toHaveBeenCalled();
    aparato.puede = true;
    await vi.advanceTimersByTimeAsync(1_100);
    expect(pide).toHaveBeenCalledTimes(1);
    expect(pide).toHaveBeenCalledWith(claves);
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("si la placa falla un momento, quien ya tenía su muñeco sigue con él y los demás esperan en sombra", async () => {
    for (const k of claves.slice(0, 3)) if (k) hechos.set(k, retrato());
    montar();
    aparato.puede = false;
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("canvas")).toBeGreaterThan(0);
    expect(sombras()).toBeGreaterThan(0);
    expect(figuras()).toBe(0);
  });
});
