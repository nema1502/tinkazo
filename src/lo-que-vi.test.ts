// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { anotarQueVi, loQueVi } from "./lo-que-vi";

const UNO = { net: "testnet", k: "CONTRATO", i: "7" };

describe("lo que ya se vio en este aparato", () => {
  beforeEach(() => localStorage.clear());

  it("recuerda qué lugares se vieron ganar, y los suma", () => {
    expect([...loQueVi(UNO)]).toEqual([]);
    anotarQueVi(UNO, [2]);
    anotarQueVi(UNO, [0, 2]);
    expect([...loQueVi(UNO)]).toEqual([0, 2]);
  });

  it("no confunde un sorteo con el mismo número de otra red o de otro contrato", () => {
    anotarQueVi(UNO, [0]);
    expect(loQueVi({ ...UNO, net: "mainnet" }).size).toBe(0);
    expect(loQueVi({ ...UNO, k: "OTRO" }).size).toBe(0);
    expect(loQueVi({ ...UNO, i: "8" }).size).toBe(0);
  });

  it("se queda con los últimos y no crece para siempre", () => {
    for (let i = 0; i < 80; i++) anotarQueVi({ ...UNO, i: String(i) }, [0]);
    expect(loQueVi({ ...UNO, i: "0" }).size).toBe(0);
    expect(loQueVi({ ...UNO, i: "79" }).size).toBe(1);
    expect((JSON.parse(localStorage.getItem("tinkazo.vistos") ?? "[]") as unknown[]).length).toBe(60);
  });

  it("con algo que no se entiende guardado, o sin almacenamiento, no rompe nada", () => {
    localStorage.setItem("tinkazo.vistos", '{"a":1}');
    expect(loQueVi(UNO).size).toBe(0);
    localStorage.setItem("tinkazo.vistos", '[["testnet:CONTRATO:7",[1,"x",-2]],3]');
    expect([...loQueVi(UNO)]).toEqual([1]);
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("lleno");
    });
    try {
      expect(() => anotarQueVi(UNO, [0])).not.toThrow();
    } finally {
      lleno.mockRestore();
    }
  });
});
