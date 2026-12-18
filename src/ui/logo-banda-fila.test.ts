// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { libreEnLaFila } from "./logo-sorteo";

/**
 * El logo del show se mide contra lo que comparte su fila de la banda. En el stand de un celular Sonido y Saltar bajan a
 * una fila propia: no le quitan lugar al logo, que antes caía al piso de 21 px con la fila entera libre. Lo que se estira
 * para llenar la fila (el rótulo del stand) cuenta por lo que ocupa su texto, no por lo que se estiró.
 */

type Caja = { left: number; top: number; width: number; height: number };
function con(e: HTMLElement, caja: Caja | ((e: HTMLElement) => Caja)): HTMLElement {
  e.getBoundingClientRect = () => {
    const c = typeof caja === "function" ? caja(e) : caja;
    return { ...c, x: c.left, y: c.top, right: c.left + c.width, bottom: c.top + c.height, toJSON: () => c } as DOMRect;
  };
  return e;
}
function banda(ancho: number, hijos: HTMLElement[]): HTMLElement {
  const arriba = document.createElement("div");
  Object.defineProperty(arriba, "clientWidth", { value: ancho });
  arriba.style.paddingLeft = "12px";
  arriba.style.paddingRight = "12px";
  arriba.append(...hijos);
  document.body.append(arriba);
  return arriba;
}

describe("lo que queda libre en la fila del logo", () => {
  it("en una fila sola, los botones restan su ancho y su aire", () => {
    const logo = con(document.createElement("span"), { left: 12, top: 10, width: 0, height: 60 });
    const botones = con(document.createElement("div"), { left: 200, top: 22, width: 150, height: 36 });
    expect(libreEnLaFila(banda(390, [logo, botones]), logo)).toBe(390 - 24 - 150 - 12);
  });

  it("los botones en otra fila (el stand en un celular) no le quitan lugar", () => {
    const logo = con(document.createElement("span"), { left: 12, top: 10, width: 0, height: 60 });
    // El rótulo del stand se estira (`flex: 1 1 0`): sin estirarse mide 120, estirado 266.
    let flex = "";
    const rotulo = con(document.createElement("span"), () => ({ left: 100, top: 20, width: flex === "none" ? 120 : 266, height: 40 }));
    Object.defineProperty(rotulo.style, "flex", { get: () => flex, set: (v: string) => void (flex = v), configurable: true });
    const css = globalThis.getComputedStyle.bind(globalThis);
    vi.spyOn(globalThis, "getComputedStyle").mockImplementation((e, p) => (e === rotulo ? ({ ...css(e, p), flexGrow: "1" } as CSSStyleDeclaration) : css(e, p)));
    const botones = con(document.createElement("div"), { left: 12, top: 80, width: 366, height: 40 });
    // El rótulo cuenta por su texto (120) y no por lo que se estiró (266). Los botones, abajo, no cuentan.
    expect(libreEnLaFila(banda(390, [logo, rotulo, botones]), logo)).toBe(390 - 24 - 120 - 12);
    expect(flex).toBe("");
    vi.restoreAllMocks();
  });

  it("deja el logo como estaba después de medir", () => {
    const logo = con(document.createElement("span"), { left: 12, top: 10, width: 0, height: 60 });
    logo.style.width = "";
    libreEnLaFila(banda(390, [logo]), logo);
    expect(logo.style.width).toBe("");
    expect(logo.style.overflow).toBe("");
  });

  it("si Hecho con no entra ni con el logo en su piso, vuelve la llama, y se mide de nuevo cuando cambian los botones", () => {
    const fuente = readFileSync("src/ui/logo-sorteo.ts", "utf8");
    expect(fuente).toContain('arriba.classList.toggle("sin-lugar"');
    expect(fuente).toMatch(/new ResizeObserver\([\s\S]{0,80}\)\.observe\(/);
    const css = readFileSync("src/logo.css", "utf8");
    expect(css).toContain(".st-top.con-logo.sin-lugar .st-logo { display: none; }");
    expect(css).toContain(".st-top.con-logo.sin-lugar .st-brand { display: inline-flex; }");
  });

  it("en el stand, como en el ensayo, hasta 700 px manda el rótulo: el logo no va y los botones vuelven a su fila", () => {
    const css = readFileSync("src/logo.css", "utf8");
    expect(css).toContain('body[data-ensayo="1"] .st-logo, body[data-stand="1"] .st-logo { display: none; }');
    expect(css).toContain('body[data-stand="1"] .st-top.con-logo .st-actions { flex: 1 0 100%; margin-left: 0; }');
  });
});
