import { describe, expect, it } from "vitest";
import { esCodigo, tieneCodigos } from "./forma-de-codigo";
import { codedList, openedInReceipt } from "./protocol/codigos";

/** La regla suelta tiene que reconocer lo mismo que arma y lee `src/protocol/codigos.ts`. */
describe("cómo se reconoce un código", () => {
  it("todos los de una lista de verdad, también con varias participaciones", () => {
    const { lines } = codedList(Array.from({ length: 300 }, (_, i) => ({ name: `Persona ${i}`, chances: (i % 3) + 1 })));
    expect(lines.filter((l) => !esCodigo(l))).toEqual([]);
    expect(openedInReceipt({ names: lines }).lines.every((l) => l.state !== "name")).toBe(true);
  });

  it("ni un nombre, ni un identificador que solo llega a la F, ni uno con las letras que un código no usa", () => {
    for (const x of ["Ana Quispe", "", "0A1B2C3D4E5F60718293A4B5C6D7E8F9", "7ZK2Q0M4XW9RPA3JTB6HVN1CGD8SEFYI", "7zk2q0m4xw9rpa3jtb6hvn1cgd8sefy5", "7ZK2Q0M4XW9RPA3JTB6HVN1CGD8SEFY"]) expect(esCodigo(x), x).toBe(false);
    expect(tieneCodigos(["Ana", "Beto"])).toBe(false);
    expect(tieneCodigos(["Ana", "7ZK2Q0M4XW9RPA3JTB6HVN1CGD8SEFY5 (2/3)"])).toBe(true);
  });
});
