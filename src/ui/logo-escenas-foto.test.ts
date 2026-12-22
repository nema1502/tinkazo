// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/**
 * Mientras se edita, la muestra les pasa a las fotos siempre el mismo lienzo, redibujado. La foto del chat y la de la historia
 * no se quedan con el logo de la primera vez: se arman otra vez cuando el lienzo cambió de dibujo.
 */

const dibujadas: unknown[] = [];
vi.mock("./foto", () => ({
  fotosDeMuestra: async (_f: unknown, logo: unknown) => {
    dibujadas.push(logo);
    return { cuadrada: document.createElement("canvas"), vertical: document.createElement("canvas") };
  },
}));
vi.mock("./compartir", () => ({ fotoDeSorteo: () => ({}) }));

// Sin lienzo de verdad: la copia del momento usa el mismo lienzo.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

describe("la foto de la muestra", () => {
  it("se reusa mientras el lienzo no cambia, y se arma otra vez cuando se redibuja", async () => {
    const { fotoDe } = await import("./logo-escenas");
    const { olvidarVisto } = await import("../logo-apoyo");
    const vivo = document.createElement("canvas");
    const a = fotoDe(vivo);
    expect(fotoDe(vivo)).toBe(a);
    await a;
    // El mismo lienzo con otro dibujo (Motor.placa lo marca con `tocar`, que llama a olvidarVisto).
    olvidarVisto(vivo);
    const b = fotoDe(vivo);
    expect(b).not.toBe(a);
    await b;
    expect(dibujadas).toHaveLength(2);
    expect(fotoDe(vivo)).toBe(b);
  });
});

describe("las fotos de la escena al cambiar el tamaño de la caja", () => {
  it("se vuelven a pintar a la escala nueva, y una caja que se armó sin ancho no queda en blanco", async () => {
    const { armar, poner } = await import("./logo-escenas");
    const caja = document.createElement("div") as HTMLElement & Parameters<typeof armar>[0];
    let ancho = 0;
    Object.defineProperty(caja, "clientWidth", { get: () => ancho });
    Object.defineProperty(caja, "clientHeight", { get: () => (ancho * 9) / 16 });
    document.body.append(caja);
    const fotos = (): number[] => [...caja.querySelectorAll<HTMLCanvasElement>(".foto-c")].map((c) => c.width);
    const esperar = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
    };
    // La caja todavía no tiene ancho (la ventana recién se abre): la foto no puede quedar de cero puntos.
    armar(caja, "foto");
    poner(caja, null);
    await esperar();
    for (const w of fotos()) expect(w).toBeGreaterThan(0);
    // La caja crece: el ResizeObserver vuelve a medir y a poner, y las fotos se pintan a la escala nueva.
    ancho = 400;
    caja._medir?.();
    poner(caja, null);
    await esperar();
    const chica = fotos();
    ancho = 800;
    caja._medir?.();
    poner(caja, null);
    await esperar();
    const grande = fotos();
    expect(grande[0]).toBeGreaterThan(chica[0]! * 1.9);
    expect(grande[1]).toBeGreaterThan(chica[1]! * 1.9);
  });
});
