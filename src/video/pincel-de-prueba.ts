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
  limpiar(): void;
}

/** Cuánto mide una letra, en tamaños: ancha, como la más ancha de las letras del sistema en negrita. */
const LETRA = 0.62;

export function pincelDePrueba(): PincelDePrueba {
  // Escala y corrimiento: lo que gira un letrero es tan poco que no cambia si entra.
  let m = { x: 0, y: 0, e: 1, f: 1 };
  const pila: (typeof m)[] = [], textos: Texto[] = [], carteles: Caja[] = [];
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
    canvas: { width: 0, height: 0 }, strokeText() {},
    fillText(texto: string, x: number, y: number) {
      const px = parseFloat(/([\d.]+)px/.exec(String(suyo["font"]))?.[1] ?? "0"), w = texto.length * LETRA * px, al = suyo["textAlign"];
      textos.push({ texto, ...caja(al === "center" ? x - w / 2 : x, y - px * 0.75, w, px) });
    },
  };
  const c = new Proxy(suyo, { get: (o, k) => (k in o ? o[String(k)] : () => undefined), set: (o, k, v) => ((o[String(k)] = v), true) }) as unknown as Pincel;
  return { c, textos, carteles, limpiar: () => void (textos.length = carteles.length = 0) };
}

/** Una página de mentira, donde un lienzo nuevo es otro pincel que nadie mira. */
export const conLienzosDePrueba = (): void => void vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => pincelDePrueba().c }) });
