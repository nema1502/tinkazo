// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deVinilo, premio, premiosAlAcercarse } from "./piezas";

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

  it("un icono pide la suya igual, de su carpeta, y el que está escondido no la pide", async () => {
    vi.stubGlobal("IntersectionObserver", class {
      constructor(readonly avisa: (v: object[]) => void) {}
      observe(el: Element): void { miran.push({ el, ver: (si) => this.avisa([{ isIntersecting: si, target: el }]) }); }
      unobserve(): void {}
    });
    document.body.innerHTML = `${deVinilo("candado")}<div hidden>${deVinilo("mal")}</div>`;
    expect(pedidas()).toEqual([null, null, null, null]);
    await import("./movimiento");
    expect(miran.map((m) => m.el.getAttribute("class"))).toEqual(["pv s-icono", "pv s-icono"]);
    miran[0]?.ver(true);
    miran[1]?.ver(false);
    expect(pedidas().map((h) => h?.split("?")[0])).toEqual(["/iconos/candado.webp", "/iconos/candado.webp", undefined, undefined]);
  });

  it("para imprimir se piden todas, también las que no se vieron", async () => {
    vi.stubGlobal("IntersectionObserver", class { observe(): void {} unobserve(): void {} });
    document.body.innerHTML += `<p class="s-asoma s-espera">Más abajo</p>`;
    await import("./movimiento");
    expect(pedidas()).toEqual([null, null, null, null]);
    dispatchEvent(new Event("beforeprint"));
    expect(pedidas().every((h) => h?.startsWith("/premios/"))).toBe(true);
    expect(document.querySelector(".s-espera")).toBeNull();
  });

  it("en un navegador que no avisa, bajan todas", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    await import("./movimiento");
    // La misma dirección que lleva el dibujo cuando no espera.
    document.body.innerHTML += premio("torta");
    expect(pedidas().slice(0, 2)).toEqual(pedidas().slice(4));
    expect(pedidas().every((h) => h?.startsWith("/premios/"))).toBe(true);
  });

  it("lo que diga la página no sale nunca de la carpeta de los premios", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    document.querySelector("image")?.setAttribute("data-dibujo", "../../otro.sitio/x?a=1#b.webp?v=1&c=2");
    await import("./movimiento");
    const url = new URL(pedidas()[0] ?? "", "https://ejemplo.test/");
    expect([url.origin, url.pathname.startsWith("/premios/"), url.pathname.split("/").length, url.hash]).toEqual(["https://ejemplo.test", true, 3, ""]);
  });
});

describe("el público de una portada", () => {
  const pedida: { src: string; onload: () => void }[] = [];
  beforeEach(() => {
    pedida.length = 0;
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.stubGlobal("Image", class { src = ""; onload = (): void => undefined; constructor() { pedida.push(this); } });
    document.documentElement.removeAttribute("data-con-gente");
    document.documentElement.style.setProperty("--grupo", 'url("/gente/grupo.webp?v=a")');
  });

  it("avisa cuando su imagen ya está: hasta ahí Safari pintaba rectángulos en las filas de atrás", async () => {
    document.body.innerHTML = '<div class="s-fila"></div>';
    await import("./movimiento");
    expect(pedida.map((i) => i.src)).toEqual(["/gente/grupo.webp?v=a"]);
    expect(document.documentElement.hasAttribute("data-con-gente")).toBe(false);
    pedida[0]?.onload();
    expect(document.documentElement.hasAttribute("data-con-gente")).toBe(true);
  });

  it("Safari devuelve la dirección escapada, y se pide igual la que existe", async () => {
    const como = "url(\\/gente\\/grupo\\.webp\\?v\\=b596aea7)";
    vi.stubGlobal("getComputedStyle", () => ({ getPropertyValue: () => como }));
    document.body.innerHTML = '<div class="s-fila"></div>';
    await import("./movimiento");
    expect(pedida.map((i) => i.src)).toEqual(["/gente/grupo.webp?v=b596aea7"]);
  });

  it("una página sin público no pide nada", async () => {
    await import("./movimiento");
    expect(pedida).toEqual([]);
  });
});
