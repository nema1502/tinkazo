import { describe, expect, it } from "vitest";
import { premioDeLugarEn, premiosDeLosLugares } from "./lugares-de-meta";

/**
 * La lectura del premio de cada lugar en el texto sellado: la usan el resultado, la línea del lugar, el pago y «No está».
 * Solo lee el texto: el orden de los lugares es el de los ganadores que dio el sorteo.
 */

const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";

describe("el premio de un lugar", () => {
  it("con premios por lugar, devuelve el de ese lugar", () => {
    expect([1, 2, 3].map((l) => premioDeLugarEn(TRES, l))).toEqual(["Bici", "Termo", "Libro"]);
  });

  it("un lugar sin premio escrito, o que no está en el texto, da vacío y no el de otro lugar", () => {
    const sinElSegundo = "1.er premio: Bici, 3.er premio: Libro";
    expect(premioDeLugarEn(sinElSegundo, 2)).toBe("");
    expect(premioDeLugarEn(sinElSegundo, 4)).toBe("");
  });

  it("sin lugares (un solo premio, un sorteo de antes) no hay lugar que leer", () => {
    expect(premioDeLugarEn("Termo", 1)).toBeNull();
    expect(premioDeLugarEn("", 2)).toBeNull();
  });
});

describe("los premios que se reponen con «No está»", () => {
  it("son los de los lugares de quien no está, en ese orden", () => {
    expect(premiosDeLosLugares(TRES, [3, 1])).toEqual(["Libro", "Bici"]);
  });

  it("el que en este aparato solo tiene su número dice de qué sorteo es, y uno que alguien llamó Premio 2 queda como está", () => {
    expect(premiosDeLosLugares("4 en orden: Bici, Premio 3 x2, Termo.", [2, 1])).toEqual(["Premio 3 del sorteo anterior", "Bici"]);
    expect(premiosDeLosLugares("3 in order: Bike, Prize 2, Mug.", [2])).toEqual(["Prize 2 of the previous draw"]);
    expect(premiosDeLosLugares("1.er premio: Premio 2, 2.º premio: Premio 1", [1])).toEqual(["Premio 2"]);
  });

  it("el que quedó sin nombre va con el número con que lo cuenta la pantalla, y nunca vacío ni con el premio de otro", () => {
    // El último lugar es el que sale primero.
    expect(premiosDeLosLugares("6 en orden: Bici, Termo, - x4.", [6, 3, 1])).toEqual(["Premio 1 del sorteo anterior", "Premio 4 del sorteo anterior", "Bici"]);
    expect(premiosDeLosLugares("6 in order: Bike, Mug, - x4.", [5])).toEqual(["Prize 2 of the previous draw"]);
    // Uno que quien organiza dejó sin premio en el medio sigue sin premio.
    expect(premiosDeLosLugares("4 en orden: Bici, -, Termo x2.", [2])).toEqual([""]);
  });

  it("un lugar sin premio, si se junta con uno que lo tiene, va con su número: si no, el premio de uno se leería como el de los dos", () => {
    expect(premiosDeLosLugares("4 en orden: Bici, -, Termo x2.", [2, 3], [3, 2])).toEqual(["Premio 3 del sorteo anterior", "Termo"]);
    // Tres ganadores y el último sin premio: el texto no dice cuántos son, y el número lo da la pantalla.
    expect(premiosDeLosLugares("1.er premio: Bici, 2.º premio: Termo", [2, 3], [2, 1])).toEqual(["Termo", "Premio 1 del sorteo anterior"]);
    expect(premiosDeLosLugares("1st prize: Bike, 3rd prize: Mug", [1, 2], [3, 2])).toEqual(["Bike", "Prize 2 of the previous draw"]);
    // Solo sin premio sigue sin premio.
    expect(premiosDeLosLugares("1.er premio: Bici, 2.º premio: Termo", [3], [1])).toEqual([""]);
  });

  it("sin lugares no hay lista: se repone el premio sellado entero", () => {
    expect(premiosDeLosLugares("Una polera", [2])).toBeNull();
  });
});
