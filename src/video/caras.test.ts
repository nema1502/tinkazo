import { describe, expect, it } from "vitest";
import { clave } from "../personajes/clave";
import { clavesDeLista } from "../personajes/lista";
import { carasDe } from "./caras";

describe("las caras del video", () => {
  it("son las de la lista entera, en su orden, y quien está dos veces tiene una sola", () => {
    const lista = ["Ana Mamani", "Beto Quispe", "Ana Mamani", "", "Nora Flores"], caras = carasDe(lista);
    expect([caras[0], caras[1], caras[4]]).toEqual((([a, b, , d]) => [a, b, d])(clavesDeLista(["Ana Mamani", "Beto Quispe", "", "Nora Flores"])));
    expect(caras[2]).toBe(caras[0]);
    expect(caras[3]).toBeNull();
  });

  it("con cientos de personas sale la de su nombre, sin mirar toda la lista", () => {
    const lista = Array.from({ length: 301 }, (_, i) => `Persona ${i}`), caras = carasDe(lista);
    expect(caras).toEqual(lista.map((n) => clave(n)));
  });
});
