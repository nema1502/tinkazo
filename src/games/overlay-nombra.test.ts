// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setLang } from "../i18n";
import { setNumerosDelShow } from "../state";
import { cuantosSeNombran } from "./nombres";
import { drawWinnerPlate, winnersLabel } from "./overlay";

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

describe("el cartel del motor de antes numera los premios como la tarjeta", () => {
  afterEach(() => setNumerosDelShow(null));
  /** Lo que el cartel escribe, renglón por renglón. */
  const escribe = (nombres: readonly string[]): string[] => {
    const dicho: string[] = [], nada = (): void => undefined;
    const c = { canvas: { width: 1366, height: 768, dataset: {} }, getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }), measureText: (s: string) => ({ width: s.length * 10 }), fillText: (s: string) => void dicho.push(s) };
    drawWinnerPlate(new Proxy(c, { get: (de, que) => Reflect.get(de, que) ?? nada }) as unknown as CanvasRenderingContext2D, nombres, 0, 0, 1, 1);
    return dicho;
  };

  it("en un juego con todos los premios, desde el primero, y uno solo va sin número", () => {
    expect(escribe(["Ana", "Beto", "Nora"])).toEqual(["1. Ana", "2. Beto", "3. Nora"]);
    expect(escribe(["Ana"])).toEqual(["Ana"]);
  });

  it("si la sala ya vio dos, los tres que faltaban siguen esa cuenta", () => {
    setNumerosDelShow([3, 4, 5]);
    expect(escribe(["Ana", "Beto", "Nora"])).toEqual(["3. Ana", "4. Beto", "5. Nora"]);
  });
});
