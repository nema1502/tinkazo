// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** Cómo se dibujan los gestos: con la persona por tocar un botón, de a un cuadro. El motor es de mentira y tarda lo que diga cada prueba. */
const h = vi.hoisted(() => ({ tarda: 0, primero: 0, ahora: 0, enCurso: 0, juntos: 0, pedidos: 0 }));
vi.mock("../../personajes/retrato", () => ({
  pedirRetratos: async () => {
    h.pedidos++;
    h.juntos = Math.max(h.juntos, ++h.enCurso);
    await Promise.resolve();
    h.ahora += h.pedidos === 1 ? h.primero || h.tarda : h.tarda;
    h.enCurso--;
    return [document.createElement("canvas")];
  },
}));
const ANA = clave("Ana Rojas")!;
let respiros = 0;
beforeEach(() => {
  vi.resetModules();
  Object.assign(h, { tarda: 5, primero: 0, ahora: 0, enCurso: 0, juntos: 0, pedidos: 0 });
  respiros = 0;
  vi.stubGlobal("requestIdleCallback", (f: () => void) => (respiros++, queueMicrotask(f), 1));
  vi.spyOn(performance, "now").mockImplementation(() => h.ahora);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la tira de un gesto", () => {
  it("se dibuja de a un cuadro, soltando la página antes de cada uno", async () => {
    const { CUADROS, hacerTira } = await import("./tira");
    const tira = await hacerTira(ANA, "festeja", 256);
    expect([tira?.width, tira?.height]).toEqual([256 * CUADROS.festeja, 256]);
    expect([h.pedidos, h.juntos, respiros]).toEqual([CUADROS.festeja, 1, CUADROS.festeja]);
  });

  it("si ya no hace falta se corta ahí, sin terminar los que quedan", async () => {
    const { hacerTira } = await import("./tira");
    expect(await hacerTira(ANA, "saluda", 256, () => h.pedidos < 3)).toBeNull();
    expect(h.pedidos).toBe(3);
  });

  it("en un aparato que no llega se deja a los pocos cuadros, y no se prueba con nadie más", async () => {
    const { CUADRO_LENTO_MS, hacerTira, tirasLentas } = await import("./tira");
    h.tarda = CUADRO_LENTO_MS + 1;
    expect(await hacerTira(ANA, "saluda", 256)).toBeNull();
    expect([h.pedidos, tirasLentas()]).toEqual([4, true]);
    expect(await hacerTira(ANA, "festeja", 256)).toBeNull();
    expect(h.pedidos).toBe(4);
  });

  it("que el primero tarde no cuenta: ese además baja el motor", async () => {
    const { hacerTira, tirasLentas } = await import("./tira");
    h.primero = 4_000;
    expect(await hacerTira(ANA, "saluda", 256)).not.toBeNull();
    expect(tirasLentas()).toBe(false);
  });

  it("para el recibimiento van todos juntos: dura un momento y no hay nada que tocar", async () => {
    const { CUADROS, hacerTira } = await import("./tira");
    expect(await hacerTira(ANA, "saluda", 256, () => true, true)).not.toBeNull();
    expect([h.juntos, respiros]).toEqual([CUADROS.saluda, 0]);
  });
});
