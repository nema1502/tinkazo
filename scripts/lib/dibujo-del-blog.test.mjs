import { describe, expect, it } from "vitest";
import { evaluarLuna, evaluarTarjetas, evaluarTecla } from "./dibujo-del-blog.mjs";

const mundo = (y) => ({ luna: { x: 200, y, w: 84, h: 84 }, renglones: [{ t: "Bajás un archivo", x: 40, y: 200, w: 240, h: 25 }, { t: "entran solo", x: 60, y: 225, w: 180, h: 25 }] });

describe("la luna del blog", () => {
  it("pasa si queda arriba, abajo o al costado de las letras", () => {
    expect(evaluarLuna([mundo(100), mundo(260)]).ok).toBe(true);
    const alCostado = mundo(210);
    alCostado.luna.x = 281;
    expect(evaluarLuna([alCostado]).ok).toBe(true);
  });

  it("falla si toca un renglón, aunque sea con el aro, y dice cuál", () => {
    expect(evaluarLuna([mundo(100), mundo(240)])).toEqual({ ok: false, detalle: "la luna queda detrás de: entran solo" });
    expect(evaluarLuna([mundo(120)]).detalle).toContain("Bajás un archivo");
  });

  it("con una foto detrás no hay luna que mirar, y a medias no se da por buena", () => {
    expect(evaluarLuna([{ sinLuna: true }, { sinLuna: true }]).ok).toBe(true);
    expect(evaluarLuna([{ sinLuna: true }, mundo(100)]).ok).toBe(false);
  });

  it("sin nada para medir no se da por buena", () => {
    expect(evaluarLuna([]).ok).toBe(false);
    expect(evaluarLuna([{ luna: { x: NaN, y: 0, w: 1, h: 1 }, renglones: mundo(0).renglones }]).ok).toBe(false);
    expect(evaluarLuna([{ ...mundo(0), renglones: [] }]).ok).toBe(false);
  });
});

describe("la tecla de la primera pantalla", () => {
  it("pasa si se ve entera y el toque es suyo", () => expect(evaluarTecla({ abajo: 750, alto: 768, tapan: [] })).toEqual({ ok: true, detalle: "termina en 750 de 768" }));

  it("falla si queda cortada o si algo se lleva el toque, y dice qué", () => {
    expect(evaluarTecla({ abajo: 790, alto: 768, tapan: [] })).toEqual({ ok: false, detalle: "le faltan 22 px para verse entera" });
    expect(evaluarTecla({ abajo: 700, alto: 768, tapan: ["bl-llama"] })).toEqual({ ok: false, detalle: "el toque se lo lleva: bl-llama" });
  });

  it("sin nada para medir no se da por buena", () => {
    for (const nada of [null, {}, { abajo: null, alto: 768, tapan: [] }]) expect(evaluarTecla(nada).ok).toBe(false);
  });
});

describe("la imagen de la tarjeta del blog", () => {
  it("pasa entera o con un recorte que no llega a la gente, y falla si la corta", () => {
    expect(evaluarTarjetas([1, 0.93]).ok).toBe(true);
    expect(evaluarTarjetas([1, 0.8])).toEqual({ ok: false, detalle: "se ve el 80 % del ancho" });
  });

  it("sin tarjeta, o con una imagen que no cargó, falla", () => {
    expect(evaluarTarjetas([]).ok).toBe(false);
    expect(evaluarTarjetas([null]).ok).toBe(false);
  });
});
