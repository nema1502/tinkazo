import { expect, it } from "vitest";
import { trozosEnCirculo } from "./trozos-en-circulo.mjs";

it("un armado en orden no tiene círculos, aunque varios traigan el mismo trozo", () => {
  expect(trozosEnCirculo({ portada: ["idioma"], herramienta: ["cuenta", "idioma"], cuenta: ["idioma"], idioma: [], suelto: ["afuera"] })).toEqual([]);
});
it("encuentra a dos que se importan entre sí, y al que está en el medio", () => {
  expect(trozosEnCirculo({ herramienta: ["cuenta"], cuenta: ["textos", "idioma"], textos: ["siguiente"], siguiente: ["cuenta"], idioma: [] })).toEqual([["cuenta", "siguiente", "textos"]]);
  expect(trozosEnCirculo({ a: ["b"], b: ["a"], c: ["d"], d: ["c"] })).toEqual([["a", "b"], ["c", "d"]]);
});
