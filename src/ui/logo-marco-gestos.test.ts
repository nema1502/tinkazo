// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tres huecos de los gestos del marco de Tu logo. Una imagen que llega en pleno arrastre no deja la marca de mover pegada.
 * Dos dedos apoyados y levantados sin moverse son un toque, no un arrastre: no apagan la mano que enseña a mover ni hacen
 * aparecer el fantasma. Y una receta guardada con un giro raro (de otra versión o dañada) no cuelga la ventana.
 */

vi.mock("../logo-motor", () => {
  const img = { width: 100, height: 100 };
  return {
    ceñir: (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)),
    plano: () => ({ p: 1, f: img, sin: false, lleno: false }),
    lugar: () => ({ w: 1, h: 1 }),
    nuevo: () => ({ forma: "libre", fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0 }),
    tope: () => ({ x: 1, y: 1 }),
    soltarPreparado: () => undefined,
    aRGB: () => [255, 255, 255],
    aHex: () => "#ffffff",
    nivel: (c: unknown) => c,
    rr: () => undefined,
    igual: () => true,
    salva: () => 1,
    OSCURO: "#000000",
    BLANCO: "#ffffff",
  };
});

type M = typeof import("./logo-marco");
let L: M;
const prep = (): never => ({ tipo: "liso", entera: { width: 100, height: 100 }, caja: [0, 0, 1, 1], info: { contorno: [] } }) as never;

function marcoDePrueba(): { zona: HTMLElement; lienzo: HTMLCanvasElement; alMover: ReturnType<typeof vi.fn>; m: ReturnType<M["crearMarco"]> } {
  const zona = document.createElement("div"), lienzo = document.createElement("canvas");
  zona.append(lienzo);
  document.body.append(zona);
  const alMover = vi.fn();
  const m = L.crearMarco({ zona, lienzo, quieto: () => true, decir: () => undefined, alCambiar: () => undefined, alMover, alTocar: () => undefined });
  return { zona, lienzo, alMover, m };
}
function puntero(en: HTMLElement, tipo: string, id: number, x: number, y: number): void {
  const e = new MouseEvent(tipo, { clientX: x, clientY: y, button: 0, bubbles: true });
  Object.defineProperty(e, "pointerId", { value: id });
  en.dispatchEvent(e);
}

beforeEach(async () => {
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 0));
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  L = await import("./logo-marco");
});

describe("una imagen nueva en pleno arrastre", () => {
  it("no deja la marca de mover pegada", () => {
    const { zona, lienzo, m } = marcoDePrueba();
    m.cargar(prep(), null);
    puntero(lienzo, "pointerdown", 1, 0, 0);
    puntero(lienzo, "pointermove", 1, 50, 0);
    expect(zona.classList.contains("moviendo")).toBe(true);
    m.cargar(prep(), null);
    expect(zona.classList.contains("moviendo")).toBe(false);
    expect(m.moviendo).toBe(false);
  });
});

describe("dos dedos que no se mueven", () => {
  it("apoyar y levantar dos dedos es un toque: no cuenta como mover y prende las flechas", () => {
    const { zona, lienzo, alMover, m } = marcoDePrueba();
    m.cargar(prep(), null);
    puntero(lienzo, "pointerdown", 1, 10, 10);
    puntero(lienzo, "pointerdown", 2, 30, 10);
    puntero(lienzo, "pointerup", 1, 10, 10);
    puntero(lienzo, "pointerup", 2, 30, 10);
    expect(alMover).not.toHaveBeenCalled();
    expect(zona.classList.contains("activa")).toBe(true);
  });

  it("un temblor de un punto con dos dedos apoyados no es un gesto", () => {
    const { lienzo, alMover, m } = marcoDePrueba();
    m.cargar(prep(), null);
    puntero(lienzo, "pointerdown", 1, 10, 10);
    puntero(lienzo, "pointerdown", 2, 30, 10);
    puntero(lienzo, "pointermove", 1, 11, 10);
    expect(alMover).not.toHaveBeenCalled();
    expect(m.moviendo).toBe(false);
  });

  it("pellizcar de verdad sí lo es", () => {
    const { lienzo, alMover, m } = marcoDePrueba();
    m.cargar(prep(), null);
    puntero(lienzo, "pointerdown", 1, 10, 10);
    puntero(lienzo, "pointerdown", 2, 30, 10);
    puntero(lienzo, "pointermove", 2, 70, 10);
    expect(alMover).toHaveBeenCalledTimes(1);
    expect(m.moviendo).toBe(true);
  });
});

describe("una receta guardada con valores raros", () => {
  it("el giro se lleva a 0, 1, 2 o 3 y lo que no es un número vuelve a como salió", () => {
    expect(typeof L.recetaSana).toBe("function");
    const base = { forma: "libre" as const, fondo: "#ffffff", giro: 0, zoom: 1, x: 0, y: 0 };
    expect(L.recetaSana(base, { giro: 5 }).giro).toBe(1);
    expect(L.recetaSana(base, { giro: -1 }).giro).toBe(3);
    expect(L.recetaSana(base, { giro: 1.6 }).giro).toBe(2);
    expect(L.recetaSana(base, { giro: Number.NaN }).giro).toBe(0);
    const r = L.recetaSana(base, { zoom: Number.POSITIVE_INFINITY, x: Number.NaN, y: 0.2 });
    expect([r.zoom, r.x, r.y]).toEqual([1, 0, 0.2]);
    expect(L.recetaSana(base, null)).toEqual(base);
  });

  it("cargar una receta con giro 6 no cuelga y queda girada a 180", () => {
    expect(typeof L.recetaSana).toBe("function");
    const { m } = marcoDePrueba();
    m.cargar(prep(), { forma: "libre", fondo: "#ffffff", giro: 6, zoom: 1, x: 0, y: 0 });
    expect(m.s?.giro).toBe(2);
  });
});
