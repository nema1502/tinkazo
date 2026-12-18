// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as M from "./logo-motor";

/**
 * Una imagen sin nada que mostrar no pasa por logo: una toda transparente o una de un solo color se rechazan con el motivo
 * vacía, y la ventana dice Sin imagen. Un logo de verdad, aunque sea chico y sobre un fondo liso, no se rechaza así.
 *
 * El motor lee los puntos de un lienzo. Acá el lienzo es de mentira: cada vez que se leen, devuelve el dibujo de la
 * imagen a la medida del lienzo que se lee.
 */

type Dibujo = (x: number, y: number, w: number, h: number) => [number, number, number, number];

const original = HTMLCanvasElement.prototype.getContext;
let dibujo: Dibujo = () => [0, 0, 0, 0];

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const c = this;
    const ctx: Record<string, unknown> = {
      imageSmoothingQuality: "low",
      fillStyle: "#000",
      getImageData(_x: number, _y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4);
        // La prueba de si el navegador devuelve los puntos tal cual: rojo y azul.
        if (c.width === 2 && c.height === 1) data.set([255, 0, 0, 255, 0, 0, 255, 255]);
        else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(dibujo(x, y, w, h), (y * w + x) * 4);
        return { data, width: w, height: h };
      },
      putImageData() {},
      createImageData(w: number, h: number) {
        return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
      },
    };
    return new Proxy(ctx, { get: (o, k) => (k in o ? o[k as string] : () => undefined), set: (o, k, v) => ((o[k as string] = v), true) });
  } as unknown as typeof original;
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = original;
});

const abierta = (w = 800, h = 600): M.Abierta => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { src: c, w, h, vectorial: false };
};
const motivo = async (a: M.Abierta): Promise<string | null> =>
  M.prepararSinTrabar(a).then(
    () => null,
    (e: unknown) => (e instanceof M.LogoError ? e.motivo : `otro: ${String(e)}`),
  );

describe("una imagen sin nada que mostrar", () => {
  it("toda transparente se rechaza como vacía", async () => {
    dibujo = () => [0, 0, 0, 0];
    expect(await motivo(abierta())).toBe("vacia");
  });

  it("de un solo color se rechaza como vacía, también en blanco y en negro", async () => {
    for (const color of [[200, 30, 60, 255], [255, 255, 255, 255], [0, 0, 0, 255]] as const) {
      dibujo = () => [...color];
      expect(await motivo(abierta()), String(color)).toBe("vacia");
    }
  });

  it("un logo de verdad no se rechaza como vacío: un cuadrado oscuro sobre blanco, o un dibujo sobre transparente", async () => {
    dibujo = (x, y, w, h) => (x > w * 0.3 && x < w * 0.7 && y > h * 0.3 && y < h * 0.7 ? [20, 40, 90, 255] : [255, 255, 255, 255]);
    expect(await motivo(abierta())).toBeNull();
    dibujo = (x, y, w, h) => (Math.hypot(x - w / 2, y - h / 2) < Math.min(w, h) * 0.3 ? [20, 40, 90, 255] : [0, 0, 0, 0]);
    expect(await motivo(abierta())).toBeNull();
  });
});
