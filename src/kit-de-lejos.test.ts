// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";
import { ponerLaHojaDeLaPuerta } from "./kit-de-lejos";
import { paginaDeSiempre, paginaNueva } from "./sitio/en-el-build";
import { TEXTOS_SITIO } from "./sitio/textos";

vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));

/** Lo que se imprime para la mesa y la puerta, con la cara nueva. Se lee la página que se publica. */
const html = readFileSync("sorteo-para-meetup.html", "utf8"), css = readFileSync("src/kit-de-lejos.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

beforeEach(() => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").querySelector("#kit-tarjetas")?.outerHTML ?? "";
});
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.className = "";
  document.documentElement.removeAttribute("lang");
  delete document.documentElement.dataset.kitPrint;
});

describe("en la página tal como se arma", () => {
  it("la guía trae la hoja de la puerta, y cada regla de papel encuentra lo suyo", async () => {
    const env = { VITE_SITIO_NUEVO: "1" };
    const armada = new DOMParser().parseFromString(paginaNueva("sorteo-para-meetup.html", html, env, { ...T.es, ...TEXTOS_SITIO.es }) ?? paginaDeSiempre(html, "sorteo-para-meetup.html"), "text/html");
    document.body.className = armada.body.className;
    document.body.innerHTML = armada.body.innerHTML;
    vi.stubEnv("VITE_SITIO_NUEVO", "1");
    window.print = vi.fn();
    await import("./kit-organizador");
    await vi.waitFor(() => expect(document.querySelector('[data-kit-print="door"]')).not.toBeNull(), { timeout: 20_000 });
    document.querySelector<HTMLButtonElement>('[data-kit-print="door"]')?.click();
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset.kitPrint).toBe("door");
    const papel = css.split("@media print {")[1] ?? "";
    const reglas = [...papel.matchAll(/(?:^|})\s*([^{}]+)\{/g)].map((m) => (m[1] ?? "").trim()).filter(Boolean);
    expect(reglas.length).toBeGreaterThan(20);
    for (const regla of reglas) {
      // Lo que es de un idioma se mira con la página en ese idioma.
      document.documentElement.lang = /html\[lang="(\w+)"\]/.exec(regla)?.[1] ?? "es";
      expect(document.querySelector(regla), regla).not.toBeNull();
    }
  });
});

describe("la hoja de la puerta", () => {
  it("es una tarjeta más, con el mismo QR sin tocar, y se imprime con su botón", () => {
    const imprimir = vi.fn();
    ponerLaHojaDeLaPuerta(imprimir);
    ponerLaHojaDeLaPuerta(imprimir);
    expect(document.querySelectorAll(".kit-puerta")).toHaveLength(1);
    expect(document.querySelector(".kit-puerta .kit-card-qr")?.innerHTML).toBe(document.querySelector(".kit-card .kit-card-qr")?.innerHTML);
    const boton = document.querySelector<HTMLButtonElement>('[data-kit-print="door"]');
    expect([...(boton?.children ?? [])].map((s) => [s.getAttribute("lang"), s.textContent])).toEqual([["es", "Imprimir para la puerta"], ["en", "Print for the door"]]);
    boton?.click();
    expect(imprimir.mock.calls).toEqual([["door"]]);
  });

  it("solo baja con la cara nueva, y sus reglas valen solo en papel y con ella", () => {
    expect(readFileSync("src/kit-organizador.ts", "utf8")).toContain('if (import.meta.env.VITE_SITIO_NUEVO === "1") void cargaOpcional(import("./kit-de-lejos")');
    const [pantalla = "", papel = ""] = css.split("@media print {");
    expect(pantalla.trim()).toBe(".kit-puerta { display: none; }");
    for (const [, regla = ""] of papel.matchAll(/(?:^|})\s*([^{}]+)\{/g)) for (const parte of regla.split(/,(?![^(]*\))/)) expect(parte).toMatch(/body\.kit-lejos|\.kit-puerta/);
  });

  it("el premio se escribe una sola vez, en el idioma de la página", () => {
    ponerLaHojaDeLaPuerta(vi.fn());
    const papel = css.split("@media print {")[1] ?? "";
    const deQuien = [...papel.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? "").trim(), m[2] ?? ""] as const).filter(([, dice]) => /display:/.test(dice));
    // Las dos partes del cartel traen su renglón: se ve el de la última regla que le toca, que pesa más.
    const seVen = (): (string | undefined)[] => [...document.querySelectorAll<HTMLElement>(".kit-puerta .kit-prize")]
      .filter((r) => !/display: none/.test(deQuien.filter(([regla]) => r.matches(regla)).at(-1)?.[1] ?? "")).map((r) => r.closest<HTMLElement>("[lang]:not(html)")?.lang);
    for (const lang of ["es", "en"]) {
      document.documentElement.lang = lang;
      expect(seVen(), lang).toEqual([lang]);
    }
  });

  it("todo sale en negro sobre blanco, con el QR grande y sin nada encima", () => {
    expect([...new Set(css.match(/#[0-9a-f]{3,6}\b/gi))].sort()).toEqual(["#000", "#fff"]);
    expect(css).not.toMatch(/gradient|opacity|filter|overflow:\s*hidden/);
    const lados = [...css.matchAll(/\.kit-card-qr img \{ width: (\d+)mm; height: (\d+)mm;/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(lados).toEqual([[78, 78], [128, 128]]);
  });
});
