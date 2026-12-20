import { describe, expect, it } from "vitest";
import { showSinGanadores } from "./show-sin-ganadores";

/** El show de un premio sin quienes ya ganaron (issue #630): por puesto de la lista, con el mismo ganador. */

const LISTA = ["Ana Rojas", "Beto Mamani", "Carla Quispe", "Dani Flores", "Eva Choque"];

describe("el show sin quienes ya ganaron", () => {
  it("saca a quien ganó antes y el ganador del show es la misma persona que eligió el protocolo", () => {
    const s = showSinGanadores(LISTA, [3], [0]);
    expect(s.names).toEqual(["Beto Mamani", "Carla Quispe", "Dani Flores", "Eva Choque"]);
    expect(s.names[s.winners[0] as number]).toBe("Dani Flores");
  });

  it("saca por puesto y no por nombre: otra participación de la misma persona sigue en juego", () => {
    const lista = ["Ana (1/2)", "Beto", "Ana (2/2)", "Carla"];
    const s = showSinGanadores(lista, [2], [0]);
    expect(s.names).toEqual(["Beto", "Ana (2/2)", "Carla"]);
    expect(s.names[s.winners[0] as number]).toBe("Ana (2/2)");
  });

  it("con dos que ya ganaron, salen los dos", () => {
    const s = showSinGanadores(LISTA, [1], [4, 2]);
    expect(s.names).toEqual(["Ana Rojas", "Beto Mamani", "Dani Flores"]);
    expect(s.names[s.winners[0] as number]).toBe("Beto Mamani");
  });

  it("sin nadie que sacar, la lista entera", () => {
    expect(showSinGanadores(LISTA, [2], [])).toEqual({ names: LISTA, winners: [2] });
  });

  it("si queda una sola persona, el show es de ella sola: quien ya ganó no vuelve", () => {
    const s = showSinGanadores(["Ana", "Beto", "Carla"], [1], [0, 2]);
    expect(s).toEqual({ names: ["Beto"], winners: [0] });
  });
});
