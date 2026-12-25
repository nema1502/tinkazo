// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { anotarPagos, pagosDeOtras } from "./pagos-de-campanas";

const A = "aa".repeat(32);
const B = "bb".repeat(32);

beforeEach(() => localStorage.clear());

describe("los pagos de cada campaña de este navegador", () => {
  it("los de una son de otra para las demás, y nunca para ella", () => {
    anotarPagos(localStorage, "una", [A]);
    anotarPagos(localStorage, "otra", [B]);
    expect(pagosDeOtras(localStorage, "una")).toEqual([B]);
    expect(pagosDeOtras(localStorage, "otra")).toEqual([A]);
    expect(pagosDeOtras(localStorage, "nueva")).toEqual([A, B]);
  });

  it("vale lo último que dijo la sala: uno que se soltó deja de estar", () => {
    anotarPagos(localStorage, "una", [A, B]);
    anotarPagos(localStorage, "una", [B]);
    expect(pagosDeOtras(localStorage, "nueva")).toEqual([B]);
  });

  it("sin pagos, o sin cambios, no escribe nada", () => {
    const almacen = { getItem: (k: string) => localStorage.getItem(k), setItem: vi.fn((k: string, v: string) => localStorage.setItem(k, v)) };
    anotarPagos(almacen, "una", []);
    expect(almacen.setItem).not.toHaveBeenCalled();
    anotarPagos(almacen, "una", [A]);
    anotarPagos(almacen, "una", [A]);
    expect(almacen.setItem).toHaveBeenCalledTimes(1);
  });

  it("recuerda las últimas 30 salas, y algo roto o sin almacenamiento no frena nada", () => {
    for (let n = 0; n < 32; n++) anotarPagos(localStorage, `sala-${n}`, [String(n)]);
    expect(pagosDeOtras(localStorage, "nueva")).toHaveLength(30);
    expect(pagosDeOtras(localStorage, "nueva")).not.toContain("1");
    for (const roto of ["{", "{}", '[null, {"sala": 1}, 5]']) {
      localStorage.setItem("tinkazo.campana.pagos", roto);
      expect(pagosDeOtras(localStorage, "una"), roto).toEqual([]);
    }
    expect(pagosDeOtras(null, "una")).toEqual([]);
    expect(() => anotarPagos(null, "una", [A])).not.toThrow();
    expect(() => anotarPagos({ getItem: () => null, setItem: () => { throw new Error("sin lugar"); } }, "una", [A])).not.toThrow();
  });
});
