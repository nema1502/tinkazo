import { describe, expect, it } from "vitest";
import { ESTACIONES, avanceDe, esAparte, estacionDe, pasoDe, sePuedeEntrar } from "./camino";
import { EN, ES } from "./textos-camino";

const faltan = (...pasos: number[]) => (p: number): boolean => pasos.includes(p);

describe("el camino de una empresa", () => {
  it("son cuatro paradas, en su orden", () => {
    expect(ESTACIONES).toEqual(["marca", "premio", "cuando", "codigo"]);
    expect(ESTACIONES.map(pasoDe)).toEqual([1, 2, 3, 6]);
    expect(([1, 2, 3, 4, 5, 6] as const).map(estacionDe)).toEqual(["marca", "premio", "cuando", "codigo", "codigo", "codigo"]);
    expect(([1, 2, 3, 4, 5, 6] as const).filter(esAparte)).toEqual([4, 5]);
  });

  it("quien recién llega tiene una sola cosa para hacer", () => {
    const a = avanceDe(faltan(1, 2, 3));
    expect(a).toEqual({ hechas: [], sigue: "marca" });
    expect(ESTACIONES.filter((e) => sePuedeEntrar(a, e))).toEqual(["marca"]);
  });

  it("lo hecho queda marcado y se puede volver a tocar", () => {
    const a = avanceDe(faltan(3));
    expect(a).toEqual({ hechas: ["marca", "premio"], sigue: "cuando" });
    expect(ESTACIONES.filter((e) => sePuedeEntrar(a, e))).toEqual(["marca", "premio", "cuando"]);
  });

  it("una fecha que pasó mientras no estaba vuelve a pedirse, sin perder lo demás", () => {
    expect(avanceDe(faltan()).sigue).toBe("codigo");
    expect(avanceDe(faltan(3))).toEqual({ hechas: ["marca", "premio"], sigue: "cuando" });
  });

  it("el código no se da por hecho hasta que la campaña se abre", () => {
    expect(avanceDe(faltan()).hechas).not.toContain("codigo");
    expect(avanceDe(faltan(1, 2, 3), true)).toEqual({ hechas: ESTACIONES, sigue: "codigo" });
  });

  it("lo que falta en los pedidos o en las bases no frena el camino: se dice al sacar el código", () => {
    expect(avanceDe(faltan(4, 5)).sigue).toBe("codigo");
  });
});

describe("sus textos", () => {
  it("están en los dos idiomas, con los mismos huecos, sin signos raros y el inglés sin tildes", () => {
    const huecos = (v: string): string[] => (v.match(/\{[a-z]+\}/g) ?? []).sort();
    for (const k of Object.keys(ES) as (keyof typeof ES)[]) {
      expect(huecos(EN[k]), k).toEqual(huecos(ES[k]));
      expect(EN[k], k).toMatch(/^[\x20-\x7e]+$/);
      for (const v of [ES[k], EN[k]]) expect(v, k).not.toMatch(/[;«»·—–→←]|\b(?:rifa|raffle|ticket|boleto|token|hash|XLM|USDC|Stellar)\b/i);
    }
    expect(Object.keys(EN)).toEqual(Object.keys(ES));
  });
});
