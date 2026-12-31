import { afterEach, describe, expect, it } from "vitest";
import { canonicalList } from "../../protocol/canonical";
import { cargaQueSuma, nuevosPara, ponerCargaQueSuma, quitarDeLaLista, sumarALaLista } from "./sumar-lista";

/** Agregar más suma, nunca pisa (#626, parte 5): lo que se suma, sin página. */
afterEach(() => ponerCargaQueSuma(() => false));

describe("sumar un archivo a la lista que ya hay", () => {
  it("agrega al final, en su orden, solo a quien todavía no está", () => {
    expect(sumarALaLista("Ana Rojas\nBeto Mamani", "Carla Suarez\nAna Rojas\nDiego Flores")).toEqual({
      texto: "Ana Rojas\nBeto Mamani\nCarla Suarez\nDiego Flores",
      sumados: 2,
    });
  });

  it("sin nadie nuevo, la lista queda tal cual", () => {
    expect(sumarALaLista("Ana Rojas\nBeto Mamani\n", "Beto Mamani\n\nAna Rojas")).toEqual({ texto: "Ana Rojas\nBeto Mamani\n", sumados: 0 });
  });

  it("no repite a nadie que venga dos veces en el archivo, ni deja renglones vacíos", () => {
    expect(sumarALaLista("Ana Rojas\n\n", "Carla Suarez\r\n\r\nCarla Suarez\n  Diego Flores  ")).toEqual({
      texto: "Ana Rojas\nCarla Suarez\nDiego Flores",
      sumados: 2,
    });
  });

  it("dos con el mismo apellido y su nombre detrás de la coma son dos, y el mismo renglón no se repite", () => {
    expect(sumarALaLista("Ana Rojas", "Mamani, Juan\nMamani, Rosa\nMamani,  Juan\nAna Rojas, Listo\nBeto, 3\nBeto, 2")).toEqual({ texto: "Ana Rojas\nMamani, Juan\nMamani, Rosa\nBeto, 3", sumados: 2 });
    expect(sumarALaLista("Mamani, Juan", "Mamani, Rosa\nMamani, Juan").texto).toBe("Mamani, Juan\nMamani, Rosa");
  });

  it("cuenta los que de verdad crecen en la lista que se sella: el que espera la respuesta por su coma todavía no es otro", () => {
    for (const [antes, nueva, cuantos] of [["Mamani, Juan", "Mamani, Rosa", 0], ["Ana Paz, Capitana", "Ana Paz, Delegada\nBeto", 1], ["Ana", "Ana, Beto, Carla", 0]] as const) {
      const r = sumarALaLista(antes, nueva);
      expect(r.sumados, nueva).toBe(cuantos);
      expect(canonicalList(r.texto).length - canonicalList(antes).length, nueva).toBe(cuantos);
      expect(r.texto.split("\n"), nueva).toHaveLength(1 + nueva.split("\n").length);
    }
  });

  it("lo mismo otra vez no suma a nadie, y al sacarlo queda la lista de antes", () => {
    for (const antes of ["Ana Paz", "Ana Paz\nMamani, Juan", "Ana, Beto, Carla", "Ana Paz, Capitana\nPaz, Ana"]) {
      for (const nueva of ["Ana Paz, A\nAna Paz, B\nBeto Luna", "Mamani, Juan\nMamani, Rosa", "Ana, Beto, Carla\nDani, Eva, Fito", "Ana Paz\nBeto Luna\nBeto Luna"]) {
        const { texto } = sumarALaLista(antes, nueva), que = `${antes} con ${nueva}`;
        expect(sumarALaLista(texto, nueva), que).toEqual({ texto, sumados: 0 });
        expect(quitarDeLaLista(texto, nuevosPara(antes, nueva)).texto, que).toBe(antes);
      }
    }
  });

  it("con la lista vacía es el archivo", () => {
    expect(sumarALaLista("", "Carla Suarez\nDiego Flores")).toEqual({ texto: "Carla Suarez\nDiego Flores", sumados: 2 });
  });
});

describe("editar la selección del mismo archivo", () => {
  it("sabe a quiénes sumaría la selección: solo a quien todavía no está", () => {
    expect([...nuevosPara("Ana Rojas\nBeto Mamani", "Carla Suarez\nAna Rojas\n\nCarla Suarez")]).toEqual(["Carla Suarez"]);
  });

  it("saca de la lista a quienes había sumado esa carga, una vez cada uno, y deja lo demás en su orden", () => {
    expect(quitarDeLaLista("Ana Rojas\nCarla Suarez\nElena Condori\nDiego Flores", new Set(["Carla Suarez", "Diego Flores"]))).toEqual({
      texto: "Ana Rojas\nElena Condori",
      quitados: 2,
    });
  });

  it("si alguien está dos veces, saca la última, que es la que trajo el archivo", () => {
    expect(quitarDeLaLista("Carla Suarez\nAna Rojas\nCarla Suarez", new Set(["Carla Suarez"]))).toEqual({ texto: "Carla Suarez\nAna Rojas", quitados: 1 });
  });

  it("sin nadie para sacar, la lista queda tal cual", () => {
    expect(quitarDeLaLista("Ana Rojas\nBeto Mamani\n", new Set(["Carla Suarez"]))).toEqual({ texto: "Ana Rojas\nBeto Mamani\n", quitados: 0 });
  });
});

describe("cuándo se suma", () => {
  it("por defecto no: sin la herramienta por momentos el archivo reemplaza la lista, como siempre", () => {
    expect(cargaQueSuma()).toBe(false);
  });

  it("lo decide quien pone la regla", () => {
    let si = true;
    ponerCargaQueSuma(() => si);
    expect(cargaQueSuma()).toBe(true);
    si = false;
    expect(cargaQueSuma()).toBe(false);
  });
});
