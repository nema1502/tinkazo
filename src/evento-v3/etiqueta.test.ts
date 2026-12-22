import { describe, expect, it } from "vitest";
import { bytesToHex } from "@noble/hashes/utils.js";
import { prizeLabel, programHash } from "../protocol/v3";
import { etiquetaDe, leerEtiqueta } from "./etiqueta";

describe("la etiqueta numerada de un premio", () => {
  it("lleva el número del programa, y se lee de vuelta sin él", () => {
    expect(etiquetaDe(4, "Taza", "es")).toBe("4. Taza");
    expect(leerEtiqueta("4. Taza")).toEqual({ numero: 4, texto: "Taza" });
  });

  it("no parte el texto que trae su propio número o puntos", () => {
    for (const texto of ["3. Sticker", "Vale de Bs. 50", "2x1 en la feria", "N.º 5"]) {
      expect(leerEtiqueta(etiquetaDe(12, texto, "es"))).toEqual({ numero: 12, texto });
    }
  });

  it("nunca va vacía: un premio sin texto se llama Premio, o Prize en inglés, y en pantalla se ve solo eso", () => {
    // El espacio de ancho cero y el braille vacío no se ven, aunque sean algo escrito.
    for (const nada of ["", "  ", " \n ", "\u{200B}", "\u{2800}"]) {
      expect([etiquetaDe(1, nada, "es"), etiquetaDe(1, nada, "en")], JSON.stringify(nada)).toEqual(["1. Premio", "1. Prize"]);
    }
    expect(leerEtiqueta("1. Premio")).toEqual({ numero: 1, texto: "Premio" });
    // La página de comprobación le encuentra el número. Con solo «1.» no podía, y la marcaba en amarillo.
    expect([prizeLabel("1. Prize"), prizeLabel("1.")]).toEqual([{ number: 1, name: "Prize" }, { number: null, name: "1." }]);
  });

  it("junta los espacios y los saltos de línea, que en una etiqueta no valen", () => {
    expect(etiquetaDe(2, " Bici \n de  montaña ", "es")).toBe("2. Bici de montaña");
  });

  it("muestra entera una etiqueta que no se armó acá", () => {
    for (const ajena of ["Taza", "1.", "04. Taza", "0. Taza", "4.Taza", ". Taza", "1e3. Taza", "Sr. Oso", "99999999999999999999. Taza"]) {
      expect(leerEtiqueta(ajena)).toEqual({ numero: null, texto: ajena });
    }
    // Con espacios de más es la misma etiqueta: la huella del programa también los recorta.
    expect(leerEtiqueta(" 4. Taza")).toEqual({ numero: 4, texto: "Taza" });
  });

  it("dos premios con el mismo texto son dos premios en la huella", () => {
    const huella = (numeros: number[]): string => bytesToHex(programHash(numeros.map((n) => etiquetaDe(n, "Sticker", "es"))));
    expect(huella([3, 4])).not.toBe(huella([4, 5]));
    expect(huella([3, 4])).toBe(huella([3, 4]));
  });

  it("el número va desde 1", () => {
    for (const malo of [0, -1, 1.5, Number.NaN]) expect(() => etiquetaDe(malo, "Taza", "es")).toThrow(RangeError);
  });
});
