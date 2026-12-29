import { describe, expect, it } from "vitest";
import { mirarTinta, placaDe, formaDe, type Imagen, type Visto } from "../../logo-apoyo";
import { cantoLiso, colorDeLaMarca, CREMA, dondeEsta, fondoPara, medidas } from "./tela-de-la-pancarta";

type Punto = readonly [number, number, number, number];
const NADA: Punto = [0, 0, 0, 0];
/** Un archivo de logo, pintado punto por punto. */
function archivo(w: number, h: number, pinta: (x: number, y: number) => Punto): Imagen {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(pinta(x, y), (y * w + x) * 4);
  return { d, w, h };
}
const mirar = (im: Imagen): Visto => ({ tinta: mirarTinta(im), placa: placaDe(im), forma: formaDe(im) }), fondo = (im: Imagen) => fondoPara(mirar(im), cantoLiso(im.d, im.w, im.h), (atras) => dondeEsta(im.d, im.w, im.h, atras));
/** Unas letras: barras paradas en el medio, con aire alrededor. */
const letras = (color: Punto, atras: Punto = NADA) => (x: number, y: number): Punto => (y > 30 && y < 50 && x > 12 && x < 108 && x % 12 < 5 ? color : atras);

describe("la tela para cada logo", () => {
  it("uno blanco y uno amarillo claro van sobre lo oscuro, y uno negro, sobre la crema", () => {
    expect(fondo(archivo(120, 80, letras([255, 255, 255, 255]))).tela).toBe("#171126");
    expect(fondo(archivo(120, 80, letras([255, 226, 122, 255]))).tela).toBe("#171126");
    expect(fondo(archivo(120, 80, letras([0, 0, 0, 255]))).tela).toBe(CREMA);
  });

  it("uno con fondo liso le da su color a la tela, y del archivo se usa solo lo que tiene tinta", () => {
    const f = fondo(archivo(120, 80, letras([20, 90, 60, 255], [255, 255, 255, 255])));
    expect(f).toMatchObject({ tela: "#ffffff", foto: false });
    expect(f.recorte[0]).toBeCloseTo(13 / 120, 1);
    expect(f.recorte[1]).toBeCloseTo(31 / 80, 1);
  });

  it("de unas letras muy finas usa justo lo que ocupan, aunque de lejos casi no se vean", () => {
    const f = fondo(archivo(512, 171, (x, y) => (y >= 76 && y < 96 && x >= 6 && x < 506 && x % 13 === 6 ? [35, 48, 61, 255] : NADA)));
    expect(f.recorte).toEqual([6 / 512, 76 / 171, 501 / 512, 96 / 171]);
  });

  it("uno con una foto de fondo va entero, y la tela no toma el color de una esquina", () => {
    const f = fondo(archivo(120, 80, (x, y) => [x * 2, y * 3, 120, 255]));
    expect(f).toEqual({ tela: CREMA, recorte: [0, 0, 1, 1], foto: true });
  });

  it("uno redondo va entero, con su propio color", () => {
    const f = fondo(archivo(100, 100, (x, y) => (Math.hypot(x - 49.5, y - 49.5) > 49.5 ? NADA : y > 45 && y < 55 && x > 30 && x < 70 ? [255, 255, 255, 255] : [12, 95, 168, 255])));
    expect(f).toMatchObject({ tela: CREMA, foto: false });
    f.recorte.forEach((v, i) => expect(v).toBeCloseTo(i < 2 ? 0 : 1, 1));
  });

  it("el borde lleva el color de la marca, y si no tiene, ninguno", () => {
    const verde = mirar(archivo(120, 80, letras([20, 110, 80, 255])));
    expect(colorDeLaMarca(verde, CREMA)).toBe("#146e50");
    expect(colorDeLaMarca(mirar(archivo(120, 80, letras([0, 0, 0, 255]))), CREMA)).toBeNull();
    // Uno que en esa tela casi no se ve no sirve de borde.
    expect(colorDeLaMarca(mirar(archivo(120, 80, letras([255, 226, 122, 255]))), CREMA)).toBeNull();
  });
});

describe("las medidas del dibujo", () => {
  it("nunca pasa de 1024 de lado, el logo no se deforma y queda en el medio con su aire", () => {
    for (const p of [9, 3, 1.4, 1, 0.7, 0.4]) {
      const { w, h, logo, placa } = medidas(p);
      expect(Math.max(w, h)).toBeLessThanOrEqual(1024);
      expect(logo.w / logo.h).toBeCloseTo(p, 5);
      expect(logo.x).toBeCloseTo(w - logo.x - logo.w, 5);
      expect(logo.y).toBeCloseTo(h - logo.y - logo.h, 5);
      expect(Math.min(logo.x, logo.y)).toBeGreaterThan(0.1 * h);
      // La placa de la tarima lo lleva entero, sin agarrar el borde de la tela.
      expect(placa.x * w).toBeLessThan(logo.x);
      expect(placa.y * h).toBeGreaterThan(0.055 * 1.16 * h);
      expect(placa.y + placa.h).toBeLessThan(1);
    }
  });
});
