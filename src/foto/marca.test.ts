import { describe, expect, it } from "vitest";
import type { ColorDeCampana } from "../campana/modelo";
import { medidorDePrueba } from "./letra-de-prueba";
import { colorDeLaMarca, COLORES_DE_LA_MARCA, franjaDeLaMarca, iniciales, logoClaro, marcaSobreElColor, type MarcaDeEmpresa } from "./marca";
import { COLOR, contraste, letraSobre, type Pieza } from "./medir";

/** La marca de una empresa en sus fotos: su color, sus iniciales, su logo y la placa que lleva debajo. */

/** Píxeles RGBA de un logo: tantos de cada color, con su alfa. */
function pixeles(...partes: Array<readonly [r: number, g: number, b: number, alfa: number, cuantos: number]>): Uint8ClampedArray {
  return Uint8ClampedArray.from(partes.flatMap(([r, g, b, a, n]) => Array.from({ length: n }, () => [r, g, b, a]).flat()));
}
/** Lo transparente alrededor del logo: un cuarto de la imagen. */
const FONDO = [0, 0, 0, 0, 25] as const;

describe("un logo claro sobre transparente va sobre la placa oscura", () => {
  const BLANCO = [255, 255, 255, 255] as const;
  const NEGRO = [0, 0, 0, 255] as const;
  it.each([
    ["blanco puro", pixeles(FONDO, [...BLANCO, 75]), true],
    ["gris claro", pixeles(FONDO, [204, 204, 204, 255, 75]), true],
    ["dos colores claros, blanco y amarillo claro", pixeles(FONDO, [...BLANCO, 40], [255, 236, 153, 255, 35]), true],
    ["amarillo", pixeles(FONDO, [255, 210, 77, 255, 75]), true],
    ["blanco con un detalle negro chico", pixeles(FONDO, [...BLANCO, 71], [...NEGRO, 4]), true],
    ["mitad negro y mitad blanco", pixeles(FONDO, [...BLANCO, 38], [...NEGRO, 37]), false],
    ["un logo oscuro", pixeles(FONDO, [26, 26, 26, 255, 75]), false],
    ["dos colores, azul oscuro con un poco de amarillo", pixeles(FONDO, [11, 61, 145, 255, 52], [242, 183, 5, 255, 23]), false],
    // Como el de Nora Café de las capturas: un cuadrado marrón con un círculo crema adentro. En la oscura su contorno se perdería.
    ["un contorno oscuro con el centro claro", pixeles(FONDO, [107, 62, 38, 255, 49], [255, 246, 233, 255, 26]), false],
    // Un azul medio se ve en las dos placas: no hay nada que lo mande a la oscura.
    ["un color medio", pixeles(FONDO, [43, 140, 190, 255, 75]), false],
  ] as const)("%s: %s", (_n, rgba, claro) => {
    expect(logoClaro(rgba)).toBe(claro);
  });

  it("va a la oscura solo si menos de un 10 % de lo opaco es oscuro", () => {
    // De 100 opacos: 9 negros todavía va, 10 ya no.
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 91], [...NEGRO, 9]))).toBe(true);
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 90], [...NEGRO, 10]))).toBe(false);
  });

  it("y si más de la mitad de lo opaco es claro", () => {
    // Con un azul medio, que no es ni claro ni oscuro: 51 blancos de 100 va, 50 no.
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 51], [43, 140, 190, 255, 49]))).toBe(true);
    expect(logoClaro(pixeles([0, 0, 0, 0, 30], [...BLANCO, 50], [43, 140, 190, 255, 50]))).toBe(false);
  });

  it("un píxel es claro si no llega a 3 a 1 contra el blanco, y oscuro si no llega a 3 a 1 contra la placa oscura", () => {
    // El gris 150 tiene una luminancia de 0,305 y 2,96 a 1 contra el blanco: claro. El 148, 0,296 y 3,0 a 1: no.
    expect(logoClaro(pixeles(FONDO, [150, 150, 150, 255, 75]))).toBe(true);
    expect(logoClaro(pixeles(FONDO, [148, 148, 148, 255, 75]))).toBe(false);
    // El gris 96 tiene 0,117 y 2,9 a 1 contra la oscura: oscuro, y un quinto de él la frena. El 99, 0,125 y 3,1 a 1: no.
    expect(logoClaro(pixeles(FONDO, [...BLANCO, 60], [96, 96, 96, 255, 15]))).toBe(false);
    expect(logoClaro(pixeles(FONDO, [...BLANCO, 60], [99, 99, 99, 255, 15]))).toBe(true);
  });

  it("solo cuenta un logo con fondo transparente: uno que trae su fondo blanco, como el de Con fondo blanco, queda en la placa blanca", () => {
    expect(logoClaro(pixeles([255, 255, 255, 255, 90], [26, 26, 26, 255, 10]))).toBe(false);
    // Desde un 2 % de transparencia el fondo ya es transparente.
    expect(logoClaro(pixeles([0, 0, 0, 0, 3], [255, 255, 255, 255, 97]))).toBe(true);
  });

  it("los píxeles de menos de media opacidad no cuentan, y sin opacos no es claro", () => {
    expect(logoClaro(pixeles(FONDO, [26, 26, 26, 255, 30], [255, 255, 255, 127, 45]))).toBe(false);
    expect(logoClaro(pixeles(FONDO, [255, 255, 255, 128, 75]))).toBe(true);
    expect(logoClaro(pixeles(FONDO))).toBe(false);
    expect(logoClaro(new Uint8ClampedArray())).toBe(false);
  });
});

