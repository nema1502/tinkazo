import { afterEach, describe, expect, it, vi } from "vitest";

/** Lo que recibió el lienzo: ancho, alto y densidad. */
const recibido: Array<[number, number, number]> = [];
vi.mock("three", () => ({
  // Como el de three.js: poner la densidad vuelve a medir con el tamaño de antes.
  WebGLRenderer: class {
    domElement = {};
    ancho = 0;
    alto = 0;
    densidad = 1;
    setSize = (w: number, h: number): void => this.setDrawingBufferSize(w, h, this.densidad);
    setPixelRatio = (d: number): void => {
      this.densidad = d;
      this.setSize(this.ancho, this.alto);
    };
    setDrawingBufferSize = (w: number, h: number, d: number): void => {
      Object.assign(this, { ancho: w, alto: h, densidad: d });
      if (w) recibido.push([w, h, d]);
    };
  },
}));

afterEach(() => {
  recibido.length = 0;
});

describe("el lienzo de una caja", () => {
  it("en una carta va con la densidad del aparato, y a pantalla completa no pasa de un millón y medio de píxeles", async () => {
    const { crearCaja3D, PIXELES_DE_LA_CAJA } = await import("./caja");
    const caja = crearCaja3D(2);
    if (!caja) throw new Error("no se armó");
    caja.renderer.setSize(360, 250, false);
    expect(recibido.pop()).toEqual([360, 250, 2]);
    // El celular, con el juego en dos tercios de la pantalla: igual que antes.
    caja.renderer.setSize(390, 557, false);
    expect(recibido.pop()).toEqual([390, 557, 2]);
    for (const [w, h] of [[1440, 900], [1920, 1080], [2560, 1440]] as const) {
      caja.renderer.setSize(w, h, false);
      const [ancho, alto, densidad] = recibido.pop() ?? [0, 0, 0];
      expect([ancho, alto]).toEqual([w, h]);
      expect(Math.abs(w * h * densidad ** 2 - PIXELES_DE_LA_CAJA)).toBeLessThan(10);
      // Cada juego que entra vuelve a pedir la densidad del aparato (motor.ts): el tope sigue valiendo.
      caja.renderer.setPixelRatio(caja.ajustes.pixelRatio);
      expect(recibido.pop()?.[2]).toBe(densidad);
    }
    // De vuelta en una carta, la densidad es la de siempre.
    caja.renderer.setSize(360, 250, false);
    expect(recibido.pop()).toEqual([360, 250, 2]);
  });

  it("la que se dibuja una vez en un celular va con todos los puntos de su pantalla, con su propio tope", async () => {
    const { crearCaja3D, PIXELES_DE_LA_QUIETA } = await import("./caja");
    const caja = crearCaja3D(2.88, true);
    if (!caja) throw new Error("no se armó");
    caja.renderer.setSize(412, 518, false);
    expect(recibido.pop()).toEqual([412, 518, 2.88]);
    caja.renderer.setSize(480, 700, false);
    const [w, h, densidad] = recibido.pop() ?? [0, 0, 0];
    expect(Math.abs(w * h * densidad ** 2 - PIXELES_DE_LA_QUIETA)).toBeLessThan(10);
  });
});
