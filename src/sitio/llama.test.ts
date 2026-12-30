// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { TEXTOS_COSTOS } from "../costos-textos";
import { TEXTOS_DE_LOS_TERMINOS } from "../confirmado/textos-terminos";
import { paginaNueva, PAGINAS } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** Dónde está la llama que acompaña en las páginas: una por página como mucho, y nunca en lugar del logo. */
const es: Record<string, unknown> = { ...T.es, ...TEXTOS_COSTOS.es, ...TEXTOS_DE_LOS_TERMINOS.es, ...TEXTOS_SITIO.es };
const pagina = (archivo: string): Document => {
  const html = paginaNueva(archivo, readFileSync(resolve(archivo === "404.html" ? "public/404.html" : archivo), "utf8"), { VITE_SITIO_NUEVO: "1" }, es);
  if (html === null) throw new Error(`${archivo} no tiene su cara nueva`);
  return new DOMParser().parseFromString(html, "text/html");
};
const llamas = (d: Document): Element[] => [...d.querySelectorAll(".llg-svg")];

describe("la llama que acompaña", () => {
  it.each([["404.html", "preocupa", "s-no-abre"], ["confirmar.html", "preocupa", "s-no-abre"], ["historia.html", "saluda", "nota s-con-llama"], ["index.html", "festeja", "s-escenario"]])("%s: %s", (archivo, pose, donde) => {
    const [una, ...mas] = llamas(pagina(archivo));
    expect(mas).toEqual([]);
    expect([una?.getAttribute("data-pose"), una?.parentElement?.className]).toEqual([pose, donde]);
  });

  it("ninguna página lleva más de una", () => {
    for (const archivo of ["index.html", ...Object.keys(PAGINAS)]) expect(llamas(pagina(archivo)).length, archivo).toBeLessThan(2);
  });

  it("en Historia va donde se cuenta la llama", () => {
    expect(llamas(pagina("historia.html"))[0]?.nextElementSibling?.getAttribute("data-i")).toBe("hiLlamaT");
  });
});

describe("la del final de la portada", () => {
  let miran: { el: Element; ver: (si: boolean) => void }[] = [];
  beforeEach(() => {
    vi.resetModules();
    miran = [];
    document.body.replaceChildren(document.importNode(llamas(pagina("index.html"))[0] as Element, true));
  });
  afterEach(() => vi.unstubAllGlobals());
  const pedida = (): string | null | undefined => document.querySelector("image")?.getAttribute("href");

  it("pide su imagen recién al acercarse, y es una que existe", async () => {
    vi.stubGlobal("IntersectionObserver", class {
      constructor(readonly avisa: (v: object[]) => void) {}
      observe(el: Element): void { miran.push({ el, ver: (si) => this.avisa([{ isIntersecting: si, target: el }]) }); }
      unobserve(): void {}
    });
    await import("./llama-al-acercarse");
    expect([miran.length, pedida()]).toEqual([1, null]);
    miran[0]?.ver(false);
    expect(pedida()).toBeNull();
    miran[0]?.ver(true);
    expect(pedida()).toMatch(/^\/llama\/festeja\.webp\?v=[0-9a-f]{6}$/);
    expect(existsSync(`public${pedida()?.split("?")[0]}`)).toBe(true);
  });

  it("en un navegador que no avisa baja igual, y lo que diga la página no sale nunca de su carpeta", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    document.querySelector("image")?.setAttribute("data-llama", "../../otro.sitio/x?a=1#b");
    await import("./llama-al-acercarse");
    const url = new URL(pedida() ?? "", "https://ejemplo.test/");
    expect([url.origin, url.pathname.split("/").length, url.pathname.startsWith("/llama/"), url.hash]).toEqual(["https://ejemplo.test", 3, true, ""]);
  });
});
