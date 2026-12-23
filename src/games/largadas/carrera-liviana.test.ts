// @vitest-environment jsdom
import type { InstancedMesh, Mesh, Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ajustesDeLaCaja, type Caja3D } from "../tres/caja";

/** La largada de la carrera va en una carta de la portada: pesa una parte de lo que pesa el show, y no arma lo que ahí no se ve. */

afterEach(() => void vi.restoreAllMocks());

describe("la largada de la carrera en la portada", () => {
  it.each([[6, 56_000], [12, 88_000]])("con %i personas no pasa de %i triángulos, y cada una va en una sola versión", async (n, tope) => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      const puesto: Record<PropertyKey, unknown> = { canvas: this, measureText: () => ({ width: 200 }) };
      return new Proxy(puesto, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => undefined })), set: (o, k, v) => ((o[k] = v), true) }) as never;
    });
    const { largada } = await import("./carrera");
    const visto: { escena?: Scene } = {};
    const renderer = { domElement: {}, shadowMap: {}, setPixelRatio: () => undefined, getPixelRatio: () => 2, setSize: () => undefined, getContextAttributes: () => ({}), render: (e: Scene) => void (visto.escena = e) };
    const caja = { renderer, canvas: {}, ajustes: ajustesDeLaCaja(2), limpiar: () => undefined, soltar: () => undefined } as unknown as Caja3D;
    const l = largada({ caja, tema: "claro", personas: n, nombres: Array.from({ length: n }, (_, i) => `Persona ${"abcdefghijkl"[i]}n`), colores: [0xe93d9c, 0x00a896] });
    l?.cuadro(1, 360, 250, { x0: 40, y0: 20, x1: 320, y1: 200 });
    let triangulos = 0, puntosDeLaGente = 0, casas = 0;
    visto.escena?.traverse((o) => {
      const m = o as InstancedMesh & Mesh, g = m.geometry;
      if (!g || !m.visible) return;
      const cuantos = Math.min(g.drawRange.count, g.getIndex()?.count ?? g.getAttribute("position").count) / 3;
      triangulos += cuantos * (m.isInstancedMesh ? m.count : 1);
      if (g.getAttribute("quien")) puntosDeLaGente = g.getAttribute("position").count / n;
      if (m.isInstancedMesh && g.getAttribute("position").count > 200 && m.userData.figura !== "llama" && m.count < 8) casas++;
    });
    expect(triangulos).toBeGreaterThan(10_000);
    expect(triangulos).toBeLessThan(tope);
    // La versión de cerca sola pasa de los cuatro mil puntos.
    expect(puntosDeLaGente).toBeGreaterThan(300);
    expect(puntosDeLaGente).toBeLessThan(2500);
    expect(casas).toBe(0);
    l?.soltar();
  });
});
