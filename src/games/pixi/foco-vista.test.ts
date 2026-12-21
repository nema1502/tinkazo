import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `FocoVista.usar2D` corrido de verdad: PixiJS y los lienzos simulados (no hay placa de video). Cada lienzo anota lo que
 * se le dibuja, así se sabe qué textura es cuál: los rayos del 3D arrancan transparentes en el centro (el hueco del tamaño
 * de quien gana) y los del 2D, casi blancos.
 */
vi.mock("pixi.js", () => {
  class Texture {
    static WHITE: Texture;
    destruida = 0;
    constructor(public readonly opciones?: { source?: { o?: { resource?: unknown } } }) {}
    destroy(): void {
      this.destruida++;
    }
  }
  Texture.WHITE = new Texture();
  class CanvasSource {
    constructor(public readonly o: { resource: unknown }) {}
  }
  class Container {
    visible = true;
    readonly children: unknown[] = [];
    addChild(...c: unknown[]): void {
      this.children.push(...c);
    }
    destroy(): void {}
  }
  class Sprite {
    readonly anchor = { set: (): void => undefined };
    visible = true;
    tint = 0;
    alpha = 1;
    blendMode = "";
    constructor(public texture: Texture) {}
  }
  return { Texture, CanvasSource, Container, Sprite };
});

interface Lienzo {
  /** Las paradas de color de sus degradados, en orden. */
  paradas: Array<[number, string]>;
}
const lienzos: Lienzo[] = [];

beforeEach(() => {
  lienzos.length = 0;
  vi.stubGlobal("document", {
    createElement: (tipo: string) => {
      if (tipo !== "canvas") throw new Error(`no se esperaba ${tipo}`);
      const lienzo: Lienzo = { paradas: [] };
      lienzos.push(lienzo);
      const degradado = { addColorStop: (o: number, c: string) => void lienzo.paradas.push([o, c]) };
      // Todo lo demás del contexto 2D no hace nada: la prueba mira solo los degradados.
      const cx = new Proxy({} as Record<string, unknown>, {
        get: (_o, k) => (k === "createRadialGradient" || k === "createLinearGradient" ? () => degradado : () => undefined),
        set: () => true,
      });
      return { width: 0, height: 0, lienzo, getContext: () => cx };
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

type TexturaFalsa = { destruida: number; opciones?: { source?: { o?: { resource?: { lienzo?: Lienzo } } } } };
/** Los rayos que dibuja la vista ahora mismo. */
const rayos = (v: unknown): TexturaFalsa => (v as { rayos: { texture: TexturaFalsa } }).rayos.texture;
/** El lienzo de una textura. */
const lienzoDe = (t: TexturaFalsa): Lienzo | undefined => t.opciones?.source?.o?.resource?.lienzo;
/** `true` si son los rayos del 2D: casi blancos desde el centro. */
const del2D = (t: TexturaFalsa): boolean => lienzoDe(t)?.paradas[0]?.[1] === "rgba(255,255,255,0.95)";

describe("FocoVista.usar2D", () => {
  it("con la corona ya armada sobre el 3D, cambia solo los rayos por los del 2D y suelta los viejos", async () => {
    const { FocoVista } = await import("./foco-vista");
    const v = new FocoVista(true);
    v.calentar();
    const armados = lienzos.length;
    expect(armados).toBe(7);
    const viejos = rayos(v);
    expect(del2D(viejos)).toBe(false);
    v.usar2D();
    // Un solo lienzo nuevo: los rayos. Las otras seis texturas siguen.
    expect(lienzos.length).toBe(armados + 1);
    const nuevos = rayos(v);
    expect(nuevos).not.toBe(viejos);
    expect(del2D(nuevos)).toBe(true);
    expect(viejos.destruida).toBe(1);
    // Dos veces no hace nada más.
    v.usar2D();
    expect(lienzos.length).toBe(armados + 1);
    // Al cerrar, se sueltan los rayos nuevos y los viejos no se sueltan otra vez.
    v.soltar();
    expect(nuevos.destruida).toBe(1);
    expect(viejos.destruida).toBe(1);
  });

  it("si la corona todavía no se armó, no dibuja nada ahora y sale directo con el foco del 2D", async () => {
    const { FocoVista } = await import("./foco-vista");
    const v = new FocoVista(true);
    v.usar2D();
    expect(lienzos.length).toBe(0);
    v.calentar();
    expect(lienzos.length).toBe(7);
    expect(del2D(rayos(v))).toBe(true);
  });

  it("el foco que ya era del 2D no cambia nada", async () => {
    const { FocoVista } = await import("./foco-vista");
    const v = new FocoVista(false);
    v.calentar();
    const antes = rayos(v);
    v.usar2D();
    expect(lienzos.length).toBe(7);
    expect(rayos(v)).toBe(antes);
    expect(antes.destruida).toBe(0);
  });
});
