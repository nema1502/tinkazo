import { describe, expect, it } from "vitest";
import { problemasDeLaLista } from "./idioma.mjs";

const opcion = (id, cambios = {}) => ({ id, x: 20, y: 80, ancho: 280, alto: 60, der: 300, sobra: 0, seToca: true, ...cambios });
const bien = {
  portada: true,
  vista: 320,
  doc: 320,
  boton: { x: 200, y: 10, ancho: 52, alto: 48, der: 252 },
  lista: { x: 20, y: 66, ancho: 290, alto: 190, der: 310 },
  opciones: [opcion("es"), opcion("en"), opcion("pt")],
};

describe("la medida de la lista de idiomas", () => {
  it("no dice nada de una lista que entra y se toca", () => {
    expect(problemasDeLaLista(bien)).toEqual([]);
  });

  it("dice cada cosa que está mal", () => {
    expect(problemasDeLaLista({ ...bien, boton: { ...bien.boton, ancho: 40 } })).toEqual(["el botón mide 40x48"]);
    expect(problemasDeLaLista({ ...bien, lista: { ...bien.lista, der: 330 } })).toEqual(["la lista va de 20 a 330 en 320"]);
    expect(problemasDeLaLista({ ...bien, doc: 340 })).toEqual(["la página se corre de lado: 340 en 320"]);
    expect(problemasDeLaLista({ ...bien, opciones: [opcion("es", { alto: 30 }), opcion("en", { sobra: 4 }), opcion("pt", { seToca: false })] })).toEqual([
      "es mide 30 de alto",
      "el texto de en se sale",
      "pt está tapado",
    ]);
    expect(problemasDeLaLista({ ...bien, opciones: [opcion("es"), opcion("en")] })).toEqual(["2 idiomas"]);
    // Fuera de la portada, español e inglés, y nada más.
    expect(problemasDeLaLista({ ...bien, portada: false, opciones: [opcion("es"), opcion("en")] })).toEqual([]);
    expect(problemasDeLaLista({ ...bien, portada: false })).toEqual(["3 idiomas"]);
  });
});
