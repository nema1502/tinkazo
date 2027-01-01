// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { setFaltanDespues, setLugarDelShow } from "../../state";
import { despedida, losQueFaltan, sigueEn, vaElChau, type QuienSeVa } from "./chau";

/** ¡Chau!: cuándo va y cuándo no. */
const LISTA = ["Ana", "Beto (1/3)", "Beto (2/3)", "Nora", "Beto (3/3)"], NADA = { turnos: false, stand: false, faltan: 0 };
afterEach(() => { setLugarDelShow(null); setFaltanDespues(0); });
const q = (quien: number, mas: Partial<QuienSeVa> = {}): QuienSeVa => ({ quien, lista: LISTA, premios: 1, sigue: () => true, ...mas });

describe("la despedida", () => {
  it("se despide a quien se va, en los dos idiomas", () => {
    expect(vaElChau(q(0), NADA)).toBe(true);
    expect(despedida("es", q(0))).toBe("¡Chau!");
    expect(despedida("en", q(0))).toBe("Bye!");
  });
  it("no va en un orden de turnos, en un stand ni con premio para todos", () => {
    expect(vaElChau(q(0), { ...NADA, turnos: true })).toBe(false);
    expect(vaElChau(q(0), { ...NADA, stand: true })).toBe(false);
    expect(vaElChau(q(0, { premios: 5 }), NADA)).toBe(false);
    expect(vaElChau(q(0, { premios: 4 }), NADA)).toBe(true);
    expect(despedida("es", q(0, { premios: 5 }))).toBe("");
  });
  it("con otra anotación en juego no se fue. Con la última, sí", () => {
    expect(vaElChau(q(1), NADA)).toBe(false);
    expect(vaElChau(q(1, { sigue: (i) => i === 4 }), NADA)).toBe(false);
    expect(vaElChau(q(1, { sigue: (i) => i === 0 || i === 3 }), NADA)).toBe(true);
    expect(despedida("es", q(1))).toBe("");
  });
  it("con los premios de a uno no va mientras falten otros: quien sale de este juego sigue para los que vienen. En el último, sí", () => {
    expect(vaElChau(q(0), { ...NADA, faltan: 2 })).toBe(false);
    const enElLugar = (anteriores: number[], total?: number): string => {
      setLugarDelShow({ lugar: 1, anteriores, ...(total === undefined ? {} : { total }) });
      return despedida("es", q(0));
    };
    expect([enElLugar([], 3), enElLugar([1], 3), enElLugar([1, 3], 3)]).toEqual(["", "", "¡Chau!"]);
    // Un sorteo de un premio, y los que faltaban todos juntos en este juego.
    expect([enElLugar([], 1), enElLugar([])]).toEqual(["¡Chau!", "¡Chau!"]);
    setLugarDelShow({ lugar: 1, anteriores: [0], total: 3 });
    expect([losQueFaltan(1), losQueFaltan(2)]).toEqual([1, 0]);
  });
  it("al ver de nuevo los premios iguales que ya salieron, tampoco va si quedan otros", () => {
    setFaltanDespues(2);
    expect([losQueFaltan(1), despedida("es", q(0))]).toEqual([2, ""]);
    // El show de un lugar tiene su propia cuenta.
    setLugarDelShow({ lugar: 1, anteriores: [1, 3], total: 3 });
    expect(losQueFaltan(1)).toBe(0);
  });
  it("quién sigue sale de los hechos: quien aguanta sigue, y quien se fue, no", () => {
    const sigue = sigueEn([{ t: 5, quien: 1, clase: "sale", motivo: "x" }, { t: 6, quien: 2, clase: "aguanta", motivo: "x" }, { t: 9, quien: 4, clase: "sale", motivo: "x" }], 7);
    expect([1, 2, 4].map(sigue)).toEqual([false, true, true]);
  });
});