describe("las iniciales", () => {
  it.each([
    ["Alcancía Andina", "AA"],
    ["Banco de la Plaza", "BP"],
    ["The Coffee Shop", "CS"],
    ["nora café", "NC"],
    ["Tinkazo", "T"],
    ["ñandú", "Ñ"],
    ["7 Lagos", "7L"],
    ["★ Estrella del Sur", "ES"],
    ["de la", "DL"],
    ["★★★", "★"],
  ])("%s da %s", (nombre, esperadas) => {
    expect(iniciales(nombre)).toBe(esperadas);
  });
});

describe("los seis colores", () => {
  const colores = Object.keys(COLORES_DE_LA_MARCA) as ColorDeCampana[];

  it("son los seis de la campaña, y sobre todos se lee la letra que va encima", () => {
    expect(colores).toEqual(["rojo", "naranja", "amarillo", "verde", "azul", "morado"]);
    for (const c of colores) expect(contraste(letraSobre(COLORES_DE_LA_MARCA[c]), COLORES_DE_LA_MARCA[c]), c).toBeGreaterThanOrEqual(4.5);
  });

  it("sin color va el rosa de la casa, como en la página de la campaña", () => {
    expect(colorDeLaMarca(null)).toBe("#ff5cb3");
    expect(colorDeLaMarca("verde")).toBe("#17c3b2");
  });
});

describe("el emblema y el nombre", () => {
  const medir = medidorDePrueba();
  const marca = (logo?: MarcaDeEmpresa["logo"]): MarcaDeEmpresa => ({ nombre: "Café del Centro", color: "#17c3b2", ...(logo ? { logo } : {}) });
  const franja = (m: MarcaDeEmpresa): Pieza[] => franjaDeLaMarca(medir, m, 1080, 164, 72, 112, 72);
  const sobre = (m: MarcaDeEmpresa): Pieza[] => marcaSobreElColor(medir, m, 1080, 64, 262, 140, 84);

  it("sin logo van las iniciales: sobre el color de la marca en la franja blanca, y sobre blanco en la vertical", () => {
    expect(franja(marca())).toContainEqual(expect.objectContaining({ tipo: "muesca", w: 112, h: 112, color: "#17c3b2" }));
    expect(sobre(marca())).toContainEqual(expect.objectContaining({ tipo: "muesca", w: 140, h: 140, color: COLOR.blanco }));
    for (const ps of [franja(marca()), sobre(marca())]) expect(ps).toContainEqual(expect.objectContaining({ que: "iniciales", texto: "CC" }));
  });

  it("con logo va el logo, entero y con su forma, y ninguna inicial. Uno apaisado va más ancho", () => {
    for (const proporcion of [0.5, 1, 3, 6]) {
      for (const ps of [franja(marca({ proporcion, claro: false })), sobre(marca({ proporcion, claro: false }))]) {
        const logo = ps.find((p) => p.tipo === "logo");
        if (logo?.tipo !== "logo") throw new Error("sin logo");
        expect(Math.abs(logo.w / logo.h / proporcion - 1)).toBeLessThan(0.05);
        expect(ps.some((p) => p.tipo === "texto" && p.que === "iniciales")).toBe(false);
        // El nombre queda a su derecha, sin tocarlo.
        for (const t of ps) if (t.tipo === "texto") expect(t.x).toBeGreaterThan(logo.x + logo.w);
      }
    }
  });

  it("un logo claro lleva una placa oscura debajo, también en la franja blanca", () => {
    for (const ps of [franja(marca({ proporcion: 1, claro: true })), sobre(marca({ proporcion: 1, claro: true }))]) {
      expect(ps).toContainEqual(expect.objectContaining({ tipo: "caja", color: COLOR.noche }));
    }
    expect(franja(marca({ proporcion: 1, claro: false })).filter((p) => p.tipo === "caja")).toHaveLength(1);
    expect(sobre(marca({ proporcion: 1, claro: false }))).toContainEqual(expect.objectContaining({ tipo: "caja", color: COLOR.blanco }));
  });
});
