// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * La espera en grande con el logo: la barra de arriba es fija y crece con él (120 puntos a 1920 x 1080). El relleno de
 * arriba de la capa era fijo (72 puntos, 64 en una pantalla baja) y no contaba con el logo, así que la barra podía pisar el
 * primer renglón. Ahora la pieza mide la barra y la capa le reserva ese alto. En un celular parado la barra va en el flujo y
 * empuja sola: ahí no se reserva nada.
 */

const h = vi.hoisted(() => ({ alAbrir: null as null | (() => void) }));
vi.mock("./logo-pieza", () => ({
  crearPieza: (_logo: unknown, _op: unknown, alAbrir?: () => void) => {
    const p = document.createElement("span") as HTMLElement & { medir?: () => void };
    p.className = "logo-pieza logo-espera";
    p.medir = () => undefined;
    h.alAbrir = alAbrir ?? null;
    return p;
  },
  fondoDe: () => "#fff",
}));

const LOGO = { t: "image/png" as const, b: "iVBORw0KGgo=" };

describe("la espera reserva el alto de la barra con el logo", () => {
  it("al abrir el logo, la capa sabe cuánto mide su barra de arriba", async () => {
    const { piezaEnGrande } = await import("./logo-sorteo");
    document.body.innerHTML = '<div class="espera"><div class="espera-top"><span class="sticker">Ya casi</span></div></div>';
    const capa = document.querySelector<HTMLElement>(".espera")!, barra = document.querySelector<HTMLElement>(".espera-top")!;
    Object.defineProperty(barra, "offsetHeight", { configurable: true, get: () => 152 });
    const avisado = vi.fn();
    const pieza = piezaEnGrande("espera", avisado, { logo: LOGO });
    expect(pieza).not.toBeNull();
    barra.prepend(pieza!);
    h.alAbrir?.();
    expect(capa.style.getPropertyValue("--alto-barra")).toBe("152px");
    expect(avisado).toHaveBeenCalledTimes(1);
    // Al cambiar el tamaño de la pantalla, se vuelve a medir.
    Object.defineProperty(barra, "offsetHeight", { configurable: true, get: () => 61 });
    dispatchEvent(new Event("resize"));
    expect(capa.style.getPropertyValue("--alto-barra")).toBe("61px");
  });

  it("si la barra cambia de alto por otra cosa (otro idioma, otro juego, el sello que llega), se vuelve a reservar", async () => {
    const vigilados: Array<{ cb: () => void; el: Element[]; fuera: boolean }> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private v: { cb: () => void; el: Element[]; fuera: boolean };
        constructor(cb: () => void) {
          this.v = { cb, el: [], fuera: false };
          vigilados.push(this.v);
        }
        observe(e: Element): void {
          this.v.el.push(e);
        }
        disconnect(): void {
          this.v.fuera = true;
        }
      },
    );
    const { piezaEnGrande } = await import("./logo-sorteo");
    document.body.innerHTML = '<div class="espera"><div class="espera-top"><span class="sticker">Ya casi</span></div></div>';
    const capa = document.querySelector<HTMLElement>(".espera")!, barra = document.querySelector<HTMLElement>(".espera-top")!;
    Object.defineProperty(barra, "offsetHeight", { configurable: true, get: () => 120 });
    const pieza = piezaEnGrande("espera", () => undefined, { logo: LOGO })!;
    barra.prepend(pieza);
    h.alAbrir?.();
    expect(capa.style.getPropertyValue("--alto-barra")).toBe("120px");
    const v = vigilados.find((x) => x.el.includes(barra));
    expect(v).toBeDefined();
    Object.defineProperty(barra, "offsetHeight", { configurable: true, get: () => 176 });
    v!.cb();
    expect(capa.style.getPropertyValue("--alto-barra")).toBe("176px");
    // Cerrada la espera, deja de mirar.
    capa.remove();
    v!.cb();
    expect(v!.fuera).toBe(true);
    vi.unstubAllGlobals();
  });

  it("la lista en grande no toca la espera", async () => {
    const { piezaEnGrande } = await import("./logo-sorteo");
    document.body.innerHTML = '<div class="espera"><div class="espera-top"></div></div><div class="sala"><div class="sala-top"></div></div>';
    const pieza = piezaEnGrande("lista", () => undefined, { logo: LOGO });
    document.querySelector(".sala-top")!.append(pieza!);
    h.alAbrir?.();
    expect(document.querySelector<HTMLElement>(".espera")!.style.getPropertyValue("--alto-barra")).toBe("");
  });

  it("la pieza se puede soltar al sacarla: no deja un oyente por cada resultado", async () => {
    const { piezaEnGrande } = await import("./logo-sorteo");
    const suma = vi.spyOn(window, "addEventListener"), saca = vi.spyOn(window, "removeEventListener");
    const pieza = piezaEnGrande("gano", () => undefined, { logo: LOGO, papel: "#171126" })!;
    const puestos = suma.mock.calls.filter(([e]) => e === "resize").map(([, f]) => f);
    expect(puestos).toHaveLength(1);
    pieza.soltar?.();
    expect(saca.mock.calls.filter(([e]) => e === "resize").map(([, f]) => f)).toEqual(puestos);
    suma.mockRestore();
    saca.mockRestore();
  });

  it("la capa usa ese alto en la compu y en la pantalla baja, y no en el celular parado", () => {
    const css = readFileSync("src/logo.css", "utf8");
    const con = ".espera:has(> .espera-top > .logo-espera)";
    const reglas = css.split(con).slice(1).map((r) => r.slice(0, r.indexOf("}")));
    expect(reglas).toHaveLength(3);
    // Barra fija a 16 puntos de arriba: 16, la barra y un aire.
    expect(reglas[0]).toMatch(/padding-top: max\(72px, calc\(var\(--alto-barra, 0px\) \+ 24px\)\)/);
    // Pantalla baja: la barra arranca arriba de todo con su propio relleno.
    expect(reglas[1]).toMatch(/padding-top: max\(64px, calc\(var\(--alto-barra, 0px\) \+ 8px\)\)/);
    // Celular parado: la barra va en el flujo y empuja sola.
    expect(reglas[2]).toMatch(/padding-top: max\(16px, env\(safe-area-inset-top, 0px\)\)/);
    const baja = css.lastIndexOf("@media (max-height: 560px)", css.indexOf(reglas[1]!));
    const parado = css.lastIndexOf("@media (max-width: 599px) and (min-height: 561px)", css.indexOf(reglas[2]!));
    expect(baja).toBeGreaterThan(-1);
    expect(parado).toBeGreaterThan(baja);
  });

  it("la espera vuelve a medir cuando el logo ya se dibujó", () => {
    const e = readFileSync("src/ui/espera.ts", "utf8");
    expect(e).toContain('piezaEnGrande("espera", () => void (back.isConnected && ajusta()))');
  });
});
