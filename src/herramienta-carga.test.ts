// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Las hojas de la herramienta (`herramienta.css` y `ficha.css`) bajan recién cuando se abre la herramienta: quien entra a la
 * portada o mira el show desde el celular no las descarga. Mientras bajan, la herramienta no se ve a medio vestir (styles.css),
 * y si no llegan se muestra igual al rato.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  delete document.body.dataset.estilos;
  document.body.innerHTML = '<a id="ir" href="/#sortear">Sortear</a><a id="otro" href="/precios.html">Precios</a>';
});
afterEach(() => {
  vi.useRealTimers();
});

describe("las hojas de la herramienta", () => {
  it("main.ts no las trae de entrada: las pide al abrir la herramienta, en el orden de siempre", () => {
    const main = leer("src/main.ts");
    for (const hoja of ["herramienta.css", "ficha.css"]) expect(main).not.toContain(`import "./${hoja}"`);
    expect(main).toMatch(/if \(v === "app"\) void cargarEstilosDeLaHerramienta\(\)/);
    const estilos = leer("src/herramienta-estilos.ts");
    expect(estilos.indexOf('import "./herramienta.css";')).toBeGreaterThanOrEqual(0);
    expect(estilos.indexOf('import "./herramienta.css";')).toBeLessThan(estilos.indexOf('import "./ficha.css";'));
    expect(leer("src/herramienta-carga.ts")).toContain('import("./herramienta-estilos")');
  });

  it("mientras bajan, la herramienta no se ve, y la marca de lista la vuelve a mostrar", () => {
    expect(leer("src/styles.css")).toMatch(/body\[data-vista="app"\]:not\(\[data-estilos="1"\]\) main \{ opacity: 0; \}/);
  });

  it("se piden una sola vez, y al llegar la herramienta se muestra", async () => {
    const { cargarEstilosDeLaHerramienta } = await import("./herramienta-carga");
    const cargar = vi.fn(async () => undefined);
    const a = cargarEstilosDeLaHerramienta(cargar);
    const b = cargarEstilosDeLaHerramienta(cargar);
    expect(a).toBe(b);
    await a;
    expect(cargar).toHaveBeenCalledTimes(1);
    expect(document.body.dataset.estilos).toBe("1");
  });

  it("si no bajan, la herramienta se muestra igual y el fallo sigue su camino al aviso de versión nueva", async () => {
    const { cargarEstilosDeLaHerramienta } = await import("./herramienta-carga");
    const p = cargarEstilosDeLaHerramienta(() => Promise.reject(new Error("Failed to fetch dynamically imported module")));
    await expect(p).rejects.toThrow();
    expect(document.body.dataset.estilos).toBe("1");
  });

  it("si tardan, al rato la herramienta se muestra igual", async () => {
    const { cargarEstilosDeLaHerramienta, TOPE_DE_ESPERA_MS } = await import("./herramienta-carga");
    void cargarEstilosDeLaHerramienta(() => new Promise(() => undefined));
    expect(document.body.dataset.estilos).toBeUndefined();
    vi.advanceTimersByTime(TOPE_DE_ESPERA_MS);
    expect(document.body.dataset.estilos).toBe("1");
  });

  it("se adelantan al pasar el mouse o el foco por un botón que abre la herramienta, y no por otro", async () => {
    const { adelantarLaCarga } = await import("./herramienta-carga");
    const cargar = vi.fn(() => new Promise<void>(() => undefined));
    adelantarLaCarga(cargar);
    document.getElementById("otro")?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(cargar).not.toHaveBeenCalled();
    document.getElementById("ir")?.dispatchEvent(new Event("focusin", { bubbles: true }));
    expect(cargar).toHaveBeenCalledTimes(1);
    document.getElementById("ir")?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(cargar).toHaveBeenCalledTimes(1);
  });
});
