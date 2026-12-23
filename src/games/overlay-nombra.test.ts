// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n";
import { cuantosSeNombran } from "./nombres";
import { winnersLabel } from "./overlay";

const LARGOS = Array.from({ length: 12 }, (_, i) => `${["María", "José", "Ana", "Luis", "Rosa", "Juan", "Eva", "Iván", "Nora", "Leo", "Luz", "Beto"][i]} Alejandra Fernández${String.fromCharCode(97 + i)} Villarroel`);
const todos = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe("a cuántos nombra el relator", () => {
  beforeEach(() => setLang("es"));

  it("hasta diez, a todos, y con más, a los tres primeros y cuántos más", () => {
    expect([0, 1, 3, 4, 10, 11, 60].map(cuantosSeNombran)).toEqual([0, 1, 3, 4, 10, 3, 3]);
    const cortos = ["Ana", "Beto", "Nora", "Luz", "Leo", "Eva", "Ivo", "Mia", "Juan", "Rosa", "Paz", "Tito"];
    expect(winnersLabel(cortos, [4])).toBe("Leo");
    expect(winnersLabel(cortos, todos(5))).toBe("Ana, Beto, Nora, Luz y Leo");
    for (const n of cortos.slice(0, 10)) expect(winnersLabel(cortos, todos(10))).toContain(n);
    expect(winnersLabel(cortos, todos(12))).toBe("Ana, Beto, Nora y 9 más");
    setLang("en");
    expect(winnersLabel(cortos, todos(12))).toBe("Ana, Beto, Nora and 9 more");
  });

  it("diez nombres largos entran en su caja sin callar a nadie", () => {
    const dice = winnersLabel(LARGOS, todos(10));
    expect(dice.length).toBeLessThanOrEqual(140);
    for (const n of LARGOS.slice(0, 10)) expect(dice).toContain(n.split(" ")[0]);
  });
});
