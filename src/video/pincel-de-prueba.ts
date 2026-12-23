/** Un pincel de mentira para las pruebas: no pinta, anota cada texto y cada cartel con el lugar que ocupa en el cuadro. */

import { vi } from "vitest";
import type { Pincel } from "./tipos";

export interface Caja {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export interface Texto extends Caja {
  readonly texto: string;
}
export interface PincelDePrueba {
  readonly c: Pincel;
  readonly textos: Texto[];
  readonly carteles: Caja[];
  /** Cada imagen que se dibujó entera en su lugar, con lo que medía. */
  readonly imagenes: (Caja & { readonly de: { readonly width: number; readonly height: number } })[];
  limpiar(): void;
}

/** Cuánto mide una letra, en tamaños: ancha, como la más ancha de las letras del sistema en negrita. */
const LETRA = 0.62;

export function pincelDePrueba(): PincelDePrueba {
  // Escala y corrimiento: lo que gira un letrero es tan poco que no cambia si entra.
  let m = { x: 0, y: 0, e: 1, f: 1 };
  const pila: (typeof m)[] = [], textos: Texto[] = [], carteles: Caja[] = [], imagenes: PincelDePrueba["imagenes"] = [];
  const caja = (x: number, y: number, w: number, h: number): Caja => ({ x0: m.x + x * m.e, y0: m.y + y * m.f, x1: m.x + (x + w) * m.e, y1: m.y + (y + h) * m.f });
  const suyo: Record<string, unknown> = {
    font: "", textAlign: "left", globalAlpha: 1,
    save: () => void pila.push(m), restore: () => void (m = pila.pop() ?? m),
    translate: (x: number, y: number) => void (m = { ...m, x: m.x + x * m.e, y: m.y + y * m.f }),
    scale: (e: number, f: number) => void (m = { ...m, e: m.e * e, f: m.f * f }),
    setTransform: (e: number, _b: number, _c: number, f: number, x: number, y: number) => void (m = { x, y, e, f }),
    measureText: (t: string) => ({ width: t.length * LETRA * parseFloat(/([\d.]+)px/.exec(String(suyo["font"]))?.[1] ?? "0") }),
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
    roundRect: (x: number, y: number, w: number, h: number) => void carteles.push(caja(x, y, w, h)),
    canvas: { width: 0, height: 0 }, strokeText() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }),
    transform: (a: number, b: number, c: number, d: number, x: number, y: number) => void (m = { x: m.x + x * m.e, y: m.y + y * m.f, e: m.e * Math.hypot(a, b), f: m.f * Math.hypot(c, d) }),
    drawImage: (de: { width: number; height: number }, x: number, y: number, w?: number, h?: number, ...recorte: number[]) => void (recorte.length || imagenes.push({ de, ...caja(x, y, w ?? de.width, h ?? de.height) })),
    fillText(texto: string, x: number, y: number) {
      const px = parseFloat(/([\d.]+)px/.exec(String(suyo["font"]))?.[1] ?? "0"), w = texto.length * LETRA * px, al = suyo["textAlign"];
      textos.push({ texto, ...caja(al === "center" ? x - w / 2 : x, y - px * 0.75, w, px) });
    },
  };
  const c = new Proxy(suyo, { get: (o, k) => (k in o ? o[String(k)] : () => undefined), set: (o, k, v) => ((o[String(k)] = v), true) }) as unknown as Pincel;
  return { c, textos, carteles, imagenes, limpiar: () => void (textos.length = carteles.length = imagenes.length = 0) };
}

/** Una página de mentira, donde un lienzo nuevo es otro pincel que nadie mira. */
export function conLienzosDePrueba(): void {
  vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {}, createElement: () => ({ width: 0, height: 0, getContext: () => pincelDePrueba().c }) });
  vi.stubGlobal("Path2D", class {});
}
