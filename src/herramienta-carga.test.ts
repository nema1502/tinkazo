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

  it("lo que baja junto con ellas se adelanta en el mismo momento", async () => {
    const { adelantarLaCarga } = await import("./herramienta-carga");
    const ademas = vi.fn();
    adelantarLaCarga(() => new Promise<void>(() => undefined), ademas);
    document.getElementById("otro")?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(ademas).not.toHaveBeenCalled();
    document.getElementById("ir")?.dispatchEvent(new Event("pointerover", { bubbles: true }));
    expect(ademas).toHaveBeenCalledTimes(1);
  });

  it("si no bajan, se pueden volver a pedir: el próximo pedido baja de nuevo", async () => {
    const { cargarEstilosDeLaHerramienta } = await import("./herramienta-carga");
    const falla = vi.fn(() => Promise.reject(new Error("Failed to fetch dynamically imported module")));
    await expect(cargarEstilosDeLaHerramienta(falla)).rejects.toThrow();
    const anda = vi.fn(async () => undefined);
    await cargarEstilosDeLaHerramienta(anda);
    expect(anda).toHaveBeenCalledTimes(1);
  });

  it("si no bajan, vuelven a pedirse solas cuando vuelve la conexión", async () => {
    const { cargarEstilosDeLaHerramienta } = await import("./herramienta-carga");
    let intentos = 0;
    const cargar = vi.fn(() => (++intentos === 1 ? Promise.reject(new Error("sin red")) : Promise.resolve()));
    await expect(cargarEstilosDeLaHerramienta(cargar)).rejects.toThrow();
    window.dispatchEvent(new Event("online"));
    expect(cargar).toHaveBeenCalledTimes(2);
  });

  it("quien entra directo a la herramienta las pide al cargar la página, sin esperar a la vista", async () => {
    const { entraDirecto } = await import("./herramienta-carga");
    for (const [search, hash] of [
      ["?demo=race", ""], ["?pose=1", ""], ["?instant=1", ""], ["?equipos", ""], ["?stand", ""], ["?modo=turnos", ""],
      ["", "#sortear"], ["", "#ta"], ["", "#mis-sorteos"], ["", "#como-se-usa"], ["", "#como-se-usa-fin"],
    ] as const) expect(entraDirecto(search, hash), `${search}${hash}`).toBe(true);
    for (const [search, hash] of [["", ""], ["?lang=en", ""], ["", "#portada"], ["?theme=dark", "#juegos"]] as const) {
      expect(entraDirecto(search, hash), `${search}${hash}`).toBe(false);
    }
  });

  it("el pedido de quien entra directo sale apenas se carga el módulo, antes de que main.ts arme las vistas", async () => {
    const fuente = leer("src/herramienta-carga.ts");
    expect(fuente).toMatch(/^if \(typeof location !== "undefined" && entraDirecto\(location\.search, location\.hash\)\) void cargarEstilosDeLaHerramienta\(\);$/m);
  });
});

