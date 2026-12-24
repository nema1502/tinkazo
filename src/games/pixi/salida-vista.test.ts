import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearSalidas, type CuadroDeSalidas } from "./salida-vista";
import type { PixiStage } from "./stage";
import type { Sale } from "./salida";

/** Lo que se dibujó: cada trazo de verdad, cada imagen nueva y cada cosa que se prendió o se apagó. Mover, estirar y teñir no cuenta. */
const cuenta = vi.hoisted(() => ({ trazos: 0, cosas: 0, imagenes: 0, cambios: 0 }));

vi.mock("./stage", () => ({ INK: 0x16161f, YELLOW: 0xffc629 }));
vi.mock("pixi.js", () => {
  class Punto { x = 1; y = 1; set(x: number, y = x): void { this.x = x; this.y = y; } }
  class Container {
    private seVe = true;
    get visible(): boolean { return this.seVe; }
    set visible(v: boolean) { if (v !== this.seVe) cuenta.cambios++; this.seVe = v; }
    destroyed = false; alpha = 1; rotation = 0; tint = 0xffffff; width = 100; height = 24;
    readonly position = new Punto(); readonly scale = new Punto(); readonly anchor = new Punto();
    readonly children: unknown[] = [];
    constructor() { cuenta.cosas++; }
    addChild<T>(...c: T[]): T { this.children.push(...c); return c[0] as T; }
    addChildAt<T>(c: T): T { this.children.unshift(c); return c; }
  }
  class Sprite extends Container {}
  class Graphics extends Container {
    private t(): this { cuenta.trazos++; return this; }
    roundRect(): this { return this.t(); } poly(): this { return this.t(); } fill(): this { return this.t(); } stroke(): this { return this.t(); }
  }
  return { Container, Sprite, Graphics, CanvasSource: class {}, Texture: class { constructor() { cuenta.imagenes++; } destroy(): void {} } };
});

const sale = (quien: number, at: number): Sale => ({ quien, at, llega: 0.6 });
const salen = Array.from({ length: 24 }, (_, i) => sale(i, 3 + 2 * Math.floor(i / 2)));
const donde = (i: number): { x: number; arriba: number; pie: number; ancho: number } => ({ x: 20 + 14 * i, arriba: 400, pie: 460, ancho: 30 });

describe("la vista de una salida", () => {
  let chips: string[], vista: ReturnType<typeof crearSalidas>, pedidos: { cuida: number; donde: number };
  const cuadro = (t: number, conFicha = new Set(salen.map((s) => s.quien))): ReturnType<typeof vista.cuadro> => vista.cuadro({
    t, salen: salen.filter((s) => t >= s.at - 0.7), conFicha, donde: (i) => (pedidos.donde++, donde(i)), luz: () => ({ x: 30, y: 60, d: 10 }),
    zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => (pedidos.cuida++, []),
  } satisfies CuadroDeSalidas);

  beforeEach(async () => {
    const { Container } = await import("pixi.js");
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    chips = [];
    pedidos = { cuida: 0, donde: 0 };
    vista = crearSalidas({ hud: new Container(), u: () => 1, portrait: () => true, onCleanup: () => undefined, chip: (n: string) => (chips.push(n), new Container()) } as unknown as PixiStage,
      { nombre: (i) => `P${i}`, entero: (i) => `P${i}`, color: () => 0x2255cc });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("no dibuja nada de nuevo en cada cuadro: con todo ya en la pantalla solo se mueve", () => {
    for (let t = 0; t < 3.65; t += 0.033) cuadro(t);
    const antes = { ...cuenta };
    for (let t = 3.65; t < 3.75; t += 0.01) expect(cuadro(t).size).toBe(2);
    expect(cuenta.trazos).toBe(antes.trazos);
    expect(cuenta.imagenes).toBe(antes.imagenes);
    // Prender y apagar lo mismo en cada cuadro hace que la pantalla se arme entera de nuevo.
    expect(cuenta.cambios).toBe(antes.cambios);
  });

  it("no hace dos fichas en el mismo cuadro, y las tiene listas cuando a esa persona le toca", () => {
    let hechas = 0;
    for (let t = 0; t < 27; t += 0.033) {
      cuadro(t);
      expect(chips.length - hechas).toBeLessThanOrEqual(1);
      hechas = chips.length;
    }
    expect(chips).toHaveLength(24);
  });

  it("no vuelve a mirar todo lo que hay alrededor si las fichas ya tienen su lugar", () => {
    for (let t = 0; t < 2.6; t += 0.033) cuadro(t);
    const antes = pedidos.cuida;
    for (let t = 2.6; t < 3.5; t += 0.033) cuadro(t);
    expect(antes).toBe(1);
    expect(pedidos.cuida).toBe(antes);
  });

  it("mientras no sale nadie no pregunta dónde está nadie", () => {
    for (let t = 0; t < 2.2; t += 0.033) cuadro(t);
    expect(pedidos).toEqual({ cuida: 0, donde: 0 });
  });
});
