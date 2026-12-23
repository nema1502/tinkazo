import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CELDAS } from "../../src/personajes/celdas.ts";
import { NOMBRES } from "../../src/personajes/dibujos.ts";
import { dibujoDe } from "../../src/personajes/piezas.ts";
import { aTexto, codificar, comoSeEscribe, deTexto, ponerCeldas } from "./dibujos-personajes.mjs";

describe("los dibujos de las figuras, de ida y vuelta", () => {
  it("lo que se lee, guardado otra vez, da el mismo texto", () => {
    expect(codificar(NOMBRES, dibujoDe)).toBe(CELDAS);
  });

  it("salen a un texto que se puede mirar, y de ahí vuelven iguales", () => {
    const texto = aTexto(NOMBRES, dibujoDe), vuelve = deTexto(texto);
    expect(texto).toMatch(/^== 16 cabezas recta\n[.ab1#-]{16}\n/);
    for (const [grupo, piezas] of Object.entries(NOMBRES)) for (const pieza of piezas.split(" ")) for (const W of [16, 48]) expect(vuelve(grupo, pieza, W), `${W} ${grupo} ${pieza}`).toEqual([...dibujoDe(grupo, pieza, W)]);
  });

  it("si una pieza falta o no tiene la medida justa, lo dice", () => {
    expect(() => deTexto("== 16 cabezas recta\n....\n")("cabezas", "recta", 16)).toThrow("cabezas recta");
    expect(() => deTexto("")("pelos", "raya", 48)).toThrow("pelos raya");
  });

  it("lo que cortaría el texto del código va por su número", () => {
    expect(comoSeEscribe("a`b;c$d\\e")).toBe("a\\x60b\\x3bc\\x24d\\\\e");
  });

  it("se guardan en su lugar del archivo, y si ese lugar no está, lo dice", () => {
    const codigo = readFileSync(new URL("../../src/personajes/celdas.ts", import.meta.url), "utf8");
    expect(ponerCeldas(codigo, CELDAS)).toBe(codigo);
    expect(ponerCeldas(codigo, "a`b$&c")).toBe(`${codigo.slice(0, codigo.indexOf("`MLo") + 1)}a\\x60b\\x24&c${codigo.slice(codigo.lastIndexOf("`"))}`);
    expect(() => ponerCeldas(codigo.replace("CELDAS =", "CELDAS: string ="), CELDAS)).toThrow("CELDAS");
  });

  it("el control de escritura deja sin mirar solo las celdas: los nombres de las piezas se revisan", () => {
    const { exclusiones } = JSON.parse(readFileSync(new URL("./escritura-exclusiones.json", import.meta.url), "utf8"));
    expect(exclusiones.map((e) => e.archivo).filter((a) => a.startsWith("src/personajes/"))).toEqual(["src/personajes/celdas.ts"]);
  });
});
