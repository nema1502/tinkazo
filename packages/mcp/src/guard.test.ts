import { describe, expect, it } from "vitest";
import { readName } from "../../sdk/src/person";
import { RepeatGuard, type Crowd } from "./guard";

/** El freno solo, sin el servidor. */

const lista = (de: number, cuantos: number, archivo: string): Crowd => ({
  names: Array.from({ length: cuantos }, (_, i) => readName(`Persona ${de + i}`)),
  rows: new Set(Array.from({ length: cuantos }, (_, i) => `${archivo}#${i}`)),
  written: false,
});

const grupo = (...nombres: string[]): Crowd => ({ names: nombres.map(readName), rows: new Set(), written: false });

describe("lo que se vio en la red", () => {
  const seis = ["Ana", "Beto", "Nora", "Luz", "Hugo", "Eva"];
  const sellos = [{ id: "7", what: "x", stranger: true }, { id: "9", what: "y", stranger: true }];

  it("se recuerda aunque cambie alguien, no llena la sesión y no se cuenta dos veces", () => {
    const guard = new RepeatGuard(1);
    for (let i = 0; i < 3; i++) guard.notice("aa", grupo(...seis), sellos);
    expect(guard.before(grupo("Zoe", ...seis.slice(1)), [])).toEqual(sellos);
    expect(guard.before(grupo("Zoe", "Ciro"), [])).toEqual([]);
    guard.room();
    // El propio, sellado después entre la misma gente, manda sobre lo que se vio.
    guard.add({ id: "9", what: "y", ...grupo(...seis) });
    expect(guard.before(grupo(...seis), [])).toEqual([sellos[0], { id: "9", what: "y" }]);
    expect(() => guard.room()).toThrow("already sealed 1 draws");
  });

  it("la misma lista vista en la red es un grupo solo: quien estuvo antes en otro no lo suma", () => {
    const guard = new RepeatGuard();
    guard.add({ id: "1", what: "x", ...grupo("Ana", "Zoe", "Ciro", "Olga") });
    const antes = guard.before(grupo(...seis), sellos);
    guard.notice("aa", grupo(...seis), sellos);
    expect(guard.before(grupo(...seis), sellos)).toEqual(antes);
    expect(antes).toEqual(sellos);
    expect(guard.again(grupo(...seis), sellos).names).toHaveLength(6);
  });
});

describe("con listas grandes", () => {
  it("nueve sorteos de dos mil personas que se cruzan no traban el programa, que tiene 50 segundos para todo", () => {
    const guard = new RepeatGuard();
    // Cada una comparte la mitad con la de antes.
    const listas = Array.from({ length: 10 }, (_, i) => lista(i * 1_000, 2_000, `f${i}`));
    const nueva = listas.pop()!;
    listas.forEach((l, i) => guard.add({ id: String(i + 1), what: "x", ...l }));
    const desde = performance.now();
    expect(guard.before(nueva, []).map((b) => b.id)).toEqual(["9"]);
    // Los mismos nombres en los nueve, cada vez desde otro archivo: lo más caro que hay.
    const lleno = new RepeatGuard();
    for (let i = 1; i < 10; i++) lleno.add({ id: String(i), what: "x", ...lista(0, 2_000, `g${i}`) });
    expect(lleno.before(lista(0, 2_000, "otro"), [])).toHaveLength(9);
    expect(performance.now() - desde).toBeLessThan(4_000);
  });

  it("dos sorteos con cinco habituales en común son dos grupos: quien estuvo en los dos frena en el tercero", () => {
    const guard = new RepeatGuard();
    const habituales = ["Ana", "Beto", "Nora", "Luz", "Hugo"];
    const evento = (e: string): Crowd => grupo(...habituales, "Eva", ...Array.from({ length: 60 }, (_, i) => `Persona ${e} ${i}`));
    guard.add({ id: "1", what: "x", ...evento("a") });
    guard.add({ id: "2", what: "y", ...evento("b") });
    expect(guard.before(grupo("Eva", "Zoe", "Ciro", "Olga"), []).map((b) => b.id)).toEqual(["1", "2"]);
    expect(guard.before(grupo("Persona a 1", "Zoe", "Ciro", "Olga"), [])).toEqual([]);
  });

  it("quien estuvo en dos grupos distintos frena en el tercero, y en dos sorteos del mismo grupo no", () => {
    const guard = new RepeatGuard();
    guard.add({ id: "1", what: "x", ...grupo("Beto", "Ana", "Nora") });
    guard.add({ id: "2", what: "x", ...grupo("Beto", "Ana", "Nora") });
    const tercero = grupo("Beto", "Hugo", "Luz", "Eva");
    expect(guard.before(tercero, [])).toEqual([]);
    guard.add({ id: "3", what: "x", ...tercero });
    expect(guard.before(grupo("Beto", "Zoe", "Ciro", "Olga"), []).map((b) => b.id)).toEqual(["1", "2", "3"]);
  });
});
