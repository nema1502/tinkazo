// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../../personajes/lista";

/** Los muñecos en las ventanillas: el viaje usa los retratos que ya están hechos y no pide ninguno. */
const hechos = vi.hoisted(() => new Map<string, HTMLCanvasElement>());
const pide = vi.hoisted(() => vi.fn());
vi.mock("../../../personajes/retrato", () => ({ copiaDelRetrato: (k: string | null) => (k !== null && hechos.has(k) ? retrato() : null), retratoListo: (k: string | null) => hechos.get(k ?? "") ?? null, pedirRetratos: pide, prepararRetratosDe: pide }));
const { montarViaje } = await import("./index");

const NOMBRES = Array.from({ length: 12 }, (_, i) => `Persona${i} Apellido${i}`), claves = clavesDeLista(NOMBRES);
const retrato = (): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: 128, height: 128, className: "fig" });
let viaje: ReturnType<typeof montarViaje>;

beforeEach(() => {
  vi.useFakeTimers();
  hechos.clear();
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
const enLasVentanillas = (que: string): number => document.querySelectorAll(`.mi-gente > ${que}`).length;

describe("los muñecos en el micro", () => {
  it("sin retratos van las figuras, y no se pide ninguno", () => {
    montar();
    expect(enLasVentanillas("svg.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("canvas")).toBe(0);
    expect(pide).not.toHaveBeenCalled();
  });

  it("con todos hechos, cada quien va con el suyo, y la llama sigue al volante", () => {
    for (const k of claves) if (k) hechos.set(k, retrato());
    montar();
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
    expect(enLasVentanillas("svg.fig")).toBe(0);
    expect(enLasVentanillas(".mi-llama")).toBeGreaterThan(0);
  });

  it("si a alguien de los que suben le falta el suyo, van todos con su figura", () => {
    for (const k of claves.slice(0, -1)) if (k) hechos.set(k, retrato());
    montar();
    expect(enLasVentanillas("canvas")).toBe(0);
    expect(enLasVentanillas("svg.fig")).toBeGreaterThan(4);
  });

  it("los que llegan después entran cuando el viaje sigue", async () => {
    montar();
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(9000);
    expect(enLasVentanillas("canvas.fig")).toBeGreaterThan(4);
  });

  it("con menos movimiento también entran cuando llegan, aunque ahí nada se mueva", async () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    montar();
    await vi.advanceTimersByTimeAsync(500);
    expect(enLasVentanillas("svg.fig")).toBeGreaterThan(4);
    for (const k of claves) if (k) hechos.set(k, retrato());
    await vi.advanceTimersByTimeAsync(1_100);
    expect(enLasVentanillas("svg.fig")).toBe(0);
  });

  it("con menos movimiento y uno sin hacer, van todos con su figura: no se mezclan", async () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduced-motion"), addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
    for (const k of claves.slice(0, -1)) if (k) hechos.set(k, retrato());
    montar();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(enLasVentanillas("canvas")).toBe(0);
    expect(enLasVentanillas("svg.fig")).toBeGreaterThan(4);
  });
});
