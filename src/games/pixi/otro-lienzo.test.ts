// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebGLRenderer } from "pixi.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CAMBIOS_DE_LIENZO, cuidarElLienzo, pasarAOtroLienzo } from "./otro-lienzo";

describe("los nombres en otro lienzo, si la placa no vuelve", () => {
  let da: { isContextLost: () => boolean } | null = null;
  const pedidos: unknown[] = [];
  beforeEach(() => {
    pedidos.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((tipo: string, como: unknown) => (pedidos.push([tipo, como]), da)) as never);
    document.body.innerHTML = '<div id="stadium"><canvas id="tres-canvas"></canvas><canvas id="pixi-canvas" width="780" height="1688" style="width: 390px; visibility: hidden" data-calidad="media"></canvas><p id="commentary"></p></div>';
  });
  afterEach(() => vi.restoreAllMocks());
  const armar = () => {
    const viejo = document.getElementById("pixi-canvas") as HTMLCanvasElement, avisos: [unknown, unknown][] = [], oye: string[] = [];
    const handleContextLost = (): void => void oye.push("se cayó"), handleContextRestored = (): void => void oye.push("volvió");
    // PixiJS engancha lo suyo en el lienzo que tenga en ese momento, también la primera vez.
    const enganchar = (c: HTMLCanvasElement): void => (c.addEventListener("webglcontextlost", handleContextLost), c.addEventListener("webglcontextrestored", handleContextRestored));
    enganchar(viejo);
    const r = { view: { canvas: viejo, texture: { source: { resource: viejo } } }, context: { canvas: viejo, handleContextLost, handleContextRestored, initFromContext: (gl: unknown) => (enganchar(r.view.canvas), void avisos.push([gl, r.view.canvas])) } };
    return { viejo, r, avisos, oye };
  };

  it("el mismo PixiJS sigue en un lienzo nuevo, en el mismo lugar de la página y con la misma medida", () => {
    da = { isContextLost: () => false };
    const { viejo, r, avisos } = armar(), nuevo = pasarAOtroLienzo(r as unknown as WebGLRenderer, viejo, { alpha: true, antialias: true, preserveDrawingBuffer: false })!;
    expect(nuevo).not.toBe(viejo);
    expect([...document.getElementById("stadium")!.children].map((c) => c.id)).toEqual(["tres-canvas", "pixi-canvas", "commentary"]);
    expect(document.getElementById("pixi-canvas")).toBe(nuevo);
    expect([nuevo.width, nuevo.height, nuevo.style.width, nuevo.dataset.calidad]).toEqual([780, 1688, "390px", "media"]);
    expect([r.view.canvas, r.context.canvas, r.view.texture.source.resource]).toEqual([nuevo, nuevo, nuevo]);
    // Se le avisa con el lienzo ya cambiado: ahí engancha lo suyo.
    expect(avisos).toEqual([[da, nuevo]]);
    expect(pedidos).toEqual([["webgl2", expect.objectContaining({ alpha: true, antialias: true, stencil: true, premultipliedAlpha: true })]]);
  });

  it("si después la placa se lo devuelve al lienzo viejo, PixiJS no se entera: ya sigue en el nuevo", () => {
    da = { isContextLost: () => false };
    const { viejo, r, oye } = armar(), nuevo = pasarAOtroLienzo(r as unknown as WebGLRenderer, viejo, {})!, pasa = (c: HTMLCanvasElement): void => ["webglcontextlost", "webglcontextrestored"].forEach((q) => void c.dispatchEvent(new Event(q)));
    pasa(viejo);
    expect(oye).toEqual([]);
    pasa(nuevo);
    expect(oye).toEqual(["se cayó", "volvió"]);
  });

  it("si el navegador no da otro contexto, o lo da ya perdido, no se toca nada", () => {
    for (const otro of [null, { isContextLost: () => true }]) {
      da = otro;
      const { viejo, r, avisos, oye } = armar();
      expect(pasarAOtroLienzo(r as unknown as WebGLRenderer, viejo, {})).toBeNull();
      expect([r.view.canvas, document.getElementById("pixi-canvas"), avisos.length]).toEqual([viejo, viejo, 0]);
      // Si la placa vuelve, ahí sí hace falta que se entere.
      viejo.dispatchEvent(new Event("webglcontextrestored"));
      expect(oye).toEqual(["volvió"]);
    }
  });

  it("si el nuevo también se queda sin placa en el mismo sorteo, pasa a otro más, y después de dos no insiste", () => {
    const mirados = new Map<string, () => void>(), lienzo = (id: string): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { id });
    let van = 0;
    const soltar = cuidarElLienzo(lienzo("0"), () => lienzo(String(++van)), (de, alPerder) => {
      mirados.set(de.id, alPerder);
      return () => void mirados.delete(de.id);
    });
    for (let i = 0; i < CAMBIOS_DE_LIENZO; i++) {
      mirados.get(String(i))!();
      // Siempre se mira uno solo, el que está en la página.
      expect([...mirados.keys()]).toEqual([String(i + 1)]);
    }
    mirados.get("2")!();
    expect(van).toBe(CAMBIOS_DE_LIENZO);
    soltar();
    expect(mirados.size).toBe(0);
  });

  it("si no hay otro lienzo se intenta una sola vez, y el de siempre queda donde estaba: el vigilante avisa una vez por lienzo", () => {
    let perder = (): void => undefined, soltados = 0;
    const cambiar = vi.fn(() => null);
    cuidarElLienzo(document.createElement("canvas"), cambiar, (_, alPerder) => ((perder = alPerder), () => void soltados++));
    perder();
    expect([cambiar.mock.calls.length, soltados]).toEqual([1, 0]);
  });

  it("PixiJS sigue teniendo por dentro lo que se le cambia: si una versión nueva lo mueve, se sabe acá", () => {
    const de = (f: string): string => readFileSync(resolve("node_modules/pixi.js/lib/rendering/renderers", f), "utf8"), contexto = de("gl/context/GlContextSystem.mjs"), vista = de("shared/view/ViewSystem.mjs");
    expect(contexto).toMatch(/initFromContext\(gl\) \{[\s\S]*?this\._renderer\.runners\.contextChange\.emit\(gl\);\s*const element = this\._renderer\.view\.canvas;/);
    expect(contexto).toContain("this.canvas = this._renderer.view.canvas;");
    for (const [aviso, suyo] of [["lost", "Lost"], ["restored", "Restored"]]) {
      expect(contexto).toContain(`element.addEventListener("webglcontext${aviso}", this.handleContext${suyo}, false);`);
      expect(contexto).toContain(`this.handleContext${suyo} = this.handleContext${suyo}.bind(this);`);
    }
    expect(vista).toContain("this.texture = getCanvasTexture(this.canvas, options);");
  });
});
