import { readFileSync } from "node:fs";
import { type Context, createContext, runInContext } from "node:vm";
import { transformWithOxc } from "vite";
import { describe, expect, it } from "vitest";

const { code } = await transformWithOxc(readFileSync(new URL("./metodos-que-faltan.ts", import.meta.url), "utf8"), "f.ts");
/** El módulo como un guion suelto: lo único que exporta es que es un módulo. */
const guion = code.replace(/export \{\s*\};?/u, "");

/** Un navegador viejo, en un mundo aparte: sacarle los métodos a este dejaría sin ellos también a quien corre las pruebas. */
function viejo(): Context {
  const mundo = createContext({});
  runInContext("delete Object.hasOwn; for (const C of [Array, String, Object.getPrototypeOf(Uint8Array)]) delete C.prototype.at", mundo);
  return mundo;
}

describe("los métodos que un navegador viejo no trae", () => {
  it("los pone todos, y contestan como los del navegador", () => {
    const pruebas = `JSON.stringify([
      Object.hasOwn({ a: 1 }, "a"), Object.hasOwn(Object.create({ a: 1 }), "a"),
      ...[[7, 8, 9], Uint8Array.of(7, 8, 9), "789"].map((lista) => [0, 1.7, -1, -3, 3, -4, NaN].map((i) => lista.at(i))),
      Object.keys(Array.prototype),
    ])`;
    const mundo = viejo();
    expect(() => runInContext(pruebas, mundo)).toThrow("hasOwn is not a function");
    runInContext(guion, mundo);
    expect(runInContext(pruebas, mundo)).toBe(runInContext(pruebas, createContext({})));
  });

  it("no toca los que el navegador ya trae", () => {
    const mundo = createContext({});
    runInContext("globalThis.antes = [Object.hasOwn, [].at, ''.at, Uint8Array.prototype.at]", mundo);
    runInContext(guion, mundo);
    expect(runInContext("[Object.hasOwn, [].at, ''.at, Uint8Array.prototype.at].every((m, i) => m === antes[i])", mundo)).toBe(true);
  });
});
