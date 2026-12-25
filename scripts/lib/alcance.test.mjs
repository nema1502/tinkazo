// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { medirAlcance } from "./alcance.mjs";

/**
 * jsdom no dibuja: cada caja dice en `data-caja` su alto, dónde empieza adentro de la ventana y cuánto mide lo de adentro. Acercar un botón corre
 * todas las cajas que lo contienen, también las que tienen overflow hidden, que es lo que hace un navegador de verdad.
 */
const ALTO = 640;
const caja = (e) => (e.dataset?.caja ?? "").split(" ").map(Number);
const corrido = (e) => {
  let y = 0;
  for (let p = e.parentElement; p; p = p.parentElement) y += p.scrollTop;
  return y;
};

// jsdom no separa los dos ejes de `overflow`.
const ejes = (v) => `overflow-x: ${v.split(" ")[0]}; overflow-y: ${v.split(" ").at(-1)}`;

function ventana({ vt = "hidden", cuerpo = "visible", contenido = ALTO }) {
  document.body.innerHTML = `<div class="ent-vt" style="${ejes(vt)}" data-caja="0 ${ALTO}"><div class="ent-cuerpo" style="${ejes(cuerpo)}" data-caja="0 ${ALTO} ${contenido}"><button data-caja="20 60">Correo</button><button data-caja="${contenido - 80} 60">Billetera</button></div></div>`;
  return medirAlcance(".ent-vt");
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function () {
    return this === document.documentElement ? ALTO : (caja(this)[1] ?? 0);
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(1000);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function () {
    return caja(this)[2] ?? caja(this)[1] ?? 0;
  });
  Element.prototype.getBoundingClientRect = function () {
    const [arriba = 0, alto = ALTO] = this.dataset?.caja ? caja(this) : [], top = arriba - corrido(this);
    return { top, bottom: top + alto, left: 0, right: 1000, width: 1000, height: alto };
  };
  Element.prototype.scrollIntoView = function () {
    const falta = this.getBoundingClientRect().bottom - ALTO;
    const c = this.closest(".ent-cuerpo");
    if (falta > 0) (getComputedStyle(c).overflowY === "visible" ? c.parentElement : c).scrollTop += falta;
  };
});

describe("si lo de una ventana se alcanza", () => {
  it("lo que entra se alcanza, y nada queda cortado", () => {
    expect(ventana({})).toMatchObject({ entra: true, inalcanzables: [], cortado: 0, n: 2 });
  });

  it("un botón que quedó abajo de una caja que nadie puede recorrer no se alcanza, aunque el navegador la corra solo", () => {
    expect(ventana({ contenido: 900 })).toMatchObject({ entra: true, recorre: false, inalcanzables: ["Billetera"], cortado: 260 });
  });

  it("si la ventana o su cuerpo se recorren, se alcanza", () => {
    expect(ventana({ vt: "hidden auto", contenido: 900 })).toMatchObject({ inalcanzables: [], cortado: 0 });
    expect(ventana({ cuerpo: "hidden auto", contenido: 900 })).toMatchObject({ recorre: true, inalcanzables: [], cortado: 0 });
  });

  it("sin la ventana no hay nada que medir", () => {
    document.body.innerHTML = "";
    expect(medirAlcance(".ent-vt")).toBeNull();
  });
});
