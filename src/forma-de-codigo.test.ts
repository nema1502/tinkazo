import { describe, expect, it } from "vitest";
import { empiezaElCodigo, esCodigo, esElCodigo, tieneCodigos } from "./forma-de-codigo";
import { codedList, findCode, openedInReceipt } from "./protocol/codigos";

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

  it("alguien encuentra el suyo entero o por sus primeras ocho letras, como lo pegue, y nunca por un trozo", () => {
    const codigo = "7ZK2Q0M4XANAPA3JTB6HVN1CGD8SEFY5";
    for (const x of [codigo, codigo.toLowerCase(), ` ${codigo} (1/3)`, "7ZK2-Q0M4", "7zk2 q0m4", "7ZK2Q0M4…"]) for (const de of [codigo, `${codigo} (2/3)`]) expect(esElCodigo(de, x), x).toBe(true);
    for (const x of ["ANA", "7", "7ZK2Q0M", "XANAPA3JTB6H", `${codigo}Z`, "", "Ana Quispe"]) expect(esElCodigo(codigo, x), x).toBe(false);
  });

  it("la O por el 0, la I y la L por el 1, y en grupos de cinco: lo encuentra igual que `findCode`", () => {
    const codigo = "10KQ0M4X1WRPA3JTB6HVN1CGD8SEFY5Z";
    const grupos = codigo.replace(/(.{5})(?=.)/g, "$1-");
    for (const x of [codigo.replaceAll("0", "O"), codigo.replaceAll("1", "l"), codigo.replaceAll("1", "I").toLowerCase(), grupos, grupos.replaceAll("-", " ").replaceAll("0", "o")]) {
      expect(findCode([codigo], x), x).toEqual([0]);
      expect(esElCodigo(codigo, x), x).toBe(true);
    }
    for (const x of ["1", "lO", "10kq0m4"]) expect([empiezaElCodigo(codigo, x), esElCodigo(codigo, x)], x).toEqual([true, false]);
    for (const x of ["", " - ", "KQ", "10KQ1"]) expect(empiezaElCodigo(codigo, x), x).toBe(false);
  });
});
