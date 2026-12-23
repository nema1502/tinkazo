import { beforeEach, describe, expect, it, vi } from "vitest";
import { NOMBRES } from "./dibujos";

/** Leer los dibujos cuesta una sola vez. Se puede pagar de a poco, con la página quieta, y no cuando hace falta el primero grande. */
describe("leer los dibujos de a uno", () => {
  beforeEach(() => vi.resetModules());
  const TODAS = 2 * Object.values(NOMBRES).join(" ").split(" ").length;

  it("cada vez lee una pieza, y avisa cuando ya no queda ninguna", async () => {
    const { leerOtra } = await import("./piezas");
    let leidas = 0;
    while (leerOtra()) leidas++;
    expect(leidas).toBe(TODAS);
    expect(leerOtra()).toBe(false);
  });

  it("pedir un dibujo en el medio da lo mismo que pedirlo sin haber leído nada", async () => {
    const pedidos = [["pelos", "gorra", 16], ["cuerpos", "saco", 48], ["manos", "arriba", 16], ["cabezas", "recta", 48]] as const;
    const deUna = await import("./piezas"), directos = pedidos.map(([g, p, W]) => [...deUna.dibujoDe(g, p, W)]);
    vi.resetModules();
    const dePoco = await import("./piezas");
    expect(dePoco.dibujoDe).not.toBe(deUna.dibujoDe);
    const salteados = pedidos.map(([g, p, W]) => {
      for (let i = 0; i < 7; i++) dePoco.leerOtra();
      return [...dePoco.dibujoDe(g, p, W)];
    });
    expect(salteados).toEqual(directos);
    expect(directos.every((d) => d.some(Boolean))).toBe(true);
  });
});
