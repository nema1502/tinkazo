// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clave } from "../personajes/clave";
import { clavesDeLista } from "../personajes/lista";
import { crearGentio } from "../ui/show/gentio";
import { carasDe } from "./caras";

describe("las caras del video", () => {
  it("son las de la lista entera, en su orden, y quien está dos veces tiene una sola", () => {
    const lista = ["Ana Mamani", "Beto Quispe", "Ana Mamani", "", "Nora Flores"], caras = carasDe(lista);
    expect([caras[0], caras[1], caras[4]]).toEqual((([a, b, , d]) => [a, b, d])(clavesDeLista(["Ana Mamani", "Beto Quispe", "", "Nora Flores"])));
    expect(caras[2]).toBe(caras[0]);
    expect(caras[3]).toBeNull();
  });

  it("quien tiene varias participaciones es una sola persona, la misma del juego", () => {
    history.replaceState(null, "", "/?modo=varias");
    const lista = ["Ana Mamani (1/2)", "Ana Mamani (2/2)", "Beto Quispe (1/2)", "Beto Quispe (2/2)"], caras = carasDe(lista), g = crearGentio(lista);
    history.replaceState(null, "", "/");
    expect(caras[0]).not.toBeNull();
    expect(caras[1]).toBe(caras[0]);
    expect(new Set(caras).size).toBe(2);
    expect(caras).toEqual(lista.map((n) => g.clave(n)));
  });

  it("con cientos de personas sale la de su nombre, sin mirar toda la lista", () => {
    const lista = Array.from({ length: 301 }, (_, i) => `Persona ${i}`), caras = carasDe(lista);
    expect(caras).toEqual(lista.map((n) => clave(n)));
  });
});
