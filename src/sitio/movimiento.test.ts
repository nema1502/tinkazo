// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { premio, premiosAlAcercarse } from "./piezas";

/** Las imágenes de los premios de la portada bajan recién cuando están por verse. */
let miran: { el: Element; ver: (si: boolean) => void }[];
const pedidas = (): (string | null)[] => [...document.querySelectorAll("image")].map((i) => i.getAttribute("href"));

beforeEach(() => {
  vi.resetModules();
  miran = [];
  document.body.innerHTML = premiosAlAcercarse(premio("torta") + premio("termo"));
});
afterEach(() => vi.unstubAllGlobals());

describe("los premios de la portada", () => {
  it("cada uno pide su imagen al acercarse, y el que nunca se ve no la pide", async () => {
    vi.stubGlobal("IntersectionObserver", class {
      constructor(readonly avisa: (v: object[]) => void) {}
      observe(el: Element): void { miran.push({ el, ver: (si) => this.avisa([{ isIntersecting: si, target: el }]) }); }
      unobserve(el: Element): void { miran = miran.filter((m) => m.el !== el); }
    });
    await import("./movimiento");
    expect(miran.map((m) => m.el.className)).toEqual(["s-premio", "s-premio"]);
    expect(pedidas()).toEqual([null, null, null, null]);
    miran[1]?.ver(false);
    expect(pedidas()).toEqual([null, null, null, null]);
    miran[0]?.ver(true);
    expect(pedidas().map((h) => h?.split("?")[0])).toEqual(["/premios/torta.webp", "/premios/torta.webp", undefined, undefined]);
    expect(miran.map((m) => m.el)).toEqual([document.querySelectorAll(".s-premio")[1]]);
  });

  it("en un navegador que no avisa, bajan todas", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    await import("./movimiento");
    expect(pedidas().every((h) => h?.startsWith("/premios/"))).toBe(true);
  });
});
