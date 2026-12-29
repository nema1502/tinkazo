// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fijarElTema } from "./tema-forzado";

/**
 * La portada tiene la misma captura con dos versiones que las páginas de lectura: el `<source>` claro y el `img`
 * oscuro. Con `?theme=` la herramienta tiene que dejarla con la versión del tema, no con la del sistema.
 */

const HERO = `<a class="hero-shot"><picture>
  <source srcset="/juegos/race-light.webp" media="(prefers-color-scheme: light)" />
  <img src="/juegos/race.webp" width="900" height="506" alt="" />
</picture></a>`;

beforeEach(() => {
  document.body.innerHTML = HERO;
  delete document.documentElement.dataset.theme;
});

describe("el tema forzado en la captura de la portada", () => {
  it("claro: la imagen pasa a la versión clara y el source ya no decide", () => {
    fijarElTema("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(document.querySelector("picture source")).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("/juegos/race-light.webp");
  });

  it.each(["light", "dark"])("al fijar %s conserva los tamaños de la tarjeta", (tema) => {
    const opciones = (t: string) => `/mundos/sapo${t}.webp?v=a 800w, /mundos/sapo-chica${t}.webp?v=b 400w`;
    document.body.innerHTML = `<picture>
      <source media="(prefers-color-scheme: light)" sizes="156px" srcset="${opciones("-light")}">
      <source sizes="156px" srcset="${opciones("")}">
      <img src="/mundos/sapo.webp?v=a">
    </picture>`;
    fijarElTema(tema);
    const img = document.querySelector("img")!;
    expect(img.srcset).toBe(opciones(tema === "light" ? "-light" : ""));
    expect(img.sizes).toBe("156px");
    expect(document.querySelector("source")).toBeNull();
  });

  it("oscuro: queda la imagen de base y sin source", () => {
    fijarElTema("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.querySelector("picture source")).toBeNull();
    expect(document.querySelector("img")?.getAttribute("src")).toBe("/juegos/race.webp");
  });

  it("sin tema forzado, o con uno que no existe, no toca nada", () => {
    fijarElTema(null);
    fijarElTema("sepia");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.querySelector("picture source")).not.toBeNull();
  });

  it.each([
    ["light", true, "alto-light"], ["light", false, "ancho-light"], ["dark", true, "alto"], ["dark", false, "ancho"],
  ] as const)("con una foto parada y otra acostada, en %s va la de ese tema y la de esta pantalla (celular: %s)", async (tema, celular, cual) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(max-width: 760px)" ? celular : false }));
    const { mundo } = await import("./sitio/piezas");
    document.body.innerHTML = mundo("race");
    fijarElTema(tema);
    vi.unstubAllGlobals();
    expect(document.querySelectorAll("picture source")).toHaveLength(0);
    expect(document.querySelector("img")?.getAttribute("src")).toBe(`/mundos/race-${cual}.webp`);
  });

  it.each([
    ["light", "min-resolution", "nitida-light"], ["dark", "min-resolution", "nitida"], ["light", "min-width: 761px", "grande-light"], ["dark", "min-width: 761px", "grande"],
    ["light", "orientation: portrait", "nitida-light"], ["dark", "orientation: portrait", "nitida"],
  ] as const)("en %s, donde la foto común se estiraría (%s) va la grande", async (tema, pantalla, cual) => {
    // El sistema está en el otro tema: una medida que todavía lo nombre no entra.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.split(", ").some((una) => una.includes(pantalla) && !una.includes("prefers-color-scheme")) }));
    const { mundo } = await import("./sitio/piezas");
    document.body.innerHTML = mundo("race");
    fijarElTema(tema);
    vi.unstubAllGlobals();
    expect(document.querySelector("img")?.getAttribute("src")).toBe(`/mundos/race-${cual}.webp`);
  });

  it.each(["light", "dark"] as const)("en %s, la foto que en el celular no se muestra queda en su punto vacío, entero", async (tema) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(max-width: 759px)" }));
    const { mundoAtras } = await import("./sitio/piezas");
    document.body.innerHTML = mundoAtras("race", { soloAncho: true });
    const vacio = document.querySelector("source")?.getAttribute("srcset") ?? "";
    fijarElTema(tema);
    vi.unstubAllGlobals();
    expect(vacio).toMatch(/^data:image\/gif;base64,[\w/+]{40,}$/);
    // En claro va la foto clara: su celular no tiene un punto aparte.
    expect(document.querySelector("img")?.getAttribute("src")).toBe(tema === "dark" ? vacio : "/mundos/race-chica-light.webp");
  });

  it("la herramienta lo usa con la captura de la portada, y las páginas de lectura el mismo", () => {
    const main = readFileSync("src/main.ts", "utf8");
    expect(main).toMatch(/import \{ fijarElTema \} from "\.\/tema-forzado"/);
    expect(main).toMatch(/fijarElTema\(themeParam\)/);
    const pagina = readFileSync("src/pagina.ts", "utf8");
    expect(pagina).toMatch(/from "\.\/tema-forzado"/);
  });
});
