// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";
import type { Persona } from "./lista";

/** Los retratos están todos hechos: lo que se mira es cuántos lienzos quedan en la página. */
const listo = vi.hoisted(() => ({ r: null as HTMLCanvasElement | null, llegan: [] as ((r: (HTMLCanvasElement | null)[]) => void)[] }));
vi.mock("../../personajes/retrato", () => ({ retratoListo: () => listo.r, retratoDeLaLista: () => listo.r, hayRetratos: () => true, pedirRetratos: () => new Promise((f) => listo.llegan.push(f as never)), cuandoSePuede: () => undefined, alDejarlos: () => undefined }));
const { montarGente } = await import("./gente");

let mirar: (que: { target: Element; isIntersecting: boolean }[]) => void = () => undefined;
let gente: ReturnType<typeof montarGente>;
const personas: Persona[] = Array.from({ length: 300 }, (_, i) => ({ nombre: `Persona ${i}`, dice: `Persona ${i}`, veces: 1, clave: clave(`Persona ${i}`) }));

beforeEach(() => {
  listo.r = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("IntersectionObserver", class {
    constructor(f: typeof mirar) {
      mirar = f;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html").body.innerHTML;
  const hoja = document.createElement("div"), seccion = document.createElement("section");
  document.body.append(hoja, seccion);
  gente = montarGente(hoja, seccion, { alTocar: () => undefined, alLlegar: () => undefined });
  gente.pintar(personas);
});
afterEach(() => {
  gente.soltar();
  vi.unstubAllGlobals();
});

it("con una lista larga hay un lienzo por cada renglón a la vista, y no uno por cada persona que pasó", () => {
  const lis = [...document.querySelectorAll("#mundo-renglones > li")], ven = (de: number, a: number, si: boolean): void => mirar(lis.slice(de, a).map((target) => ({ target, isIntersecting: si })));
  expect(lis).toHaveLength(300);
  for (let i = 0; i < 300; i += 20) {
    ven(i, i + 20, true);
    if (i) ven(i - 20, i, false);
  }
  expect(document.querySelectorAll("#mundo-renglones canvas")).toHaveLength(20);
  // Quien se fue de la vista queda con su figura, y al volver tiene su retrato.
  expect(lis[0]?.querySelector("svg.fig")).not.toBeNull();
  ven(0, 20, true);
  expect(lis[0]?.querySelector("canvas")).not.toBeNull();
});

it("el retrato que llega tarde no se cuelga en un renglón que ya se fue de la vista", async () => {
  const lis = [...document.querySelectorAll("#mundo-renglones > li")], hecho = listo.r, ven = (de: number, a: number, si: boolean): void => mirar(lis.slice(de, a).map((target) => ({ target, isIntersecting: si })));
  listo.r = null;
  listo.llegan = [];
  for (let i = 0; i < 300; i += 20) {
    ven(i, i + 20, true);
    if (i) ven(i - 20, i, false);
  }
  expect(listo.llegan.length).toBeGreaterThanOrEqual(300);
  for (const f of listo.llegan) f([hecho]);
  await Promise.resolve();
  await Promise.resolve();
  expect(document.querySelectorAll("#mundo-renglones canvas")).toHaveLength(20);
  // Al volver ya está hecho, y se ve.
  listo.r = hecho;
  ven(0, 20, true);
  expect(lis[0]?.querySelector("canvas")).not.toBeNull();
});
