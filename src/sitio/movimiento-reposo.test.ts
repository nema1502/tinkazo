// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { gente, papelitos } from "./piezas";

beforeEach(() => {
  vi.resetModules();
  document.head.innerHTML = `<style>${readFileSync("src/sitio/piezas.css", "utf8")}</style>`;
  document.body.innerHTML = `<header class="s-cab"><span class="wm-llama"><svg></svg></span></header>
    <div class="s-portada">${gente([2, 2])}<div class="s-tele">${papelitos(4)}</div><span class="s-premio"><svg class="pv"><g class="pv-parpados"></g></svg></span></div>`;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const state = (selector: string) => getComputedStyle(document.querySelector(selector)!).animationPlayState;

it("al volver a la pestaña solo se reanudan las piezas a la vista", async () => {
  const views = new Map<Element, (visible: boolean) => void>();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(readonly notify: (entries: object[]) => void) {}
    observe(target: Element): void { views.set(target, (isIntersecting) => this.notify([{ target, isIntersecting }])); }
  });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  await import("./movimiento");
  for (const [target, show] of views) show(!target.matches(".s-tele, .s-premio"));
  expect(state(".s-papelitos i")).toBe("paused");
  expect(state(".pv-parpados")).toBe("paused");
  expect(state(".s-p")).not.toBe("paused");
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  views.get(document.querySelector(".s-tele")!)?.(true);
  for (const selector of [".s-p", ".s-papelitos i", ".wm-llama svg"]) expect(state(selector)).toBe("paused");
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(state(".s-papelitos i")).not.toBe("paused");
  expect(state(".pv-parpados")).toBe("paused");
});

it.each([2, 8, undefined])("sin observador, con %s GB, conserva el frente y limita el fondo solo con poca memoria", async (deviceMemory) => {
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.stubGlobal("navigator", { deviceMemory, hardwareConcurrency: 8 });
  await import("./movimiento");
  expect(state('[data-fila="0"] .s-p')).not.toBe("paused");
  expect(state('[data-fila="1"] .s-p') === "paused").toBe(deviceMemory === 2);
  expect(state(".s-papelitos i:nth-child(2)") === "paused").toBe(deviceMemory === 2);
});
