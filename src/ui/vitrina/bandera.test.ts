import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vitrinaActiva, vitrinaPedida } from "./bandera";

/** Un `sessionStorage` de mentira, para que cada prueba empiece con la pestaña limpia. */
let datos: Map<string, string>;
beforeEach(() => {
  datos = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => void datos.set(clave, valor),
    removeItem: (clave: string) => void datos.delete(clave),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("la bandera de la vitrina de juegos", () => {
  it("apagada por defecto: sin el parámetro, nada cambia", () => {
    expect(vitrinaPedida("")).toBeNull();
    expect(vitrinaActiva("")).toBe(false);
    for (const busqueda of ["?demo=wheel", "?vitrinas=1", "?ficha=momentos"]) expect(vitrinaPedida(busqueda), busqueda).toBeNull();
  });

  it("se prende con ?vitrina=1, entre otros parámetros", () => {
    expect(vitrinaPedida("?vitrina=1")).toBe(true);
    expect(vitrinaPedida("?lang=en&vitrina=1&theme=dark")).toBe(true);
    expect(vitrinaActiva("?vitrina=1")).toBe(true);
  });

  it("se recuerda en la pestaña: al volver de entrar con la cuenta la dirección ya no la trae", () => {
    expect(vitrinaActiva("?vitrina=1")).toBe(true);
    expect(vitrinaActiva("")).toBe(true);
  });

  it("?vitrina=no la apaga y la olvida, y cualquier otro valor también", () => {
    vitrinaActiva("?vitrina=1");
    expect(vitrinaActiva("?vitrina=no")).toBe(false);
    expect(vitrinaActiva("")).toBe(false);
    for (const busqueda of ["?vitrina=", "?vitrina=0", "?vitrina=si"]) expect(vitrinaPedida(busqueda), busqueda).toBe(false);
  });

  it("sin almacenamiento en la pestaña vale mientras la dirección la trae", () => {
    const falla = (): never => {
      throw new Error("bloqueado");
    };
    vi.stubGlobal("sessionStorage", { getItem: falla, setItem: falla, removeItem: falla });
    expect(vitrinaActiva("?vitrina=1")).toBe(true);
    expect(vitrinaActiva("")).toBe(false);
  });
});
