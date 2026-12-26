import { describe, expect, it } from "vitest";
import { despedida, sigueEn, vaElChau, type QuienSeVa } from "./chau";

/** ¡Chau, Beto!: cuándo va y cuándo no. */
const LISTA = ["Ana", "Beto (1/3)", "Beto (2/3)", "Nora", "Beto (3/3)"], NADA = { turnos: false, stand: false };
const q = (quien: number, mas: Partial<QuienSeVa> = {}): QuienSeVa => ({ quien, lista: LISTA, premios: 1, sigue: () => true, ...mas });

describe("la despedida", () => {
  it("se despide a quien se va, en los dos idiomas", () => {
    expect(vaElChau(q(0), NADA)).toBe(true);
    expect(despedida("Ana", "es", q(0))).toBe("¡Chau, Ana!");
    expect(despedida("Ana", "en", q(0))).toBe("Bye, Ana!");
  });
  it("no va en un orden de turnos, en un stand ni con premio para todos", () => {
    expect(vaElChau(q(0), { ...NADA, turnos: true })).toBe(false);
    expect(vaElChau(q(0), { ...NADA, stand: true })).toBe(false);
    expect(vaElChau(q(0, { premios: 5 }), NADA)).toBe(false);
    expect(vaElChau(q(0, { premios: 4 }), NADA)).toBe(true);
    expect(despedida("Ana", "es", q(0, { premios: 5 }))).toBe("Ana");
  });
  it("con otra anotación en juego no se fue. Con la última, sí", () => {
    expect(vaElChau(q(1), NADA)).toBe(false);
    expect(vaElChau(q(1, { sigue: (i) => i === 4 }), NADA)).toBe(false);
    expect(vaElChau(q(1, { sigue: (i) => i === 0 || i === 3 }), NADA)).toBe(true);
    expect(despedida("Beto", "es", q(1))).toBe("Beto");
  });
  it("quién sigue sale de los hechos: quien aguanta sigue, y quien se fue, no", () => {
    const sigue = sigueEn([{ t: 5, quien: 1, clase: "sale", motivo: "x" }, { t: 6, quien: 2, clase: "aguanta", motivo: "x" }, { t: 9, quien: 4, clase: "sale", motivo: "x" }], 7);
    expect([1, 2, 4].map(sigue)).toEqual([false, true, true]);
  });
});
