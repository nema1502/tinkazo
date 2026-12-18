// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Abierta } from "./logo-motor";

/**
 * Los lienzos que arma el motor al acomodar una imagen. Safari cuenta su memoria aparte y deja de dibujar si se junta mucha:
 * todo lienzo que no queda en lo que se devuelve se suelta en el acto. También en la ruta de una foto (sin fondo que sacar),
 * cuando la imagen se abandona porque llegó otra, y cuando la imagen no trae nada.
 */

const original = HTMLCanvasElement.prototype.getContext;
let creados: HTMLCanvasElement[] = [];
/** Los puntos que devuelve el navegador de mentira: ruido (una foto) o todo transparente (una imagen sin nada). */
let puntos: "ruido" | "vacia" = "ruido";

beforeEach(() => {
  vi.resetModules();
  creados = [];
  const crear = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string, op?: ElementCreationOptions) => {
    const e = crear(tag, op);
    if (tag === "canvas") creados.push(e as HTMLCanvasElement);
    return e;
  }) as typeof document.createElement);
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    const c = this;
    let color = "";
    const pintados: string[] = [];
    return {
      imageSmoothingQuality: "low",
      set fillStyle(v: string) { color = v; },
      get fillStyle() { return color; },
      fillRect() { pintados.push(color); },
      drawImage() {},
      putImageData() {},
      getImageData(_x: number, _y: number, w: number, h: number) {
        const d = new Uint8ClampedArray(w * h * 4);
        // La prueba de si el lienzo devuelve los puntos tal cual: rojo y azul.
        if (c.width === 2 && c.height === 1 && pintados.length) {
          d.set([255, 0, 0, 255, 0, 0, 255, 255]);
          return { data: d, width: w, height: h };
        }
        let s = 7;
        for (let i = 0; i < d.length; i += 4) {
          if (puntos === "vacia") continue;
          for (let k = 0; k < 3; k++) d[i + k] = (s = (s * 1103515245 + 12345) & 0x7fffffff) % 256;
          d[i + 3] = 255;
        }
        return { data: d, width: w, height: h };
      },
    } as unknown as CanvasRenderingContext2D;
  } as unknown as typeof original;
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = original;
  vi.restoreAllMocks();
  puntos = "ruido";
});

/** Una imagen abierta de 3000 x 2000, que no cuenta entre los lienzos del motor. */
function abierta(): Abierta {
  const src = { width: 3000, height: 2000 } as unknown as Abierta["src"];
  return { src, w: 3000, h: 2000, vectorial: false };
}
const vivos = (): HTMLCanvasElement[] => creados.filter((c) => c.width > 0 && c.height > 0);

describe("los lienzos del motor", () => {
  it("con una foto queda vivo solo el lienzo que se devuelve", async () => {
    const M = await import("./logo-motor");
    const p = M.preparar(abierta());
    expect(p.tipo).toBe("foto");
    expect(vivos()).toEqual([p.entera]);
  });

  it("una imagen abandonada porque llegó otra no deja ningún lienzo", async () => {
    const M = await import("./logo-motor");
    let pasos = 0;
    await expect(M.prepararSinTrabar(abierta(), () => ++pasos < 2)).rejects.toMatchObject({ motivo: "tarde" });
    expect(vivos()).toEqual([]);
  });

  it("una imagen que no trae nada tampoco", async () => {
    puntos = "vacia";
    const M = await import("./logo-motor");
    expect(() => M.preparar(abierta())).toThrow(M.LogoError);
    expect(vivos()).toEqual([]);
  });

  it("la ventana suelta la imagen que terminó de acomodarse cuando ya había llegado otra", () => {
    const ventana = readFileSync("src/ui/logo-ventana.ts", "utf8");
    expect(ventana).toMatch(/const p = await Motor\.prepararSinTrabar\(a, \(\) => t === turno\);\s*\n(?:\s*\/\/.*\n)*\s*if \(t !== turno\) return Motor\.soltarPreparado\(p\);/);
  });
});
