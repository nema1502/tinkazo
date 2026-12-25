import { describe, expect, it } from "vitest";
import { cadaUnoConLoSuyo, premioDeCadaUno } from "./cada-uno-con-lo-suyo";

/** Quién se lleva qué: con tres premios distintos, la página del evento ponía el primero en las manos de los tres. */
const TRES = "1.er premio: Bici, 2.º premio: Polera, 3.er premio: Termo";

describe("cada uno con lo suyo", () => {
  it("con premios distintos va en el orden en que salieron, el mayor al final, y cada lugar conserva el suyo", () => {
    expect(cadaUnoConLoSuyo(TRES, 3)).toEqual([{ lugar: 2, premio: "Termo" }, { lugar: 1, premio: "Polera" }, { lugar: 0, premio: "Bici" }]);
    expect(premioDeCadaUno(TRES, 3)).toEqual(["Bici", "Polera", "Termo"]);
  });

  it("si todos se llevan lo mismo, o ganó una sola persona, el premio se dice una vez", () => {
    for (const [premio, n] of [["Polera", 3], ["", 2], ["1.er premio: Polera, 2.º premio: polera", 2], [TRES, 1]] as const) expect(cadaUnoConLoSuyo(premio, n), premio).toBeNull();
    expect(premioDeCadaUno("Polera", 2)).toEqual(["Polera", "Polera"]);
  });

  it("si ganaron más de los que tienen premio escrito, a ese lugar no se le inventa ninguno", () => {
    expect(cadaUnoConLoSuyo(TRES, 4)?.[0]).toEqual({ lugar: 3, premio: "" });
  });
});
